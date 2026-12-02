import { useCallback, useEffect, useState } from 'react';
import type { Backend } from './backend.ts';
import { Icon } from './icons.tsx';
import { APP_DIR } from '../src/core/app.ts';

interface Entry { name: string; path: string; isWorkspace: boolean }
interface Listing { path: string; parent: string | null; isWorkspace: boolean; entries: Entry[] }

/** The popover over the workspace card: where you are, and the ways out. */
export function WorkspaceMenu({ path, onSettings, onOpen, onNew, onClose }: {
  path: string; onSettings: () => void; onOpen: () => void; onNew: () => void; onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <>
      <div className="menu-scrim" onClick={onClose} />
      <div className="wsmenu">
        <div className="path">{path}</div>
        <button onClick={onSettings}><Icon name="rename" size={16} /> Project settings…</button>
        <button onClick={onOpen}><Icon name="folder" size={16} /> Open workspace…</button>
        <button onClick={onNew}><Icon name="plus" size={16} /> New workspace…</button>
        {/* Made from what is on disk and handed over as a download; nothing
            comes back from it. */}
        <button onClick={() => { window.location.href = '/api/export'; onClose(); }}>
          <Icon name="sheet" size={16} /> Export workbook
        </button>
      </div>
    </>
  );
}

/** What the project is called and how long it runs: the two things the
 *  workspace says about itself rather than about anything in it. Both belong
 *  here rather than beside whatever happens to draw them. */
export function WorkspaceSettings({ name, span, onRename, onSpan, onClose }: {
  name: string;
  span: { from?: string; to?: string } | undefined;
  onRename: (name: string) => void;
  onSpan: (span: { from: string; to: string }) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState(name);
  const from = span?.from ?? '';
  const to = span?.to ?? '';

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const ready = !!text.trim() && text.trim() !== name;
  const rename = () => { if (ready) onRename(text.trim()); };

  return (
    <>
      <div className="scrim" onClick={onClose} />
      <div className="modal narrow">
        <div className="head">
          <span className="kind">Project settings</span>
          <span className="spacer" />
          <button className="iconbtn" title="Close" onClick={onClose}><Icon name="close" size={15} /></button>
        </div>
        <div className="modal-body">
          <div className="modal-label">Name</div>
          <div className="newws">
            <input value={text} autoFocus onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') rename(); }} />
            <button className="primary" disabled={!ready} onClick={rename}>Rename</button>
          </div>

          <div className="modal-label">Runs from</div>
          <div className="setrow">
            <input type="date" value={from} onChange={(e) => onSpan({ from: e.target.value, to })} />
            <span>to</span>
            <input type="date" value={to} onChange={(e) => onSpan({ from, to: e.target.value })} />
          </div>
          <div className="modal-hint">
            How long the project runs, and so the window a chart of the work draws. Leave an end
            empty and the work itself decides it. Written to <code>{APP_DIR}/workspace.yaml</code>,
            with the name — nothing inside the workspace is named after either.
          </div>
        </div>
      </div>
    </>
  );
}

/** Folder picker. The browser cannot hand a web page a real path, so this
 *  walks the filesystem through the local server instead of a native dialog. */
export function FolderPicker({ mode, start, backend, onPick, onClose }: {
  mode: 'open' | 'new';
  start: string;
  /** Asked for the folders to show. Only ever reached where the host has
   *  paths to browse at all. */
  backend: Backend;
  onPick: (path: string, name?: string) => void;
  onClose: () => void;
}) {
  const [listing, setListing] = useState<Listing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState('');

  const load = useCallback(async (path?: string) => {
    const body = await backend.browse(path);
    if (!body) { setError('This version opens a folder with the browser\'s own picker.'); return; }
    if (body.ok) { setListing(body); setError(null); } else setError(body.error);
  }, [backend]);

  useEffect(() => { void load(start); }, [load, start]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const here = listing?.path ?? '';
  const hereIsWorkspace = listing?.isWorkspace ?? false;

  return (
    <>
      <div className="scrim" onClick={onClose} />
      <div className="modal">
        <div className="head">
          <span className="kind">{mode === 'open' ? 'Open workspace' : 'New workspace'}</span>
          <span className="spacer" />
          <button className="iconbtn" title="Close" onClick={onClose}><Icon name="close" size={15} /></button>
        </div>

        <div className="modal-body">
          <div className="crumb">
            <button className="iconbtn" title="Up a level" disabled={!listing?.parent}
              onClick={() => listing?.parent && void load(listing.parent)}>
              <Icon name="up" size={14} />
            </button>
            <span className="path">{here}</span>
          </div>

          {error && <div className="modal-error">{error}</div>}

          <div className="browse">
            {listing?.entries.length === 0 && <div className="emptystate">No folders here.</div>}
            {listing?.entries.map((entry) => (
              <button key={entry.path} className="browse-row"
                onClick={() => (mode === 'open' && entry.isWorkspace ? onPick(entry.path) : void load(entry.path))}
                onDoubleClick={() => void load(entry.path)}>
                <Icon name={entry.isWorkspace ? 'mark' : 'folder'} size={14} />
                <span className="name">{entry.name}</span>
                {entry.isWorkspace && <span className="badge workspace">workspace</span>}
              </button>
            ))}
          </div>

          {mode === 'open' ? (
            <div className="modal-foot">
              <span className="modal-hint">
                {hereIsWorkspace ? 'This folder is a workspace.' : 'Pick a folder marked as a workspace, or browse into one.'}
              </span>
              <button className="primary" disabled={!hereIsWorkspace} onClick={() => onPick(here)}>
                Open this folder
              </button>
            </div>
          ) : (
            <>
              <div className="modal-label">Name</div>
              <div className="newws">
                <input placeholder="Workspace name" value={name} autoFocus
                  onChange={(e) => setName(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter' && name.trim() && !hereIsWorkspace) onPick(here, name.trim()); }} />
                <button className="primary" disabled={!name.trim() || hereIsWorkspace}
                  onClick={() => onPick(here, name.trim())}>
                  <Icon name="plus" size={15} /> Create
                </button>
              </div>
              <div className="modal-hint">
                {hereIsWorkspace
                  ? 'This folder is already a workspace — browse somewhere else.'
                  : <>Creates <code>{APP_DIR}/workspace.yaml</code> here. Each artifact's file is written the first time it has something in it.</>}
              </div>
            </>
          )}
        </div>
      </div>
    </>
  );
}
