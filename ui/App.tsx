import { useCallback, useEffect, useState } from 'react';
import type { Diagnostic, Item, LinkTypeDef, Project } from '../src/core/types.ts';
import { Icon } from './icons.tsx';
import { FolderPicker, ProjectMenu } from './ProjectSwitcher.tsx';
import { Diagram } from './Diagram.tsx';
import { problemsByItem, Table, TableControls } from './Table.tsx';
import { DEFAULT_VIEW, type View } from './table.ts';
import { APP_KEY, APP_NAME } from '../src/core/app.ts';

type Payload =
  | { ok: true; project: Project; path: string; recent: string[] }
  | { ok: false; error: string; path: string; recent: string[] };
type EditOp =
  | { op: 'update'; id: string; patch: Record<string, unknown> }
  | { op: 'create'; artifact: string; afterId?: string; x?: number; y?: number }
  | { op: 'node'; id: string; x?: number; y?: number; w?: number; h?: number }
  | { op: 'link'; from: string; role: string; to: string }
  | { op: 'unlink'; from: string; role: string; to: string }
  | { op: 'restore'; removed: unknown; box?: { x: number; y: number; w?: number; h?: number } }
  | { op: 'delete'; id: string }
  | { op: 'open'; path: string }
  | { op: 'init'; path: string; name: string };

/** A relation is identified by its ends and its role — there is nothing else
 *  to identify it by, and the same pair may be related more than one way. */
export interface Relation { from: string; role: string; to: string }

const sameRelation = (a: Relation, b: Relation) =>
  a.from === b.from && a.role === b.role && a.to === b.to;

const acceptsFrom = (l: LinkTypeDef, t: string) => l.from === '*' || l.from.includes(t);
const acceptsTo = (l: LinkTypeDef, target: string, from: string) =>
  l.to === '*' ? true : l.to === 'same-artifact' ? target === from : l.to.includes(target);

/** Icons are per artifact, chosen by key with a generic fallback, so a new
 *  type in the schema still renders. */
const ICON: Record<string, string> = { stakeholder: 'stakeholder', need: 'need', concept: 'concept' };

/** How each table is being looked at — sort, hidden columns, filters — is a
 *  per-viewer convenience, not project data, so it stays in the browser and
 *  never reaches a file. Reads and writes are guarded: storage can be blocked
 *  or cleared. */
const VIEWS_KEY = `${APP_KEY}.views`;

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
  const [artifactKey, setTypeKey] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  /** A single relation, opened for its own detail view. Identified by its two
   *  ends and its role, because that triple is what a relation *is* — there is
   *  no relation record to carry an id of its own. */
  const [openRel, setOpenRel] = useState<Relation | null>(null);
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
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Escape unstacks one level: out of a relation back to the item it came
      // from, and only then out of the item.
      setOpenRel((rel) => { if (!rel) setOpenId(null); return null; });
    };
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
  const types = Object.values(project.schema.artifacts);
  const type = (artifactKey && project.schema.artifacts[artifactKey]) || types[0];
  const all = project.items.filter((i) => i.artifact === type?.key);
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
          <span className="name" title={APP_NAME}>{APP_KEY}</span>
        </div>
        <nav className="nav">
          {types.map((t) => (
            <button key={t.key} aria-current={t.key === type?.key}
              onClick={() => { setTypeKey(t.key); setSearch(''); }}>
              <Icon name={ICON[t.key] ?? 'item'} size={16} />
              {t.plural}
              <span className="count">{project.items.filter((i) => i.artifact === t.key).length}</span>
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
              ? { op: 'create', artifact: type.key, x: 60, y: 60 }
              : { op: 'create', artifact: type.key })}>
            <Icon name="plus" size={15} /> New {type?.name ?? 'item'}
          </button>
        </header>

        {view.mode === 'diagram' && type?.diagram ? (
          <Diagram project={project} type={type} items={items}
            selectedId={onCanvas} onSelect={setOnCanvas} onOpen={setOpenId}
            onOpenRelation={setOpenRel} edit={edit} />
        ) : (
          <Table project={project} type={type} items={items}
            view={view} setView={setView} onOpen={setOpenId} />
        )}

        {project.diagnostics.length > 0 && <Checks diagnostics={project.diagnostics} />}
      </main>

      {openRel ? (
        <RelationDrawer key={`${openRel.from}/${openRel.role}/${openRel.to}`}
          relation={openRel} project={project} edit={edit}
          onRetarget={setOpenRel}
          onOpenItem={(id) => { setOpenRel(null); setOpenId(id); }}
          onBack={open ? () => setOpenRel(null) : undefined}
          onClose={() => { setOpenRel(null); setOpenId(null); }} />
      ) : open ? (
        <Drawer key={open.id} item={open} project={project} edit={edit}
          onOpenRelation={setOpenRel} onClose={() => setOpenId(null)} />
      ) : null}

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

function Drawer({ item, project, edit, onOpenRelation, onClose }: {
  item: Item; project: Project; edit: (op: EditOp) => Promise<unknown>;
  onOpenRelation: (rel: Relation) => void;
  onClose: () => void;
}) {
  const artifactDef = project.schema.artifacts[item.artifact];
  const problems = problemsByItem(project.diagnostics).get(item.id) ?? [];
  const [title, setTitle] = useState(item.title);
  const [description, setDescription] = useState(item.description);

  const save = (patch: Record<string, unknown>) => void edit({ op: 'update', id: item.id, patch });

  const yamlLinks = item.links.filter((l) => l.where === 'yaml');

  const attrs = Object.entries(artifactDef?.attributes ?? {});
  const enums = attrs.filter(([, d]) => d.type === 'enum');
  const dates = attrs.filter(([, d]) => d.type === 'date');
  const rest = attrs.filter(([, d]) => d.type !== 'enum' && d.type !== 'date');
  const linkTypes = Object.values(project.schema.linkTypes).filter((l) => acceptsFrom(l, item.artifact));

  return (
    <>
      <div className="scrim" onClick={onClose} />
      <div className="drawer">
        <div className="head">
          <span style={{ display: 'flex', color: 'var(--sub)' }}><Icon name={ICON[item.artifact] ?? 'item'} size={16} /></span>
          <span className="num">{item.number}</span>
          <span className="sep" />
          <span className="kind">{artifactDef?.name ?? item.artifact}</span>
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

          {linkTypes.map((linkType) => {
            const mine = yamlLinks.filter((l) => l.role === linkType.key);
            // One target is one target; many means many, and a list is the only
            // honest way to show it. A picker that held a single value would
            // hide every relation but the first and overwrite them on change.
            const canAdd = linkType.cardinality === 'many' || mine.length === 0;
            const taken = new Set(mine.map((l) => l.to));
            const candidates = project.items.filter((c) =>
              acceptsTo(linkType, c.artifact, item.artifact) && c.id !== item.id && !taken.has(c.id));
            return (
              <div className="field" key={linkType.key}>
                <label>
                  {linkType.name}
                  {linkType.required && <span className="hint"> (required)</span>}
                  {linkType.cardinality === 'many' && mine.length > 1 && (
                    <span className="hint"> · {mine.length}</span>
                  )}
                </label>
                {mine.length > 0 && (
                  <div className="rel-list">
                    {mine.map((l) => (
                      <RelationRow key={l.to} notation={linkType.notation}
                        target={project.items.find((c) => c.id === l.to)} fallback={l.to}
                        onClick={() => onOpenRelation({ from: item.id, role: linkType.key, to: l.to })} />
                    ))}
                  </div>
                )}
                {canAdd && (
                  <select className="rel-add" value=""
                    disabled={candidates.length === 0}
                    onChange={(e) => e.target.value && void edit({
                      op: 'link', from: item.id, role: linkType.key, to: e.target.value,
                    })}>
                    <option value="">
                      {candidates.length === 0
                        ? `Nothing left to ${linkType.name.toLowerCase()}`
                        : `Add ${linkType.name.toLowerCase()}…`}
                    </option>
                    {candidates.map((c) => <option key={c.id} value={c.id}>{c.number} — {c.title}</option>)}
                  </select>
                )}
              </div>
            );
          })}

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

/** One relation as a row: the notation it is drawn with, and the item at the
 *  other end. Clicking opens the relation itself, not the item. */
function RelationRow({ notation, target, fallback, onClick }: {
  notation: string; target?: Item; fallback: string; onClick: () => void;
}) {
  return (
    <button className="rel-row" onClick={onClick}
      title="Open this relation">
      <span className="rel-mark"><Icon name={`notation-${notation}`} size={18} /></span>
      <span className="rel-num">{target?.number ?? '—'}</span>
      <span className="rel-title">{target?.title ?? fallback}</span>
      <span className="rel-go"><Icon name="right" size={15} /></span>
    </button>
  );
}

/** The detail view for a single relation. A relation has no record of its own —
 *  it is a role between two items — so everything here reads from the ends and
 *  the schema, and every edit is an unlink and a link. */
function RelationDrawer({ relation, project, edit, onRetarget, onOpenItem, onBack, onClose }: {
  relation: Relation;
  project: Project;
  edit: (op: EditOp) => Promise<unknown>;
  onRetarget: (rel: Relation) => void;
  onOpenItem: (id: string) => void;
  onBack?: () => void;
  onClose: () => void;
}) {
  const byId = (id: string) => project.items.find((i) => i.id === id);
  const from = byId(relation.from);
  const to = byId(relation.to);
  const linkType = project.schema.linkTypes[relation.role];

  const gone = !from || !to || !linkType;

  /** Relation kinds this pair could be related by instead. */
  const kinds = Object.values(project.schema.linkTypes).filter((l) =>
    from && to && acceptsFrom(l, from.artifact) && acceptsTo(l, to.artifact, from.artifact));

  /** Every change is a move: drop the old relation, make the new one. Order
   *  matters — unlinking first keeps a cardinality-one role from briefly
   *  holding two targets and failing its own check. */
  const moveTo = async (next: Relation) => {
    if (sameRelation(next, relation)) return;
    await edit({ op: 'unlink', from: relation.from, role: relation.role, to: relation.to });
    await edit({ op: 'link', from: next.from, role: next.role, to: next.to });
    onRetarget(next);
  };

  const targets = from
    ? project.items.filter((c) => acceptsTo(linkType, c.artifact, from.artifact) && c.id !== from.id)
    : [];

  const sentence = from && to && linkType
    ? `${from.title} — ${linkType.name.toLowerCase()} — ${to.title}`
    : 'This relation no longer exists.';

  return (
    <>
      <div className="scrim" onClick={onClose} />
      <div className="drawer">
        <div className="head">
          {onBack && (
            <button className="iconbtn" title="Back to the item" onClick={onBack}>
              <Icon name="left" size={15} />
            </button>
          )}
          <span style={{ display: 'flex', color: 'var(--sub)' }}>
            <Icon name={`notation-${linkType?.notation ?? 'association'}`} size={18} />
          </span>
          <span className="kind">Relation</span>
          <span className="spacer" />
          <button className="iconbtn danger" title="Delete this relation" disabled={gone}
            onClick={() => {
              void edit({ op: 'unlink', from: relation.from, role: relation.role, to: relation.to });
              onBack ? onBack() : onClose();
            }}><Icon name="trash" size={15} /></button>
          <button className="iconbtn" title="Close" onClick={onClose}><Icon name="close" size={15} /></button>
        </div>

        <div className="body">
          <div className="rel-sentence">{sentence}</div>

          <div className="field">
            <label>Source</label>
            <button className="rel-row" onClick={() => onOpenItem(relation.from)}
              title="Open this item">
              <span className="rel-mark">
                <Icon name={ICON[from?.artifact ?? ''] ?? 'item'} size={16} />
              </span>
              <span className="rel-num">{from?.number ?? '—'}</span>
              <span className="rel-title">{from?.title ?? relation.from}</span>
              <span className="rel-go"><Icon name="right" size={15} /></span>
            </button>
          </div>

          <div className="field">
            <label>Relation</label>
            <select value={relation.role} disabled={gone}
              onChange={(e) => void moveTo({ ...relation, role: e.target.value })}>
              {kinds.map((l) => <option key={l.key} value={l.key}>{l.name}</option>)}
            </select>
          </div>

          <div className="field">
            <label>Target</label>
            <select value={relation.to} disabled={gone}
              onChange={(e) => void moveTo({ ...relation, to: e.target.value })}>
              {targets.map((c) => <option key={c.id} value={c.id}>{c.number} — {c.title}</option>)}
            </select>
            {to && (
              <button className="rel-open" onClick={() => onOpenItem(relation.to)}>
                Open {to.number} <Icon name="right" size={13} />
              </button>
            )}
          </div>

          {linkType && (
            <div className="field">
              <label>Defined as</label>
              <dl className="rel-facts">
                <dt>Read back</dt>
                <dd>{linkType.inverse ?? '—'}</dd>
                <dt>Allowed</dt>
                <dd>{linkType.cardinality === 'many'
                  ? `Many per ${project.schema.artifacts[from?.artifact ?? '']?.name.toLowerCase() ?? 'item'}`
                  : 'One only'}</dd>
                <dt>Drawn as</dt>
                <dd>{linkType.notation}</dd>
              </dl>
            </div>
          )}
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
