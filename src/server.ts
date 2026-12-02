import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, watch, writeFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import {
  APP_DIR, APP_NAME, WORKSPACE_FILE,
  addLink, createItem, deleteItem, deleteView, duplicateItem, forgetNode, initWorkspace, loadWorkspace,
  moveRelation, placeItem, readLayout, removeLink, renameView, renameWorkspace, restoreItem, saveView,
  setMultiplicity, setNode, setNodes, setParent, setPlan, setSpan, updateItem, updateItems, WorkspaceError,
} from './core/index.ts';
import { browse, filesAt, isWorkspace, readConfig, rememberWorkspace } from './host/index.ts';
import { workbookName, workbookOf } from './export.ts';
import { API_PORT } from './ports.ts';

/** The open workspace. Mutable: the UI can switch workspaces without a restart,
 *  and the choice is remembered in app config, never inside a workspace. */
let workspacePath = resolve(process.argv[2] ?? readConfig().current ?? './demo');
const port = API_PORT;
const uiDist = resolve('dist/ui');

/** Every change under the workspace root, counted, so a page can tell whether
 *  it has seen the latest: a change made between its last load and its next
 *  wait for one is not lost. Switching workspace counts as a change. */
let version = 0;
const waiting = new Set<() => void>();
let watched: { path: string; close: () => void } | null = null;

function bump(): void {
  version++;
  for (const notify of [...waiting]) notify();
}

function watchWorkspace(): void {
  if (watched?.path === workspacePath) return;
  watched?.close();
  const path = workspacePath;
  try {
    const watcher = watch(path, { recursive: true }, bump);
    watched = { path, close: () => watcher.close() };
  } catch {
    watched = { path, close: () => {} };
  }
  if (version > 0) bump(); else version = 1;
}

/** The workspace is re-read on every request rather than cached. Loading is a
 *  handful of files and a parse; being correct under external edits is worth
 *  more than the microseconds. */
async function workspaceJson() {
  watchWorkspace();
  const { recent } = readConfig();
  // Read before loading: a change during the load then counts as unseen.
  const seen = version;
  try {
    return { ok: true as const, version: seen, workspace: await loadWorkspace(filesAt(workspacePath)), path: workspacePath, recent };
  } catch (err) {
    return {
      ok: false as const,
      version: seen,
      error: err instanceof WorkspaceError ? err.message : String(err),
      path: workspacePath,
      recent,
    };
  }
}

/** Every file a workspace is made of: its modules, and everything under `.pma`.
 *  Small enough to read whole, which is what makes undo simple — an edit is
 *  taken back by putting the files it changed back as they were, whatever the
 *  edit was. */
function workspaceFiles(root: string): string[] {
  const out: string[] = [];
  const walk = (dir: string, prefix: string) => {
    let entries: import('node:fs').Dirent[];
    try { entries = readdirSync(dir, { withFileTypes: true }) as unknown as import('node:fs').Dirent[]; } catch { return; }
    for (const entry of entries) {
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) { if (rel === APP_DIR || prefix.startsWith(APP_DIR)) walk(join(dir, entry.name), rel); }
      else if (entry.name.endsWith('.md') || entry.name.endsWith('.yaml')) out.push(rel);
    }
  };
  walk(root, '');
  return out;
}

/** What every one of those files holds, with `null` for one that is not there
 *  — so undoing a create knows to take the file away again. */
function snapshot(root: string): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  for (const rel of workspaceFiles(root)) {
    try { out[rel] = readFileSync(join(root, rel), 'utf8'); } catch { out[rel] = null; }
  }
  return out;
}

/** The paths that differ between two snapshots, either way round. */
function changed(before: Record<string, string | null>, after: Record<string, string | null>): string[] {
  const paths = new Set([...Object.keys(before), ...Object.keys(after)]);
  return [...paths].filter((rel) => (before[rel] ?? null) !== (after[rel] ?? null));
}

/** Put files back as they were, refusing when one has moved on since — an
 *  undo that overwrote someone else's edit would be worse than no undo. */
function restoreFiles(root: string, was: Record<string, string | null>, expected: Record<string, string | null>): void {
  for (const rel of Object.keys(was)) {
    const path = join(root, rel);
    if (!resolve(path).startsWith(resolve(root))) throw new Error(`"${rel}" is outside the workspace.`);
    const now = existsSync(path) ? readFileSync(path, 'utf8') : null;
    if (rel in expected && now !== (expected[rel] ?? null)) {
      throw new Error(`${rel} has changed since; undoing would overwrite it.`);
    }
  }
  for (const [rel, text] of Object.entries(was)) {
    const path = join(root, rel);
    if (text === null) { rmSync(path, { force: true }); continue; }
    mkdirSync(join(path, '..'), { recursive: true });
    writeFileSync(path, text, 'utf8');
  }
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
};

function readBody(req: import('node:http').IncomingMessage): Promise<any> {
  return new Promise((done, fail) => {
    let raw = '';
    req.on('data', (chunk) => { raw += chunk; });
    req.on('end', () => {
      try { done(raw ? JSON.parse(raw) : {}); } catch (err) { fail(err); }
    });
    req.on('error', fail);
  });
}

/** A layout file is per artifact, so a position edit has to know which type an
 *  item belongs to. The id alone does not say. */
async function artifactOf(id: string): Promise<string | undefined> {
  try {
    return (await loadWorkspace(filesAt(workspacePath))).items.find((i) => i.id === id)?.artifact;
  } catch {
    return undefined;
  }
}

/** Every edit is a whole-module rewrite, so the reply is the reloaded workspace
 *  rather than a patch — the UI never has to guess what changed. */
async function applyEdit(body: any): Promise<{ id?: string; removed?: unknown; box?: unknown }> {
  /** The open workspace's files, for the engine. Which folder that is can
   *  change within this call — opening another one — so the engine's own
   *  operations all run against the folder the edit arrived for. */
  const at = filesAt(workspacePath);
  switch (body.op) {
    case 'undo': {
      restoreFiles(workspacePath, body.was ?? {}, body.expected ?? {});
      return {};
    }
    case 'update': await updateItem(at, body.id, body.patch ?? {}); return { id: body.id };
    case 'create': {
      const id = await createItem(at, body.artifact, body.afterId, body.kind, body.parent);
      if (typeof body.x === 'number' && typeof body.y === 'number') {
        await setNode(at, String(body.artifact), id, { x: body.x, y: body.y });
      }
      return { id };
    }
    case 'delete': {
      const type = await artifactOf(body.id);
      const box = type ? (await readLayout(at, type))[body.id] : undefined;
      const removed = await deleteItem(at, body.id);
      if (type) await forgetNode(at, type, body.id);
      // Handed back so the caller can offer an undo without having had to
      // snapshot the item itself beforehand.
      return { removed, box };
    }
    case 'restore': {
      await restoreItem(at, body.removed);
      if (body.box) {
        await setNode(at, body.removed.artifactKey, body.removed.item.id, body.box);
      }
      return { id: body.removed?.item?.id };
    }
    case 'link': await addLink(at, body.from, body.role, body.to); return { id: body.from };
    case 'unlink': await removeLink(at, body.from, body.role, body.to); return { id: body.from };
    case 'move-relation': {
      await moveRelation(at, body.was, body.now);
      return { id: body.now?.from };
    }
    case 'multiplicity': {
      const end = body.end === 'source' ? 'source' : 'target';
      await setMultiplicity(at, body.from, body.role, body.to, end, String(body.value ?? ''));
      return { id: body.from };
    }
    case 'node': {
      const type = await artifactOf(body.id);
      if (!type) throw new Error(`No item with id "${body.id}".`);
      await setNode(at, type, body.id, {
        x: body.x, y: body.y, w: body.w, h: body.h,
      });
      return { id: body.id };
    }
    case 'arrange': {
      await setNodes(at, String(body.artifact), body.nodes ?? {});
      return {};
    }
    case 'save-view': {
      await saveView(at, String(body.artifact), {
        name: String(body.name ?? ''),
        items: Array.isArray(body.items) ? body.items.map(String) : [],
      });
      return {};
    }
    case 'rename-view': {
      await renameView(at, String(body.artifact), String(body.from ?? ''), String(body.to ?? ''));
      return {};
    }
    case 'delete-view': {
      await deleteView(at, String(body.artifact), String(body.name ?? ''));
      return {};
    }
    case 'nest': {
      await setParent(at, String(body.id), String(body.parent ?? ''));
      return { id: body.id };
    }
    case 'update-many': {
      await updateItems(at, Array.isArray(body.ids) ? body.ids.map(String) : [], body.attributes ?? {});
      return {};
    }
    case 'duplicate': {
      return { id: await duplicateItem(at, String(body.id)) };
    }
    case 'place': {
      await placeItem(at, String(body.id), String(body.parent ?? ''), String(body.after ?? ''));
      return { id: body.id };
    }
    case 'plan': {
      await setPlan(at, String(body.artifact), Array.isArray(body.rows) ? body.rows : []);
      return {};
    }
    case 'span': {
      await setSpan(at, { from: body.from || undefined, to: body.to || undefined });
      return {};
    }
    case 'rename': {
      await renameWorkspace(at, String(body.name ?? ''));
      return {};
    }
    case 'open': {
      const next = resolve(String(body.path ?? ''));
      if (!isWorkspace(next)) throw new Error(`${next} is not a workspace — it has no ${WORKSPACE_FILE}.`);
      workspacePath = next;
      rememberWorkspace(next);
      return {};
    }
    case 'init': {
      const created = await initWorkspace(filesAt(String(body.path ?? '')), String(body.name ?? ''));
      workspacePath = created;
      rememberWorkspace(created);
      return {};
    }
    default: throw new Error(`Unknown edit "${body.op}".`);
  }
}

const server = createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');

  if (url.pathname === '/api/edit' && req.method === 'POST') {
    void readBody(req).then(
      async (body) => {
        try {
          // Around every edit but the ones that change which workspace is open:
          // what the files held before, and what they hold now. The page keeps
          // the pair, and undoing writes the first back if the second still
          // stands.
          const switching = body.op === 'open' || body.op === 'init';
          const before = switching ? {} : snapshot(workspacePath);
          const result = await applyEdit(body);
          const after = switching ? {} : snapshot(workspacePath);
          const touched = changed(before, after);
          const undo = touched.length === 0 || body.op === 'undo' ? undefined : {
            was: Object.fromEntries(touched.map((rel) => [rel, before[rel] ?? null])),
            expected: Object.fromEntries(touched.map((rel) => [rel, after[rel] ?? null])),
          };
          res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ ...result, undo, ...(await workspaceJson()) }));
        } catch (err) {
          res.writeHead(400, { 'content-type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ ok: false, error: (err as Error).message }));
        }
      },
      (err) => {
        res.writeHead(400, { 'content-type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: false, error: String(err) }));
      },
    );
    return;
  }

  // The workbook, made on the spot from what is on disk.
  if (url.pathname === '/api/export') {
    void (async () => {
      try {
        const workspace = await loadWorkspace(filesAt(workspacePath));
        const file = await workbookOf(workspace);
        res.writeHead(200, {
          'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'content-disposition': `attachment; filename="${workbookName(workspace)}"`,
          'content-length': String(file.length),
        });
        res.end(file);
      } catch (err) {
        res.writeHead(400, { 'content-type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: false, error: (err as Error).message }));
      }
    })();
    return;
  }

  if (url.pathname === '/api/browse') {
    try {
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: true, ...browse(url.searchParams.get('path') ?? undefined) }));
    } catch (err) {
      res.writeHead(400, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: false, error: (err as Error).message }));
    }
    return;
  }

  if (url.pathname === '/api/workspace') {
    void (async () => {
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
      res.end(JSON.stringify(await workspaceJson()));
    })();
    return;
  }

  // Long-poll for file changes, so an edit made in any editor reaches the UI
  // without the user hunting for a refresh button. The page says which change
  // it last loaded; one it has missed — made while it was reloading — is
  // answered at once, and otherwise the reply waits for the next.
  if (url.pathname === '/api/changes') {
    watchWorkspace();
    const since = Number(url.searchParams.get('since') ?? -1);
    if (version > since) {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ changed: true }));
      return;
    }
    let settled = false;
    const reply = (changed: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      waiting.delete(onChange);
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ changed }));
    };
    const onChange = () => reply(true);
    waiting.add(onChange);
    const timer = setTimeout(() => reply(false), 25_000);
    req.on('close', () => { settled = true; clearTimeout(timer); waiting.delete(onChange); });
    return;
  }

  // In dev the UI is served by Vite; this branch only matters for a built bundle.
  if (existsSync(uiDist)) {
    const rel = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    const file = join(uiDist, rel);
    if (existsSync(file) && statSync(file).isFile()) {
      res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' });
      res.end(readFileSync(file));
      return;
    }
    res.writeHead(200, { 'content-type': MIME['.html'] });
    res.end(readFileSync(join(uiDist, 'index.html')));
    return;
  }

  res.writeHead(404, { 'content-type': 'text/plain' });
  res.end('Not found');
});

server.listen(port, () => {
  console.log(`${APP_NAME}  ->  http://localhost:${port}   workspace: ${workspacePath}`);
});
