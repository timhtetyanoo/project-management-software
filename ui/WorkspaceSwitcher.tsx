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

/** What the project is called, how long it runs, and the days it is read
 *  against: what the workspace says about itself rather than about anything
 *  in it. All of it belongs here rather than beside whatever happens to draw
 *  it. */
export function WorkspaceSettings({ name, span, dates, onSave, onClose }: {
  name: string;
  span: { from?: string; to?: string } | undefined;
  dates: { on: string; name: string; hidden?: boolean }[] | undefined;
  /** Only what changed. A save that left the dates alone should not write
   *  them, and should not stand as a step of its own to take back. */
  onSave: (changes: {
    name?: string;
    span?: { from: string; to: string };
    dates?: { on: string; name: string; hidden?: boolean }[];
  }) => void;
  onClose: () => void;
}) {
  // The whole panel is one form, held until it is saved. Dates that wrote
  // themselves while a name waited for a button made one panel behave two
  // ways, and left no way to think better of half of it.
  const [text, setText] = useState(name);
  const [from, setFrom] = useState(span?.from ?? '');
  const [to, setTo] = useState(span?.to ?? '');
  // Edited with the blanks in: a row being typed is half a row for as long as
  // it takes to type, and dropping it the moment it is incomplete would take
  // it away mid-word. The blanks are dropped at the save instead.
  const [marks, setMarks] = useState<{ on: string; name: string; hidden?: boolean }[]>(dates ?? []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const named = text.trim();
  const moved = from !== (span?.from ?? '') || to !== (span?.to ?? '');
  const renamed = !!named && named !== name;
  /** The rows that are whole, which is what would be written. A half-typed
   *  row is simply not one yet. */
  /** The rows that are whole, which is what would be written. A half-typed
   *  row is simply not one yet. */
  const kept = marks
    .map((m) => ({ on: m.on.trim(), name: m.name.trim(), ...(m.hidden ? { hidden: true as const } : {}) }))
    .filter((m) => m.on && m.name);
  const marked = JSON.stringify(kept) !== JSON.stringify(dates ?? []);
  /** Nothing to save, or nothing it could be saved as. */
  const ready = (renamed || moved || marked) && !!named;
  const save = () => {
    if (!ready) return;
    onSave({
      ...(renamed ? { name: named } : {}),
      ...(moved ? { span: { from, to } } : {}),
      ...(marked ? { dates: kept } : {}),
    });
  };
  const setMark = (at: number, patch: Partial<{ on: string; name: string; hidden: boolean }>) =>
    setMarks((was) => was.map((m, i) => (i === at ? { ...m, ...patch } : m)));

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
          <input value={text} autoFocus onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') save(); }} />

          <div className="modal-label">Runs from</div>
          <div className="setrow">
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') save(); }} />
            <span>to</span>
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') save(); }} />
          </div>

          <div className="modal-label">Notable dates</div>
          <div className="marks">
            {marks.map((m, at) => (
              <div className="markrow" key={at}>
                {/* Kept either way; drawn only while it is ticked. Charts are
                    read one question at a time, and a date that matters in
                    March is noise in September. */}
                <input type="checkbox" className="tick" checked={m.hidden !== true}
                  title={m.hidden ? 'Not shown on the charts' : 'Shown on the charts'}
                  onChange={(e) => setMark(at, { hidden: !e.target.checked })} />
                <input type="date" value={m.on} aria-label="Day"
                  onChange={(e) => setMark(at, { on: e.target.value })}
                  onKeyDown={(e) => { if (e.key === 'Enter') save(); }} />
                <input value={m.name} placeholder="What it is" aria-label="What it is"
                  onChange={(e) => setMark(at, { name: e.target.value })}
                  onKeyDown={(e) => { if (e.key === 'Enter') save(); }} />
                <button className="iconbtn" title="Remove this date"
                  onClick={() => setMarks((was) => was.filter((_, i) => i !== at))}>
                  <Icon name="close" size={14} />
                </button>
              </div>
            ))}
            <button className="member-add" onClick={() => setMarks((was) => [...was, { on: '', name: '' }])}>
              <Icon name="plus" size={13} /> Add
            </button>
          </div>

          <div className="modal-foot">
            <span className="modal-hint">
              How long the project runs, and so the window a chart of the work draws. Leave an end
              empty and the work itself decides it. A notable date is drawn across both the Gantt
              chart and the milestone trend while it is ticked, so you can see what falls either
              side of it. Written to <code>{APP_DIR}/workspace.yaml</code>, with the name — nothing
              inside the workspace is named after any of it.
            </span>
            <button className="primary" disabled={!ready} onClick={save}>Save</button>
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
