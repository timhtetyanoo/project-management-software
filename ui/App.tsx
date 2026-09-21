import { useCallback, useEffect, useState } from 'react';
import type { Diagnostic, Item, LinkTypeDef, Project } from '../src/core/types.ts';
import { Icon } from './icons.tsx';
import { FolderPicker, ProjectMenu } from './ProjectSwitcher.tsx';
import { Diagram } from './Diagram.tsx';
import { problemsByItem, Table, TableControls } from './Table.tsx';
import { DEFAULT_VIEW, type View } from './table.ts';

type Payload =
  | { ok: true; project: Project; path: string; recent: string[] }
  | { ok: false; error: string; path: string; recent: string[] };
type EditOp =
  | { op: 'update'; id: string; patch: Record<string, unknown> }
  | { op: 'create'; itemType: string; afterId?: string; x?: number; y?: number }
  | { op: 'node'; id: string; x?: number; y?: number; w?: number; h?: number }
  | { op: 'link'; from: string; role: string; to: string }
  | { op: 'unlink'; from: string; role: string; to: string }
  | { op: 'restore'; removed: unknown; box?: { x: number; y: number; w?: number; h?: number } }
  | { op: 'delete'; id: string }
  | { op: 'open'; path: string }
  | { op: 'init'; path: string; name: string };

const acceptsFrom = (l: LinkTypeDef, t: string) => l.from === '*' || l.from.includes(t);
const acceptsTo = (l: LinkTypeDef, target: string, from: string) =>
  l.to === '*' ? true : l.to === 'same-type' ? target === from : l.to.includes(target);

/** Icons are per item type, chosen by key with a generic fallback, so a new
 *  type in the schema still renders. */
const ICON: Record<string, string> = { stakeholder: 'stakeholder', need: 'need', concept: 'concept' };

/** How each table is being looked at — sort, hidden columns, filters — is a
 *  per-viewer convenience, not project data, so it stays in the browser and
 *  never reaches a file. Reads and writes are guarded: storage can be blocked
 *  or cleared. */
const VIEWS_KEY = 'pmt.views';

function loadViews(): Record<string, View> {
  try {
    return JSON.parse(localStorage.getItem(VIEWS_KEY) ?? '{}') as Record<string, View>;
  } catch { return {}; }
}

function saveViews(views: Record<string, View>): void {
  try { localStorage.setItem(VIEWS_KEY, JSON.stringify(views)); } catch { /* not essential */ }
}

/** Browsing starts one level up from the open project, so its siblings show. */
const parentOf = (path: string) => path.replace(/\/[^/]+$/, '') || path;

export function App() {
  const [payload, setPayload] = useState<Payload | null>(null);
  const [typeKey, setTypeKey] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [picker, setPicker] = useState<'menu' | 'open' | 'new' | null>(null);
  const [onCanvas, setOnCanvas] = useState<string | null>(null);
  const [views, setViews] = useState<Record<string, View>>(loadViews);

  const reload = useCallback(async () => {
    setPayload(await (await fetch('/api/project')).json());
  }, []);
  useEffect(() => { void reload(); }, [reload]);

  // Follow the files, so an edit made in any editor reaches the UI.
  useEffect(() => {
    let live = true;
    void (async () => {
      while (live) {
        try {
          const { changed } = await (await fetch('/api/changes')).json();
          if (!live) return;
          if (changed) await reload();
        } catch { await new Promise((r) => setTimeout(r, 2000)); }
      }
    })();
    return () => { live = false; };
  }, [reload]);

  const edit = useCallback(async (op: EditOp) => {
    const body = await (await fetch('/api/edit', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(op),
    })).json();
    if (!body.project) { setError(body.error ?? 'Edit failed.'); return; }
    setError(null);
    if (op.op === 'create' && body.id) {
      if (op.x === undefined) setOpenId(body.id); else setOnCanvas(body.id);
    }
    if (op.op === 'delete') setOpenId(null);
    if (op.op === 'open' || op.op === 'init') { setOpenId(null); setTypeKey(null); setPicker(null); }
    setPayload(body);
    return body as { id?: string; removed?: unknown; box?: { x: number; y: number; w?: number; h?: number } };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpenId(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!payload) return <div className="fatal">Loading…</div>;

  if (!payload.ok) {
    return (
      <>
        <div className="fatal">
          <h2>Could not load the project</h2>
          <pre>{payload.error}</pre>
          <button className="primary" onClick={() => setPicker('open')}>Open another project</button>
        </div>
        {picker === 'open' && (
          <FolderPicker mode="open" start={parentOf(payload.path)}
            onPick={(path) => void edit({ op: 'open', path })}
            onClose={() => setPicker(null)} />
        )}
      </>
    );
  }

  const project = payload.project;
  const types = Object.values(project.schema.itemTypes);
  const type = (typeKey && project.schema.itemTypes[typeKey]) || types[0];
  const all = project.items.filter((i) => i.type === type?.key);
  const needle = search.trim().toLowerCase();
  const items = needle
    ? all.filter((i) => `${i.id} ${i.title} ${i.description}`.toLowerCase().includes(needle))
    : all;
  const open = project.items.find((i) => i.id === openId) ?? null;

  const errors = project.diagnostics.filter((d) => d.severity === 'error').length;

  const view = views[type?.key ?? ''] ?? DEFAULT_VIEW;
  const setView = (next: View) => {
    const updated = { ...views, [type?.key ?? '']: next };
    setViews(updated);
    saveViews(updated);
  };

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <span className="mark"><Icon name="mark" size={15} /></span>
          <span className="name">pmt</span>
        </div>
        <nav className="nav">
          {types.map((t) => (
            <button key={t.key} aria-current={t.key === type?.key}
              onClick={() => { setTypeKey(t.key); setSearch(''); }}>
              <Icon name={ICON[t.key] ?? 'item'} size={16} />
              {t.plural}
              <span className="count">{project.items.filter((i) => i.type === t.key).length}</span>
            </button>
          ))}
        </nav>
        <button className="projcard" onClick={() => setPicker('menu')} title={payload.path}>
          <span className="swatch" />
          <span style={{ minWidth: 0 }}>
            <div className="name">{project.schema.project.name}</div>
            <div className="meta">local files</div>
          </span>
          <span className="chev"><Icon name="swap" size={15} /></span>
        </button>
      </aside>

      <main className="main">
        <header className="topbar">
          <h1>{type?.plural ?? 'Items'}</h1>
          <span className="total">{items.length}</span>
          <span className="spacer" />
          <label className="search">
            <Icon name="search" size={15} />
            <input placeholder="Search…" value={search} onChange={(e) => setSearch(e.target.value)} />
          </label>
          {type?.diagram && (
            <div className="switch">
              <button aria-current={view.mode !== 'diagram'} onClick={() => setView({ ...view, mode: 'list' })}>
                <Icon name="list" size={14} /> List
              </button>
              <button aria-current={view.mode === 'diagram'} onClick={() => setView({ ...view, mode: 'diagram' })}>
                <Icon name="diagram" size={14} /> Diagram
              </button>
            </div>
          )}
          {view.mode !== 'diagram' && <TableControls type={type} view={view} setView={setView} />}
          {error && <span className="pill bad">{error}</span>}
          {errors > 0 && <span className="pill bad">{errors} {errors === 1 ? 'error' : 'errors'}</span>}
          <button className="primary" onClick={() => type && void edit(
            view.mode === 'diagram' && type.diagram
              ? { op: 'create', itemType: type.key, x: 60, y: 60 }
              : { op: 'create', itemType: type.key })}>
            <Icon name="plus" size={15} /> New {type?.name ?? 'item'}
          </button>
        </header>

        {view.mode === 'diagram' && type?.diagram ? (
          <Diagram project={project} type={type} items={items}
            selectedId={onCanvas} onSelect={setOnCanvas} onOpen={setOpenId} edit={edit} />
        ) : (
          <Table project={project} type={type} items={items}
            view={view} setView={setView} onOpen={setOpenId} />
        )}

        {project.diagnostics.length > 0 && <Checks diagnostics={project.diagnostics} />}
      </main>

      {open && (
        <Drawer key={open.id} item={open} project={project} edit={edit} onClose={() => setOpenId(null)} />
      )}

      {picker === 'menu' && (
        <ProjectMenu path={payload.path}
          onOpen={() => setPicker('open')}
          onNew={() => setPicker('new')}
          onClose={() => setPicker(null)} />
      )}

      {(picker === 'open' || picker === 'new') && (
        <FolderPicker mode={picker} start={parentOf(payload.path)}
          onPick={(path, name) =>
            void (name ? edit({ op: 'init', path, name }) : edit({ op: 'open', path }))}
          onClose={() => setPicker(null)} />
      )}
    </div>
  );
}

function Drawer({ item, project, edit, onClose }: {
  item: Item; project: Project; edit: (op: EditOp) => Promise<unknown>; onClose: () => void;
}) {
  const typeDef = project.schema.itemTypes[item.type];
  const problems = problemsByItem(project.diagnostics).get(item.id) ?? [];
  const [title, setTitle] = useState(item.title);
  const [description, setDescription] = useState(item.description);

  const save = (patch: Record<string, unknown>) => void edit({ op: 'update', id: item.id, patch });

  const yamlLinks = item.links.filter((l) => l.where === 'yaml');
  const setLink = (role: string, to: string) => {
    const kept = yamlLinks.filter((l) => l.role !== role).map((l) => ({ role: l.role, to: l.to }));
    save({ links: to ? [...kept, { role, to }] : kept });
  };

  const attrs = Object.entries(typeDef?.attributes ?? {});
  const enums = attrs.filter(([, d]) => d.type === 'enum');
  const dates = attrs.filter(([, d]) => d.type === 'date');
  const rest = attrs.filter(([, d]) => d.type !== 'enum' && d.type !== 'date');
  const linkTypes = Object.values(project.schema.linkTypes).filter((l) => acceptsFrom(l, item.type));

  return (
    <>
      <div className="scrim" onClick={onClose} />
      <div className="drawer">
        <div className="head">
          <span style={{ display: 'flex', color: 'var(--sub)' }}><Icon name={ICON[item.type] ?? 'item'} size={16} /></span>
          <span className="num">{item.number}</span>
          <span className="sep" />
          <span className="kind">{typeDef?.name ?? item.type}</span>
          {problems.length > 0 && (
            <span className="warnpill" title={problems.map((d) => d.message).join('\n')}>
              <Icon name="warn" size={12} />
              {problems[0].message}
            </span>
          )}
          <span className="spacer" />
          <button className="iconbtn danger" title="Delete" onClick={() => {
            if (confirm(`Delete ${item.number} — "${item.title}"? This cannot be undone.`)) void edit({ op: 'delete', id: item.id });
          }}><Icon name="trash" size={15} /></button>
          <button className="iconbtn" title="Close" onClick={onClose}><Icon name="close" size={15} /></button>
        </div>

        <div className="body">
          <input className="title-input" value={title}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={() => title !== item.title && save({ title })} />

          {enums.length > 0 && (
            <div className="grid2">
              {enums.map(([name, def]) => (
                <div className="field" key={name}>
                  <label>{name}</label>
                  <select value={String(item.attributes[name] ?? def.default ?? '')}
                    onChange={(e) => save({ attributes: { [name]: e.target.value } })}>
                    {(def.values ?? []).map((v) => (
                      <option key={v} value={v}>{v.charAt(0).toUpperCase() + v.slice(1)}</option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          )}

          {linkTypes.map((linkType) => (
            <div className="field" key={linkType.key}>
              <label>{linkType.name}{linkType.required && <span className="hint"> (required)</span>}</label>
              <select value={yamlLinks.find((l) => l.role === linkType.key)?.to ?? ''}
                onChange={(e) => setLink(linkType.key, e.target.value)}>
                <option value="">— none —</option>
                {project.items
                  .filter((c) => acceptsTo(linkType, c.type, item.type) && c.id !== item.id)
                  .map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
              </select>
            </div>
          ))}

          {dates.length > 0 && (
            <div className="grid2">
              {dates.map(([name, def]) => (
                <div className="field" key={name}>
                  <label>{name}{!def.required && <span className="hint"> (optional)</span>}</label>
                  <input type="date" value={String(item.attributes[name] ?? '')}
                    onChange={(e) => save({ attributes: { [name]: e.target.value } })} />
                </div>
              ))}
            </div>
          )}

          {rest.map(([name, def]) => (
            <div className="field" key={name}>
              <label>{name}{!def.required && <span className="hint"> (optional)</span>}</label>
              <input value={String(item.attributes[name] ?? '')}
                onChange={(e) => save({ attributes: { [name]: e.target.value } })} />
            </div>
          ))}

          <div className="field">
            <label>Description <span className="hint">(optional)</span></label>
            <textarea value={description}
              onChange={(e) => setDescription(e.target.value)}
              onBlur={() => description !== item.description && save({ description })} />
          </div>

        </div>
      </div>
    </>
  );
}

function Checks({ diagnostics }: { diagnostics: Diagnostic[] }) {
  return (
    <div className="checks">
      <div className="head">Checks</div>
      {diagnostics.map((d, i) => (
        <div key={i} className={`check ${d.severity}`}>
          <span className="sev">{d.severity}</span>
          <span className="at">{[d.module, d.line].filter(Boolean).join(':')}</span>
          <span>{d.message}</span>
        </div>
      ))}
    </div>
  );
}
