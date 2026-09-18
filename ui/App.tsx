import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Diagnostic, Item, ItemTypeDef, LinkTypeDef, Project } from '../src/core/types.ts';
import { Badge } from './badges.tsx';
import { Icon } from './icons.tsx';

type Payload = { ok: true; project: Project } | { ok: false; error: string };
type EditOp =
  | { op: 'update'; id: string; patch: Record<string, unknown> }
  | { op: 'create'; itemType: string; afterId?: string }
  | { op: 'delete'; id: string }
  | { op: 'move'; id: string; delta: number }
  | { op: 'rename'; id: string; to: string };

const acceptsFrom = (l: LinkTypeDef, t: string) => l.from === '*' || l.from.includes(t);
const acceptsTo = (l: LinkTypeDef, target: string, from: string) =>
  l.to === '*' ? true : l.to === 'same-type' ? target === from : l.to.includes(target);

/** Icons are per item type, chosen by key with a generic fallback, so a new
 *  type in the schema still renders. */
const ICON: Record<string, string> = { stakeholder: 'stakeholder', need: 'need' };

export function App() {
  const [payload, setPayload] = useState<Payload | null>(null);
  const [typeKey, setTypeKey] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);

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
    if (op.op === 'create' && body.id) setOpenId(body.id);
    if (op.op === 'rename' && body.id) setOpenId(body.id);
    if (op.op === 'delete') setOpenId(null);
    setPayload(body);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpenId(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!payload) return <div className="fatal">Loading…</div>;
  if (!payload.ok) return <div className="fatal"><h2>Could not load the project</h2><pre>{payload.error}</pre></div>;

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
        <div className="projcard">
          <span className="swatch" />
          <span>
            <div className="name">{project.schema.project.name}</div>
            <div className="meta">{project.items.length} items</div>
          </span>
        </div>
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
          {error && <span className="pill bad">{error}</span>}
          {errors > 0 && <span className="pill bad">{errors} {errors === 1 ? 'error' : 'errors'}</span>}
          <button className="primary" onClick={() => type && void edit({ op: 'create', itemType: type.key })}>
            <Icon name="plus" size={15} /> New {type?.name ?? 'item'}
          </button>
        </header>

        <Table project={project} type={type} items={items} search={search} onOpen={setOpenId} />

        {project.diagnostics.length > 0 && <Checks diagnostics={project.diagnostics} />}
      </main>

      {open && (
        <Drawer key={open.id} item={open} project={project} edit={edit} onClose={() => setOpenId(null)} />
      )}
    </div>
  );
}

/** Rows group under the target of the item type's first single-target link —
 *  for needs that is `originator`, so needs sit under the stakeholder who
 *  raised them. Nothing here names a type. */
function groupingLink(project: Project, type?: ItemTypeDef): LinkTypeDef | null {
  if (!type) return null;
  return Object.values(project.schema.linkTypes).find((l) => l.cardinality === 'one' && acceptsFrom(l, type.key)) ?? null;
}

function Table({ project, type, items, search, onOpen }: {
  project: Project; type?: ItemTypeDef; items: Item[]; search: string; onOpen: (id: string) => void;
}) {
  const attrs = Object.keys(type?.attributes ?? {});
  const columns = `98px minmax(180px, 1fr) ${attrs.map(() => '118px').join(' ')} 1fr`;
  const link = groupingLink(project, type);
  const byId = useMemo(() => new Map(project.items.map((i) => [i.id, i])), [project.items]);

  const groups = useMemo(() => {
    if (!link) return [{ key: '', header: null as Item | null, items }];
    const out = new Map<string, { header: Item | null; items: Item[] }>();
    for (const item of items) {
      const to = item.links.find((l) => l.role === link.key)?.to ?? '';
      const g = out.get(to) ?? { header: byId.get(to) ?? null, items: [] };
      g.items.push(item);
      out.set(to, g);
    }
    return [...out.entries()].map(([key, g]) => ({ key, ...g }));
  }, [items, link, byId]);

  return (
    <div className="table">
      <div className="headrow" style={{ gridTemplateColumns: columns }}>
        <div>ID</div>
        <div>Title</div>
        {attrs.map((a) => <div key={a}>{a}</div>)}
        <div>Description</div>
      </div>

      {items.length === 0 ? (
        <div className="emptystate">
          {search ? `No ${type?.plural.toLowerCase()} match your search.` : `No ${type?.plural.toLowerCase()} yet.`}
        </div>
      ) : (
        groups.map((group) => (
          <div key={group.key}>
            {link && (
              <div className="group">
                <span className="name">{group.header?.title ?? 'Unassigned'}</span>
                {group.header?.attributes.type != null && <Badge value={String(group.header.attributes.type)} />}
                <span className="count">{group.items.length}</span>
                <span className="rule" />
              </div>
            )}
            {group.items.map((item) => (
              <button key={item.id} className="row" style={{ gridTemplateColumns: columns }}
                onClick={() => onOpen(item.id)}>
                <span className="id">{item.number}</span>
                <span className="name">{item.title}</span>
                {attrs.map((a) => (
                  <span key={a}>
                    {item.attributes[a] != null && <Badge value={String(item.attributes[a])} />}
                  </span>
                ))}
                <span className="desc">{item.description.replace(/\[\[[^\]]+\]\]/g, '').replace(/\s+/g, ' ')}</span>
              </button>
            ))}
          </div>
        ))
      )}
    </div>
  );
}

function Drawer({ item, project, edit, onClose }: {
  item: Item; project: Project; edit: (op: EditOp) => Promise<void>; onClose: () => void;
}) {
  const typeDef = project.schema.itemTypes[item.type];
  const [title, setTitle] = useState(item.title);
  const [id, setId] = useState(item.id);
  const [description, setDescription] = useState(item.description);

  const save = (patch: Record<string, unknown>) => void edit({ op: 'update', id: item.id, patch });

  const yamlLinks = item.links.filter((l) => l.where === 'yaml');
  const setLink = (role: string, to: string) => {
    const kept = yamlLinks.filter((l) => l.role !== role).map((l) => ({ role: l.role, to: l.to }));
    save({ links: to ? [...kept, { role, to }] : kept });
  };

  const attrs = Object.entries(typeDef?.attributes ?? {});
  const enums = attrs.filter(([, d]) => d.type === 'enum');
  const rest = attrs.filter(([, d]) => d.type !== 'enum');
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
          <span className="spacer" />
          <button className="iconbtn" title="Move up" onClick={() => void edit({ op: 'move', id: item.id, delta: -1 })}>
            <Icon name="up" size={15} />
          </button>
          <button className="iconbtn" title="Move down" onClick={() => void edit({ op: 'move', id: item.id, delta: 1 })}>
            <Icon name="down" size={15} />
          </button>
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

          <div className="field">
            <label>ID <span className="hint">(renaming rewrites every link to it)</span></label>
            <input className="mono" value={id}
              onChange={(e) => setId(e.target.value)}
              onBlur={() => id !== item.id && void edit({ op: 'rename', id: item.id, to: id })} />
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
