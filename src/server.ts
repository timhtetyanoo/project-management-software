import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync, watch } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { loadProject, SchemaError } from './core/index.ts';

const projectPath = resolve(process.argv[2] ?? './demo');
const port = Number(process.env.PMT_PORT ?? 4321);
const uiDist = resolve('dist/ui');

/** The project is re-read on every request rather than cached. Loading is a
 *  handful of files and a parse; being correct under external edits is worth
 *  more than the microseconds. */
function projectJson() {
  try {
    return { ok: true as const, project: loadProject(projectPath) };
  } catch (err) {
    return { ok: false as const, error: err instanceof SchemaError ? err.message : String(err) };
  }
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
};

const server = createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');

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
      watcher.close();
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ changed }));
    };
    const watcher = watch(projectPath, { recursive: true }, () => reply(true));
    const timer = setTimeout(() => reply(false), 25_000);
    req.on('close', () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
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
