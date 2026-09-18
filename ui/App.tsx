import { useCallback, useEffect, useMemo, useState } from 'react';
import { marked } from 'marked';
import type { Diagnostic, IncomingLink, Item, Project, TraceLink } from '../src/core/types.ts';

type Payload = { ok: true; project: Project } | { ok: false; error: string };

export function App() {
  const [payload, setPayload] = useState<Payload | null>(null);
  const [typeKey, setTypeKey] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const res = await fetch('/api/project');
    setPayload(await res.json());
  }, []);

  useEffect(() => { void reload(); }, [reload]);

  // Follow the files. The server holds the request open until something in the
  // project changes, so an edit in any editor shows up without a refresh.
  useEffect(() => {
    let live = true;
    (async () => {
      while (live) {
        try {
          const res = await fetch('/api/changes');
          const { changed } = await res.json();
          if (!live) return;
          if (changed) await reload();
        } catch {
          await new Promise((r) => setTimeout(r, 2000));
        }
      }
    })();
    return () => { live = false; };
  }, [reload]);

  if (!payload) return <div className="fatal">Loading…</div>;
  if (!payload.ok) {
    return (
      <div className="fatal">
        <h2>Could not load the project</h2>
        <pre>{payload.error}</pre>
      </div>
    );
  }

  const project = payload.project;
  const types = Object.values(project.schema.itemTypes);
  const activeType = typeKey ?? types[0]?.key ?? null;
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
        {project.schema.project.description && (
          <span className="desc">{project.schema.project.description}</span>
        )}
        <span className="spacer" />
        {errors > 0 && <span className="pill bad">{errors} {errors === 1 ? 'error' : 'errors'}</span>}
        {warnings > 0 && <span className="pill meh">{warnings} {warnings === 1 ? 'warning' : 'warnings'}</span>}
        {project.diagnostics.length === 0 && <span className="pill ok">checks pass</span>}
      </header>

      <div className="columns">
        <nav className="sidebar">
          <div className="label">Item types</div>
          {types.map((t) => (
            <button
              key={t.key}
              aria-current={t.key === activeType}
              onClick={() => { setTypeKey(t.key); setSelectedId(null); }}
            >
              {t.plural}
              <span className="count">{project.items.filter((i) => i.type === t.key).length}</span>
            </button>
          ))}
        </nav>

        <div className="list">
          {visible.map((item) => (
            <button
              key={item.id}
              className="row"
              aria-current={item.id === selected?.id}
              onClick={() => setSelectedId(item.id)}
            >
              <span className="top">
                <span className="num">{item.number}</span>
                <span className="title">{item.title}</span>
              </span>
              <span className="tags">
                {Object.entries(item.attributes).map(([k, v]) => (
                  <span key={k} className="tag">{String(v)}</span>
                ))}
              </span>
            </button>
          ))}
          {visible.length === 0 && <div className="empty" style={{ padding: 24 }}>No items.</div>}
        </div>

        {selected ? (
          <Detail item={selected} project={project} goTo={goTo} />
        ) : (
          <div className="detail"><div className="empty">Nothing selected.</div></div>
        )}
      </div>

      {project.diagnostics.length > 0 && <Diagnostics diagnostics={project.diagnostics} />}
    </div>
  );
}

function Detail({ item, project, goTo }: { item: Item; project: Project; goTo: (id: string) => void }) {
  const byId = useMemo(
    () => new Map(project.items.map((i) => [i.id, i])),
    [project.items],
  );
  const incoming: IncomingLink[] = project.incoming[item.id] ?? [];

  // The same edge can be authored in the yaml block and again in the prose.
  // Show it once, but say where it was written.
  const outgoing = useMemo(() => {
    const merged = new Map<string, Omit<TraceLink, 'where'> & { where: string }>();
    for (const link of item.links) {
      const key = `${link.role}:${link.to}`;
      const prior = merged.get(key);
      merged.set(key, {
        ...link,
        where: prior && prior.where !== link.where ? 'yaml + inline' : link.where,
      });
    }
    return [...merged.values()];
  }, [item.links]);

  const html = useMemo(() => {
    // Turn [[role:id]] into a real link before the markdown pass, so inline
    // trace links are navigable rather than literal brackets.
    const withLinks = item.description.replace(
      /\[\[([A-Za-z][\w-]*):([\w-]+)\]\]/g,
      (_m, role: string, id: string) => {
        const target = byId.get(id);
        return `<a href="#${id}" data-id="${id}">${target ? target.title : id}</a>`;
      },
    );
    return marked.parse(withLinks, { async: false }) as string;
  }, [item.description, byId]);

  const onProseClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const anchor = (e.target as HTMLElement).closest('a[data-id]');
    if (!anchor) return;
    e.preventDefault();
    goTo(anchor.getAttribute('data-id')!);
  };

  const typeDef = project.schema.itemTypes[item.type];

  return (
    <div className="detail">
      <div className="num">{item.number} · {item.id}</div>
      <h2>{item.title}</h2>

      <div className="attrs">
        {Object.keys(typeDef?.attributes ?? {}).map((name) => {
          const value = item.attributes[name] ?? typeDef?.attributes[name]?.default;
          if (value === undefined) return null;
          return <span key={name} className="tag strong">{name}: {String(value)}</span>;
        })}
      </div>

      {item.description
        ? <div className="prose" onClick={onProseClick} dangerouslySetInnerHTML={{ __html: html }} />
        : <div className="empty">No description.</div>}

      {outgoing.length > 0 && (
        <section className="section">
          <h3>Traces to</h3>
          {outgoing.map((link) => {
            const target = byId.get(link.to);
            return (
              <button key={`${link.role}:${link.to}`} className="link-row" onClick={() => goTo(link.to)}>
                <span className="role">{project.schema.linkTypes[link.role]?.name ?? link.role}</span>
                <span className="num">{target?.number ?? '—'}</span>
                <span>{target?.title ?? link.to}</span>
                <span className="where">{link.where}</span>
              </button>
            );
          })}
        </section>
      )}

      {incoming.length > 0 && (
        <section className="section">
          <h3>Traced from</h3>
          {incoming.map((link) => {
            const source = byId.get(link.from);
            const role = project.schema.linkTypes[link.role];
            return (
              <button key={`${link.role}:${link.from}`} className="link-row" onClick={() => goTo(link.from)}>
                <span className="role">{role?.inverse ?? `${link.role} (in)`}</span>
                <span className="num">{source?.number ?? '—'}</span>
                <span>{source?.title ?? link.from}</span>
              </button>
            );
          })}
        </section>
      )}

      {outgoing.length === 0 && incoming.length === 0 && (
        <section className="section">
          <h3>Trace links</h3>
          <div className="empty" style={{ padding: '8px 0' }}>None. This item stands alone.</div>
        </section>
      )}
    </div>
  );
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
