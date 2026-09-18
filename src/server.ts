import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync, watch } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import {
  browse, createItem, deleteItem, initProject, isProject, loadProject, moveItem, readConfig,
  rememberProject, renameItem, reorderItem, SchemaError, updateItem,
} from './core/index.ts';

/** The open project. Mutable: the UI can switch projects without a restart,
 *  and the choice is remembered in app config, never inside a project. */
let projectPath = resolve(process.argv[2] ?? readConfig().current ?? './demo');
const port = Number(process.env.PMT_PORT ?? 4321);
const uiDist = resolve('dist/ui');

/** The project is re-read on every request rather than cached. Loading is a
 *  handful of files and a parse; being correct under external edits is worth
 *  more than the microseconds. */
function projectJson() {
  const { recent } = readConfig();
  try {
    return { ok: true as const, project: loadProject(projectPath), path: projectPath, recent };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof SchemaError ? err.message : String(err),
      path: projectPath,
      recent,
    };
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

/** Every edit is a whole-module rewrite, so the reply is the reloaded project
 *  rather than a patch — the UI never has to guess what changed. */
function applyEdit(body: any): { id?: string } {
  switch (body.op) {
    case 'update': updateItem(projectPath, body.id, body.patch ?? {}); return { id: body.id };
    case 'create': return { id: createItem(projectPath, body.itemType, body.afterId) };
    case 'delete': deleteItem(projectPath, body.id); return {};
    case 'move':   moveItem(projectPath, body.id, body.delta); return { id: body.id };
    case 'reorder':
      reorderItem(projectPath, body.id,
        { beforeId: body.beforeId ?? null, afterId: body.afterId ?? null }, body.setLink);
      return { id: body.id };
    case 'rename': return { id: renameItem(projectPath, body.id, body.to) };
    case 'open': {
      const next = resolve(String(body.path ?? ''));
      if (!isProject(next)) throw new Error(`${next} is not a project — it has no .pmt/schema.yaml.`);
      projectPath = next;
      rememberProject(next);
      return {};
    }
    case 'init': {
      const created = initProject(String(body.path ?? ''), String(body.name ?? ''), body.preset);
      projectPath = created;
      rememberProject(created);
      return {};
    }
    default: throw new Error(`Unknown edit "${body.op}".`);
  }
}

const server = createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');

  if (url.pathname === '/api/edit' && req.method === 'POST') {
    void readBody(req).then(
      (body) => {
        try {
          const result = applyEdit(body);
          res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ ...result, ...projectJson() }));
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

  if (url.pathname === '/api/project') {
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(JSON.stringify(projectJson()));
    return;
  }

  // Long-poll for file changes, so an edit made in any editor reaches the UI
  // without the user hunting for a refresh button. Held open until something
  // under the project root changes, or until the timeout.
  if (url.pathname === '/api/changes') {
    let settled = false;
    const reply = (changed: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      stopPoll();
      watcher.close();
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ changed }));
    };
    const watching = projectPath;
    const watcher = watch(watching, { recursive: true }, () => reply(true));
    // Switching projects also counts as a change worth reloading for.
    const poll = setInterval(() => { if (projectPath !== watching) reply(true); }, 500);
    const stopPoll = () => clearInterval(poll);
    res.on('close', stopPoll);
    const timer = setTimeout(() => reply(false), 25_000);
    req.on('close', () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      stopPoll();
      watcher.close();
    });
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
  console.log(`pmt api  ->  http://localhost:${port}   project: ${projectPath}`);
});
