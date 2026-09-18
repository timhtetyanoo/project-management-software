import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { marked } from 'marked';
import type { Diagnostic, IncomingLink, Item, LinkTypeDef, Project } from '../src/core/types.ts';

type Payload = { ok: true; project: Project } | { ok: false; error: string };
type EditOp =
  | { op: 'update'; id: string; patch: Record<string, unknown> }
  | { op: 'create'; itemType: string; afterId?: string }
  | { op: 'delete'; id: string }
  | { op: 'move'; id: string; delta: number }
  | { op: 'rename'; id: string; to: string };

const INLINE_LINK = /\[\[([A-Za-z][\w-]*):([\w-]+)\]\]/g;

/** A link type is usable from an item of this type if the schema allows it. */
function acceptsFrom(link: LinkTypeDef, type: string) {
  return link.from === '*' || link.from.includes(type);
}
function acceptsTo(link: LinkTypeDef, targetType: string, fromType: string) {
  if (link.to === '*') return true;
  if (link.to === 'same-type') return targetType === fromType;
  return link.to.includes(targetType);
}

export function App() {
  const [payload, setPayload] = useState<Payload | null>(null);
  const [typeKey, setTypeKey] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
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
        } catch {
          await new Promise((r) => setTimeout(r, 2000));
        }
      }
    })();
    return () => { live = false; };
  }, [reload]);

  const edit = useCallback(async (op: EditOp) => {
    const res = await fetch('/api/edit', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(op),
    });
    const body = await res.json();
    if (body.ok === false && body.error && !body.project) { setError(body.error); return; }
    setError(null);
    if (body.id) setSelectedId(body.id);
    setPayload(body.ok === undefined ? body : body);
  }, []);

  if (!payload) return <div className="fatal">Loading…</div>;
  if (!payload.ok) {
    return <div className="fatal"><h2>Could not load the project</h2><pre>{payload.error}</pre></div>;
  }

  const project = payload.project;
  const types = Object.values(project.schema.itemTypes);
  const activeType = typeKey && project.schema.itemTypes[typeKey] ? typeKey : types[0]?.key ?? null;
  const visible = project.items.filter((i) => i.type === activeType);
  const selected = project.items.find((i) => i.id === selectedId) ?? visible[0] ?? null;

  const goTo = (id: string) => {
    const target = project.items.find((i) => i.id === id);
    if (!target) return;
    setTypeKey(target.type);
    setSelectedId(target.id);
  };

  const errors = project.diagnostics.filter((d) => d.severity === 'error').length;
  const warnings = project.diagnostics.length - errors;

  return (
    <div className="app">
      <header className="topbar">
        <h1>{project.schema.project.name}</h1>
        {project.schema.project.description && <span className="desc">{project.schema.project.description}</span>}
        <span className="spacer" />
        {error && <span className="pill bad">{error}</span>}
        {errors > 0 && <span className="pill bad">{errors} {errors === 1 ? 'error' : 'errors'}</span>}
        {warnings > 0 && <span className="pill meh">{warnings} {warnings === 1 ? 'warning' : 'warnings'}</span>}
        {project.diagnostics.length === 0 && <span className="pill ok">checks pass</span>}
      </header>

      <div className="columns">
        <nav className="sidebar">
          <div className="label">Item types</div>
          {types.map((t) => (
            <button key={t.key} aria-current={t.key === activeType}
              onClick={() => { setTypeKey(t.key); setSelectedId(null); }}>
              {t.plural}
              <span className="count">{project.items.filter((i) => i.type === t.key).length}</span>
            </button>
          ))}
        </nav>

        <ItemList
          project={project} items={visible} selectedId={selected?.id ?? null}
          onSelect={setSelectedId}
          onCreate={() => activeType && void edit({ op: 'create', itemType: activeType })}
        />

        {selected ? (
          <Detail key={selected.id} item={selected} project={project} goTo={goTo} edit={edit} />
        ) : (
          <div className="detail"><div className="empty">Nothing here yet.</div></div>
        )}
      </div>

      {project.diagnostics.length > 0 && <Diagnostics diagnostics={project.diagnostics} />}
    </div>
  );
}

/** Items are grouped by the item type's first single-target link — for needs
 *  that is `originator`, so needs list under the stakeholder who raised them.
 *  Nothing here names a type; a future item type with a one-target link groups
 *  the same way for free. */
function groupingLink(project: Project, type: string | null): LinkTypeDef | null {
  if (!type) return null;
  return Object.values(project.schema.linkTypes)
    .find((l) => l.cardinality === 'one' && acceptsFrom(l, type)) ?? null;
}

function ItemList({ project, items, selectedId, onSelect, onCreate }: {
  project: Project; items: Item[]; selectedId: string | null;
  onSelect: (id: string) => void; onCreate: () => void;
}) {
  const type = items[0]?.type ?? null;
  const link = groupingLink(project, type);
  const byId = useMemo(() => new Map(project.items.map((i) => [i.id, i])), [project.items]);

  const groups = useMemo(() => {
    if (!link) return [{ key: '', header: null as Item | null, items }];
    const out = new Map<string, { header: Item | null; items: Item[] }>();
    for (const item of items) {
      const target = item.links.find((l) => l.role === link.key)?.to ?? '';
      const group = out.get(target) ?? { header: byId.get(target) ?? null, items: [] };
      group.items.push(item);
      out.set(target, group);
    }
    return [...out.entries()].map(([key, g]) => ({ key, ...g }));
  }, [items, link, byId]);

  return (
    <div className="list">
      <div className="list-head">
        <span>{items.length} {items.length === 1 ? 'item' : 'items'}</span>
        <button className="ghost" onClick={onCreate}>+ New</button>
      </div>

      {groups.map((group) => (
        <div key={group.key}>
          {link && (
            <div className="group">
              <span className="name">{group.header?.title ?? 'Unassigned'}</span>
              {group.header && <span className="tag">{String(group.header.attributes.type ?? group.header.type)}</span>}
              <span className="count">{group.items.length}</span>
              <span className="rule" />
            </div>
          )}
          {group.items.map((item) => (
            <button key={item.id} className="row" aria-current={item.id === selectedId}
              onClick={() => onSelect(item.id)}>
              <span className="top">
                <span className="num">{item.number}</span>
                <span className="title">{item.title}</span>
              </span>
              <span className="tags">
                {Object.entries(item.attributes).map(([k, v]) => <span key={k} className="tag">{String(v)}</span>)}
              </span>
            </button>
          ))}
        </div>
      ))}

      {items.length === 0 && <div className="empty" style={{ padding: 24 }}>No items yet.</div>}
    </div>
  );
}

function Detail({ item, project, goTo, edit }: {
  item: Item; project: Project; goTo: (id: string) => void; edit: (op: EditOp) => Promise<void>;
}) {
  const byId = useMemo(() => new Map(project.items.map((i) => [i.id, i])), [project.items]);
  const typeDef = project.schema.itemTypes[item.type];

  const [title, setTitle] = useState(item.title);
  const [description, setDescription] = useState(item.description);
  const [showSource, setShowSource] = useState(false);

  const outgoingTypes = useMemo(
    () => Object.values(project.schema.linkTypes).filter((l) => acceptsFrom(l, item.type)),
    [project.schema.linkTypes, item.type],
  );
  const yamlLinks = item.links.filter((l) => l.where === 'yaml');
  const inline = item.links.filter((l) => l.where === 'inline');

  const save = (patch: Record<string, unknown>) => void edit({ op: 'update', id: item.id, patch });

  const setLink = (role: string, index: number, to: string) => {
    const next = yamlLinks.map((l) => ({ role: l.role, to: l.to }));
    if (to === '') next.splice(indexOfRole(next, role, index), 1);
    else if (index >= countRole(next, role)) next.push({ role, to });
    else next[indexOfRole(next, role, index)] = { role, to };
    save({ links: next });
  };

  const incoming: IncomingLink[] = project.incoming[item.id] ?? [];
  const incomingByRole = useMemo(() => {
    const out = new Map<string, IncomingLink[]>();
    for (const link of incoming) out.set(link.role, [...(out.get(link.role) ?? []), link]);
    return [...out.entries()];
  }, [incoming]);

  const html = useMemo(() => {
    const withLinks = item.description.replace(INLINE_LINK, (_m, role: string, id: string) =>
      `<a href="#${id}" data-id="${id}">${byId.get(id)?.title ?? id}</a>`);
    return marked.parse(withLinks, { async: false }) as string;
  }, [item.description, byId]);

  return (
    <div className="detail">
      <div className="toolbar">
        <span className="num">{item.number}</span>
        <IdField id={item.id} onRename={(to) => void edit({ op: 'rename', id: item.id, to })} />
        <span className="spacer" />
        <button className="ghost" title="Move up" onClick={() => void edit({ op: 'move', id: item.id, delta: -1 })}>↑</button>
        <button className="ghost" title="Move down" onClick={() => void edit({ op: 'move', id: item.id, delta: 1 })}>↓</button>
        <button className="ghost" onClick={() => void edit({ op: 'create', itemType: item.type, afterId: item.id })}>+ New below</button>
        <button className="ghost danger" onClick={() => {
          if (confirm(`Delete "${item.title}"? Links pointing at it will break.`)) void edit({ op: 'delete', id: item.id });
        }}>Delete</button>
      </div>

      <input className="title-input" value={title}
        onChange={(e) => setTitle(e.target.value)}
        onBlur={() => title !== item.title && save({ title })} />

      <div className="attrs">
        {Object.entries(typeDef?.attributes ?? {}).map(([name, def]) => (
          <label key={name} className="field">
            <span>{name}</span>
            {def.type === 'enum' ? (
              <select value={String(item.attributes[name] ?? def.default ?? '')}
                onChange={(e) => save({ attributes: { [name]: e.target.value } })}>
                {(def.values ?? []).map((v) => <option key={v} value={v}>{v}</option>)}
              </select>
            ) : (
              <input value={String(item.attributes[name] ?? '')}
                onChange={(e) => save({ attributes: { [name]: e.target.value } })} />
            )}
          </label>
        ))}
      </div>

      <section className="section">
        <h3>
          Description
          <button className="ghost tiny" onClick={() => setShowSource((s) => !s)}>
            {showSource ? 'preview' : 'edit'}
          </button>
        </h3>
        {showSource ? (
          <textarea className="body-input" value={description} rows={Math.max(6, description.split('\n').length + 2)}
            onChange={(e) => setDescription(e.target.value)}
            onBlur={() => description !== item.description && save({ description })} />
        ) : (
          <div className="prose" onClick={(e) => {
            const a = (e.target as HTMLElement).closest('a[data-id]');
            if (!a) return;
            e.preventDefault();
            goTo(a.getAttribute('data-id')!);
          }} dangerouslySetInnerHTML={{ __html: html || '<p class="muted">No description.</p>' }} />
        )}
      </section>

      {outgoingTypes.length > 0 && (
      <section className="section">
        <h3>Trace links</h3>
        {outgoingTypes.map((linkType) => {
          const current = yamlLinks.filter((l) => l.role === linkType.key);
          const candidates = project.items.filter(
            (c) => acceptsTo(linkType, c.type, item.type) && c.id !== item.id);
          const slots = linkType.cardinality === 'one' ? [current[0]] : [...current, undefined];
          return (
            <div key={linkType.key} className="link-edit">
              <span className="role">{linkType.name}{linkType.required && <em> *</em>}</span>
              <div className="slots">
                {slots.map((link, i) => (
                  <select key={i} value={link?.to ?? ''} onChange={(e) => setLink(linkType.key, i, e.target.value)}>
                    <option value="">{linkType.cardinality === 'one' ? '— none —' : '+ add…'}</option>
                    {candidates.map((c) => (
                      <option key={c.id} value={c.id}>{c.number} · {c.title}</option>
                    ))}
                  </select>
                ))}
              </div>
            </div>
          );
        })}
        {inline.length > 0 && (
          <div className="inline-note">
            Also linked from the description:{' '}
            {inline.map((l, i) => (
              <span key={`${l.role}:${l.to}`}>
                {i > 0 && ', '}
                <button className="linky" onClick={() => goTo(l.to)}>{l.role} → {byId.get(l.to)?.title ?? l.to}</button>
              </span>
            ))}
          </div>
        )}
      </section>
      )}

      {incomingByRole.map(([role, links]) => {
        const linkType = project.schema.linkTypes[role];
        return (
          <section className="section" key={role}>
            <h3>{linkType?.inverse ?? `${role} (incoming)`}</h3>
            {links.map((link) => {
              const source = byId.get(link.from);
              return (
                <button key={link.from} className="link-row" onClick={() => goTo(link.from)}>
                  <span className="num">{source?.number ?? '—'}</span>
                  <span>{source?.title ?? link.from}</span>
                </button>
              );
            })}
          </section>
        );
      })}
    </div>
  );
}

function IdField({ id, onRename }: { id: string; onRename: (to: string) => void }) {
  const [value, setValue] = useState(id);
  const ref = useRef(id);
  if (ref.current !== id) { ref.current = id; if (value !== id) setValue(id); }
  return (
    <input className="id-input" value={value} title="Renaming rewrites every link pointing here"
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => value !== id && onRename(value)} />
  );
}

function countRole(links: { role: string }[], role: string) {
  return links.filter((l) => l.role === role).length;
}
function indexOfRole(links: { role: string }[], role: string, nth: number) {
  let seen = 0;
  for (let i = 0; i < links.length; i++) {
    if (links[i].role === role) { if (seen === nth) return i; seen++; }
  }
  return links.length;
}

function Diagnostics({ diagnostics }: { diagnostics: Diagnostic[] }) {
  return (
    <div className="diags">
      <div className="head">Checks</div>
      {diagnostics.map((d, i) => (
        <div key={i} className={`diag ${d.severity}`}>
          <span className="sev">{d.severity}</span>
          <span className="at">{[d.module, d.line].filter(Boolean).join(':')}</span>
          <span>{d.message}</span>
        </div>
      ))}
    </div>
  );
}
