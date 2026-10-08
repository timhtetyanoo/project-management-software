import { useMemo, useState } from 'react';
import type { Diagnostic, Item, ArtifactDef, Workspace } from '../src/core/types.ts';
import { Badge } from './badges.tsx';
import { Icon } from './icons.tsx';
import { acceptsFrom } from '../src/core/definitions.ts';
import { applyFilters, columnsFor, sortItems, valueOf, type Column, type View } from './table.ts';
import { treeOrder } from '../src/core/tree.ts';

/** One line of the table: the item, and how deep it sits where its artifact
 *  nests. Zero for everything that does not. */
interface Row { item: Item; depth: number }


export function TableControls({ type, kind, view, setView }: {
  type?: ArtifactDef; kind?: string; view: View; setView: (v: View) => void;
}) {
  const [open, setOpen] = useState<'columns' | 'filter' | null>(null);
  const columns = columnsFor(type, kind);
  const enums = columns.filter((c) => c.attr?.type === 'enum');
  const activeFilters = Object.values(view.filters).reduce((n, v) => n + v.length, 0);

  const toggle = (list: string[], value: string) =>
    list.includes(value) ? list.filter((v) => v !== value) : [...list, value];

  return (
    <>
      {enums.length > 0 && (
        <div className="anchor">
          <button className={`chip${activeFilters ? ' on' : ''}`}
            onClick={() => setOpen(open === 'filter' ? null : 'filter')}>
            <Icon name="filter" size={14} /> Filter{activeFilters > 0 && <span className="n">{activeFilters}</span>}
          </button>
          {open === 'filter' && (
            <>
              <div className="menu-scrim" onClick={() => setOpen(null)} />
              <div className="popover">
                {enums.map((column) => (
                  <div key={column.key} className="pop-group">
                    <div className="pop-label">{column.label}</div>
                    {(column.attr?.values ?? []).map((value) => {
                      const on = (view.filters[column.key] ?? []).includes(value);
                      return (
                        <button key={value} className="pop-row"
                          onClick={() => setView({
                            ...view,
                            filters: { ...view.filters, [column.key]: toggle(view.filters[column.key] ?? [], value) },
                          })}>
                          <span className={`tick${on ? ' on' : ''}`}>{on && <Icon name="check" size={12} />}</span>
                          <Badge value={value} />
                        </button>
                      );
                    })}
                  </div>
                ))}
                {activeFilters > 0 && (
                  <button className="pop-clear" onClick={() => setView({ ...view, filters: {} })}>
                    Clear all filters
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      )}

      <div className="anchor">
        <button className={`chip${view.hidden.length ? ' on' : ''}`}
          onClick={() => setOpen(open === 'columns' ? null : 'columns')}>
          <Icon name="columns" size={14} /> Columns
        </button>
        {open === 'columns' && (
          <>
            <div className="menu-scrim" onClick={() => setOpen(null)} />
            <div className="popover">
              <div className="pop-group">
                <div className="pop-label">Show</div>
                {columns.map((column) => {
                  const on = !view.hidden.includes(column.key);
                  const last = columns.length - view.hidden.length === 1 && on;
                  return (
                    <button key={column.key} className="pop-row" disabled={last}
                      onClick={() => setView({ ...view, hidden: toggle(view.hidden, column.key) })}>
                      <span className={`tick${on ? ' on' : ''}`}>{on && <Icon name="check" size={12} />}</span>
                      {column.label}
                    </button>
                  );
                })}
              </div>
              <div className="pop-group">
                <div className="pop-label">Layout</div>
                <button className="pop-row" onClick={() => setView({ ...view, grouped: !view.grouped })}>
                  <span className={`tick${view.grouped ? ' on' : ''}`}>{view.grouped && <Icon name="check" size={12} />}</span>
                  Group rows
                </button>
                {view.sort && (
                  <button className="pop-action" onClick={() => setView({ ...view, sort: null })}>
                    Clear sort ({view.sort.key})
                  </button>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </>
  );
}

/** An item's own problems, indexed for the row flag. Diagnostics already carry
 *  the item they belong to, so nothing is recomputed here. */
export function problemsByItem(diagnostics: Diagnostic[]): Map<string, Diagnostic[]> {
  const out = new Map<string, Diagnostic[]>();
  for (const d of diagnostics) {
    if (!d.itemId) continue;
    out.set(d.itemId, [...(out.get(d.itemId) ?? []), d]);
  }
  return out;
}

export function Table({ workspace, type, kind, items, view, setView, onOpen }: {
  workspace: Workspace; type?: ArtifactDef; kind?: string; items: Item[];
  view: View; setView: (v: View) => void;
  onOpen: (id: string) => void;
}) {
  const problems = useMemo(() => problemsByItem(workspace.diagnostics), [workspace.diagnostics]);
  const allColumns = columnsFor(type, kind);
  // A tag column with no tags in it only squeezes the titles.
  const tagged = workspace.items.some((i) => i.artifact === type?.key && i.kind === kind && i.tag);
  const columns = allColumns.filter((c) => !view.hidden.includes(c.key) && (c.kind !== 'tag' || tagged));
  const grid = columns.map((c) => c.width).join(' ');

  const byId = useMemo(() => new Map(workspace.items.map((i) => [i.id, i])), [workspace.items]);

  /** Rows group under the target of the artifact's first single-target trace
   *  link — for needs that is the stakeholder. Grouping is a traceability
   *  question ("whose needs are these?"), so relations are not candidates.
   *  Nothing here names an artifact. */
  const link = useMemo(
    () => (type && view.grouped
      ? Object.values(workspace.schema.traceLinks).find((l) => l.cardinality === 'one' && acceptsFrom(l, type.key)) ?? null
      : null),
    [workspace.schema.traceLinks, type, view.grouped],
  );

  /** The rows, and how deep each one sits. An artifact whose items nest reads
   *  as the shape it is — each one under what it is part of — until a column
   *  is sorted on, which asks a different question and gets a flat answer. */
  const shown = useMemo(() => {
    const kept = applyFilters(items, view.filters, allColumns);
    if (type?.tree && !view.sort) {
      const depth = new Map(treeOrder(items, type.tree).map(({ item, depth: d }) => [item.id, d]));
      const order = new Map([...depth.keys()].map((id, at) => [id, at]));
      return [...kept]
        .sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0))
        .map((item) => ({ item, depth: depth.get(item.id) ?? 0 }));
    }
    return sortItems(kept, view, allColumns).map((item) => ({ item, depth: 0 }));
  }, [items, view, allColumns, type]);

  /** Groups follow the order of their target items in their own module, so
   *  needs list under stakeholders in stakeholder order. Unassigned sorts last. */
  const groups = useMemo(() => {
    if (!link) return [{ key: '', header: null as Item | null, items: shown }];
    const out = new Map<string, { header: Item | null; items: Row[] }>();
    for (const row of shown) {
      const to = row.item.links.find((l) => l.role === link.key)?.to ?? '';
      const g = out.get(to) ?? { header: byId.get(to) ?? null, items: [] };
      g.items.push(row);
      out.set(to, g);
    }
    return [...out.entries()]
      .map(([key, g]) => ({ key, ...g }))
      .sort((a, b) =>
        (a.header?.position ?? Number.MAX_SAFE_INTEGER) - (b.header?.position ?? Number.MAX_SAFE_INTEGER));
  }, [shown, link, byId]);

  const sortBy = (key: string) => {
    if (view.sort?.key !== key) return setView({ ...view, sort: { key, dir: 'asc' } });
    if (view.sort.dir === 'asc') return setView({ ...view, sort: { key, dir: 'desc' } });
    setView({ ...view, sort: null });
  };

  return (
    <div className="table">
      <div className="table-inner">
      <div className="headrow" style={{ gridTemplateColumns: grid }}>
        {columns.map((column) => (
          <button key={column.key} className={`sorter${view.sort?.key === column.key ? ' on' : ''}`}
            onClick={() => sortBy(column.key)}>
            {column.label}
            {view.sort?.key === column.key && <Icon name={view.sort.dir === 'asc' ? 'asc' : 'desc'} size={12} />}
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <div className="emptystate">
          {items.length === 0
            ? `No ${type?.plural.toLowerCase()} yet.`
            : `No ${type?.plural.toLowerCase()} match the current search and filters.`}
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

            {group.items.map(({ item, depth }) => (
              <button key={item.id} className="row" style={{ gridTemplateColumns: grid }}
                onClick={() => onOpen(item.id)}>
                {columns.map((column) => (
                  <Cell key={column.key} item={item} column={column} all={workspace.items}
                    depth={column.kind === 'title' ? depth : 0}
                    problems={problems.get(item.id)} />
                ))}
              </button>
            ))}
          </div>
        ))
      )}
      </div>
    </div>
  );
}

function Cell({ item, column, all, depth = 0, problems }: {
  item: Item; column: Column; all: Item[]; depth?: number; problems?: Diagnostic[];
}) {
  // The whole workspace, so a reference in the text reads as the title it names.
  const value = valueOf(item, column, all);
  if (column.kind === 'ref') {
    return (
      <span className="id">
        {problems && problems.length > 0 && (
          <span className="warn" title={problems.map((d) => d.message).join('\n')}>
            <Icon name="warn" size={13} />
          </span>
        )}
        {item.id}
      </span>
    );
  }
  if (column.kind === 'tag') return <span className="tag">{item.tag}</span>;
  // How deep it sits, stepped in rather than drawn: the shape reads off the
  // left edge the way a contents page does.
  if (column.kind === 'title') {
    return <span className="name" style={depth ? { paddingLeft: depth * 16 } : undefined}>{item.title}</span>;
  }
  if (column.kind === 'description') return <span className="desc">{value}</span>;
  if (!value) return <span className="desc" />;
  if (column.attr?.type === 'date') return <span className="date">{value}</span>;
  return <span><Badge value={value} /></span>;
}
