import { APP_DIR, applyOp, changed, initWorkspace, loadWorkspace, type Snapshot } from '../src/core/index.ts';
import { filesIn, workspaceFiles } from '../src/browser/files.ts';
import type { Backend } from './backend.ts';

/** The engine, running in the page, against a folder the person granted it.
 *
 *  This is the local server's job done without a local server, and it is
 *  deliberately the same job: snapshot what the edit might touch, apply it,
 *  snapshot again, and hand back the difference so the edit can be taken
 *  back. The server does this because it is the only thing that can; the page
 *  does it because it is now the only thing that can.
 *
 *  What it cannot do is watch the filesystem. There is no notification to
 *  subscribe to, so an edit made in an editor is noticed by looking: the
 *  modification times of the files a workspace is made of, which can be had
 *  without reading any of them. */
export function inPage(handle: FileSystemDirectoryHandle): Backend {
  const files = filesIn(handle);
  let version = 1;
  /** The workspace as it stood when the page last read it, cheaply. */
  let mark = '';

  /** One thing at a time in the folder. The browser hands out a file as a
   *  snapshot and refuses to read it once the file has been written since, so
   *  a read that overlaps a write fails. Edits, reads and the check for
   *  changes all take their turn here instead. */
  let queue: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(run: () => Promise<T>): Promise<T> => {
    const next = queue.then(run, run);
    queue = next.catch(() => undefined);
    return next;
  };

  /** What every file a workspace is made of holds, with null for one that is
   *  not there — so undoing a create knows to take the file away again. */
  const snapshot = async (): Promise<Snapshot> => {
    const out: Snapshot = {};
    for (const rel of await workspaceFiles(handle, APP_DIR)) out[rel] = await files.read(rel);
    return out;
  };

  /** Enough of the folder to tell whether anything in it has moved: how many
   *  files there are and the latest of their modification times. Reading the
   *  times does not read the files. */
  const stamp = async (): Promise<string> => {
    const names = await workspaceFiles(handle, APP_DIR);
    let latest = 0;
    for (const rel of names) {
      const parts = rel.split('/');
      let dir = handle;
      try {
        for (const part of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(part);
        const file = await (await dir.getFileHandle(parts[parts.length - 1])).getFile();
        latest = Math.max(latest, file.lastModified);
      } catch { /* taken away mid-walk, which the count already tells us */ }
    }
    return `${names.length}:${latest}`;
  };

  const read = async () => {
    const seen = version;
    try {
      const workspace = await loadWorkspace(files);
      mark = await stamp();
      return { ok: true as const, version: seen, workspace, path: handle.name, recent: [] };
    } catch (err) {
      mark = await stamp();
      return {
        ok: false as const, version: seen,
        error: err instanceof Error ? err.message : String(err),
        path: handle.name, recent: [],
      };
    }
  };

  return {
    workspace: () => inTurn(read),
    async changes(since) {
      // Long enough not to spin, short enough that an edit in another window
      // shows up while you are still looking at the screen.
      await new Promise((r) => setTimeout(r, 1200));
      const now = await inTurn(stamp);
      if (now !== mark) version += 1;
      return { changed: version !== since };
    },
    edit: (op) => inTurn(async () => {
      const body = op as { op?: string };
      try {
        // The two that are about which folder is open rather than about what
        // is in one. A folder arrives here as a grant from the picker, never
        // as a path, so opening another is the host's own business — and
        // making this one a workspace means this one, the folder already in
        // hand. Neither is undoable, so neither is snapshotted.
        if (body.op === 'open') throw new Error('Choose a folder with Open folder instead.');
        if (body.op === 'init') {
          await initWorkspace(files, String((op as { name?: unknown }).name ?? ''));
          version += 1;
          return { ...(await read()) };
        }
        const before = await snapshot();
        const result = await applyOp(files, op);
        const after = await snapshot();
        const touched = changed(before, after);
        version += 1;
        const undo = touched.length === 0 || body.op === 'undo' ? undefined : {
          was: Object.fromEntries(touched.map((rel) => [rel, before[rel] ?? null])),
          expected: Object.fromEntries(touched.map((rel) => [rel, after[rel] ?? null])),
        };
        return { ...result, undo, ...(await read()) };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    }),
    // No paths to browse: another folder comes from the picker.
    browse: () => null,
  };
}
