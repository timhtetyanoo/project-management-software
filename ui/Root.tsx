import { useCallback, useEffect, useState } from 'react';
import { App } from './App.tsx';
import type { Backend } from './backend.ts';
import { inPage } from './backend.page.ts';
import { allowed, canOpenFolders, forget, pickFolder, remember, remembered, type Remembered } from '../src/browser/folder.ts';
import { APP_NAME, LEGACY_FILE, WORKSPACE_FILE } from '../src/core/index.ts';
import { Icon } from './icons.tsx';

/** Which of the two ways this copy of the tool is being run.
 *
 *  Served by the local process, the files are reached by that process and the
 *  page asks it over HTTP. Served as a static site — no process at all — the
 *  page holds a folder the person granted it and runs the engine itself. The
 *  same build does both, and finds out by asking: if nothing answers for the
 *  API, there is nothing behind the page but the browser.
 *
 *  Which also means the question is answered once, on load, rather than being
 *  something to configure or two builds to keep in step. */
type Where =
  | { at: 'asking' }
  | { at: 'server' }
  | { at: 'folder'; backend: Backend; handle: FileSystemDirectoryHandle }
  | { at: 'choose'; recent: Remembered[]; trouble?: string }
  | { at: 'nowhere' };

async function served(): Promise<boolean> {
  try {
    const res = await fetch('api/workspace', { headers: { accept: 'application/json' } });
    if (!res.ok) return false;
    return typeof (await res.json())?.ok === 'boolean';
  } catch {
    return false;
  }
}

/** Whether a folder already holds a workspace, under either name the file has
 *  had. Asked before opening one, so picking the wrong folder says so rather
 *  than looking broken. */
async function isWorkspace(handle: FileSystemDirectoryHandle): Promise<boolean> {
  for (const path of [WORKSPACE_FILE, LEGACY_FILE]) {
    const parts = path.split('/');
    try {
      let dir = handle;
      for (const part of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(part);
      await dir.getFileHandle(parts[parts.length - 1]);
      return true;
    } catch { /* not under this name */ }
  }
  return false;
}

export function Root() {
  const [where, setWhere] = useState<Where>({ at: 'asking' });

  const use = useCallback(async (handle: FileSystemDirectoryHandle) => {
    await remember(handle);
    setWhere({ at: 'folder', backend: inPage(handle), handle });
  }, []);

  const chooser = useCallback(async (trouble?: string) => {
    setWhere({ at: 'choose', recent: await remembered(), trouble });
  }, []);

  useEffect(() => {
    void (async () => {
      if (await served()) { setWhere({ at: 'server' }); return; }
      if (!canOpenFolders()) { setWhere({ at: 'nowhere' }); return; }
      // Where the last folder is still granted, open it without asking: the
      // tool should come back up where it was left.
      for (const r of await remembered()) {
        if (await allowed(r.handle, false) && await isWorkspace(r.handle)) { await use(r.handle); return; }
      }
      await chooser();
    })();
  }, [use, chooser]);

  /** Pick a folder and open it, or make it a workspace if it is not one yet. */
  const pick = useCallback(async (mode: 'open' | 'new') => {
    const handle = await pickFolder();
    if (!handle) return;
    if (!await allowed(handle, true)) { await chooser('That folder was not granted.'); return; }
    const already = await isWorkspace(handle);
    if (mode === 'open' && !already) {
      await chooser(`“${handle.name}” is not a workspace yet — choose New workspace to make it one.`);
      return;
    }
    if (mode === 'new' && already) {
      await chooser(`“${handle.name}” is already a workspace — choose Open instead.`);
      return;
    }
    if (!already) {
      // Named after the folder, which is the name it already has. It can be
      // renamed afterwards in Project settings like any other.
      const reply = await inPage(handle).edit({ op: 'init', path: '', name: handle.name });
      if (reply?.ok === false) { await chooser(String(reply.error)); return; }
    }
    await use(handle);
  }, [chooser, use]);

  if (where.at === 'asking') return <div className="fatal">Loading…</div>;
  if (where.at === 'server') return <App />;
  if (where.at === 'folder') {
    return <App backend={where.backend} onPickFolder={(mode) => void pick(mode)} />;
  }

  if (where.at === 'nowhere') {
    return (
      <div className="welcome">
        <h1>{APP_NAME}</h1>
        <p>
          This version keeps your files on your own machine and never uploads them, which it does
          by asking the browser for a folder. Only Chromium browsers — Chrome, Edge, Opera —
          will hand one over; Firefox and Safari have both declined to implement it.
        </p>
        <p className="hint">Open this page in Chrome or Edge, or run the tool locally instead.</p>
      </div>
    );
  }

  return (
    <div className="welcome">
      <h1>{APP_NAME}</h1>
      <p>
        Choose a folder on this machine. Everything is read and written there, in plain markdown,
        and nothing is sent anywhere — the page is all that came from the network.
      </p>
      {where.trouble && <p className="field-error">{where.trouble}</p>}
      <div className="welcome-do">
        <button className="primary" onClick={() => void pick('open')}>
          <Icon name="folder" size={15} /> Open a workspace
        </button>
        <button className="chip" onClick={() => void pick('new')}>New workspace…</button>
      </div>
      {where.recent.length > 0 && (
        <div className="welcome-recent">
          <div className="pop-label">Recent</div>
          {where.recent.map((r) => (
            <div className="welcome-row" key={r.key}>
              <button className="pop-row" onClick={() => void (async () => {
                if (!await allowed(r.handle, true)) { await chooser('That folder was not granted.'); return; }
                if (!await isWorkspace(r.handle)) { await chooser(`“${r.name}” is no longer a workspace.`); return; }
                await use(r.handle);
              })()}>
                <Icon name="folder" size={14} /> {r.name}
              </button>
              <button className="iconbtn" title={`Forget ${r.name}`}
                onClick={() => void forget(r.key).then((recent) => setWhere({ at: 'choose', recent }))}>
                <Icon name="close" size={13} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
