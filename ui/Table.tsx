import { useMemo, useState } from 'react';
import type { Item, ItemTypeDef, LinkTypeDef, Project } from '../src/core/types.ts';
import { Badge } from './badges.tsx';
import { Icon } from './icons.tsx';
import { applyFilters, columnsFor, sortItems, valueOf, type Column, type View } from './table.ts';

const acceptsFrom = (l: LinkTypeDef, t: string) => l.from === '*' || l.from.includes(t);

/** Marks the drop zone at the end of a group, which has no row to sit before.
 *  Ids are slugs, so this cannot collide with one. */
const TAIL = '@@tail';

export type EditFn = (op: {
  op: 'reorder'; id: string; beforeId?: string | null; afterId?: string | null;
  setLink?: { role: string; to: string };
}) => Promise<void>;

export function TableControls({ type, view, setView }: {
  type?: ItemTypeDef; view: View; setView: (v: View) => void;
}) {
  const [open, setOpen] = useState<'columns' | 'filter' | null>(null);
  const columns = columnsFor(type);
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

export function Table({ project, type, items, search, view, setView, onOpen, edit }: {
  project: Project; type?: ItemTypeDef; items: Item[]; search: string;
  view: View; setView: (v: View) => void;
  onOpen: (id: string) => void; edit: EditFn;
}) {
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropOn, setDropOn] = useState<{ id: string | null; group: string } | null>(null);
  // A row only becomes draggable once the grip is pressed, so a drag across a
  // title selects text rather than reordering.
  const [gripped, setGripped] = useState<string | null>(null);

  const allColumns = columnsFor(type);
  const columns = allColumns.filter((c) => !view.hidden.includes(c.key));
  const grid = `18px ${columns.map((c) => c.width).join(' ')}`;

  const byId = useMemo(() => new Map(project.items.map((i) => [i.id, i])), [project.items]);

  /** Rows group under the target of the item type's first single-target link —
   *  for needs that is `originator`. Nothing here names a type. */
  const link = useMemo(
    () => (type && view.grouped
      ? Object.values(project.schema.linkTypes).find((l) => l.cardinality === 'one' && acceptsFrom(l, type.key)) ?? null
      : null),
    [project.schema.linkTypes, type, view.grouped],
  );

  const shown = useMemo(
    () => sortItems(applyFilters(items, view.filters, allColumns), view, allColumns),
    [items, view, allColumns],
  );

  // Reordering writes document order, so it only makes sense when the rows are
  // shown in document order and none are hidden.
  const canReorder = !search && !view.sort && Object.values(view.filters).every((v) => v.length === 0);

  /** Groups follow the order of their target items in their own module, so
   *  needs list under stakeholders in stakeholder order. Unassigned sorts last. */
  const groups = useMemo(() => {
    if (!link) return [{ key: '', header: null as Item | null, items: shown }];
    const out = new Map<string, { header: Item | null; items: Item[] }>();
    for (const item of shown) {
      const to = item.links.find((l) => l.role === link.key)?.to ?? '';
      const g = out.get(to) ?? { header: byId.get(to) ?? null, items: [] };
      g.items.push(item);
      out.set(to, g);
    }
    return [...out.entries()]
      .map(([key, g]) => ({ key, ...g }))
      .sort((a, b) =>
        (a.header?.position ?? Number.MAX_SAFE_INTEGER) - (b.header?.position ?? Number.MAX_SAFE_INTEGER));
  }, [shown, link, byId]);

  const drop = (target: { beforeId?: string; afterId?: string }, groupKey: string) => {
    const id = dragId;
    setDragId(null);
    setDropOn(null);
    setGripped(null);
    if (!id || target.beforeId === id || target.afterId === id) return;
    const dragged = project.items.find((i) => i.id === id);
    const currentGroup = link ? dragged?.links.find((l) => l.role === link.key)?.to ?? '' : '';
    const setLink = link && groupKey !== currentGroup ? { role: link.key, to: groupKey } : undefined;
    void edit({ op: 'reorder', id, ...target, setLink });
  };

  const sortBy = (key: string) => {
    if (view.sort?.key !== key) return setView({ ...view, sort: { key, dir: 'asc' } });
    if (view.sort.dir === 'asc') return setView({ ...view, sort: { key, dir: 'desc' } });
    setView({ ...view, sort: null });
  };

  return (
    <div className="table">
      <div className="headrow" style={{ gridTemplateColumns: grid }}>
        <div />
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
              <div
                className={`group${dropOn?.group === group.key && dropOn.id === group.items[0]?.id ? ' drop-into' : ''}`}
                onDragOver={(e) => { if (!dragId) return; e.preventDefault(); setDropOn({ id: group.items[0]?.id ?? null, group: group.key }); }}
                onDrop={(e) => { e.preventDefault(); drop({ beforeId: group.items[0]?.id }, group.key); }}
              >
                <span className="name">{group.header?.title ?? 'Unassigned'}</span>
                {group.header?.attributes.type != null && <Badge value={String(group.header.attributes.type)} />}
                <span className="count">{group.items.length}</span>
                <span className="rule" />
              </div>
            )}

            {group.items.map((item) => (
              <button key={item.id}
                className={`row${dragId === item.id ? ' dragging' : ''}${dropOn?.id === item.id ? ' drop-before' : ''}`}
                style={{ gridTemplateColumns: grid }}
                draggable={canReorder && gripped === item.id}
                onDragStart={(e) => { setDragId(item.id); e.dataTransfer.effectAllowed = 'move'; }}
                onDragEnd={() => { setDragId(null); setDropOn(null); setGripped(null); }}
                onDragOver={(e) => { if (!dragId || dragId === item.id) return; e.preventDefault(); setDropOn({ id: item.id, group: group.key }); }}
                onDrop={(e) => { e.preventDefault(); drop({ beforeId: item.id }, group.key); }}
                onClick={() => onOpen(item.id)}>
                <span
                  className={`grip${canReorder ? '' : ' off'}`}
                  title={canReorder ? 'Drag to reorder' : 'Clear the sort, search and filters to reorder'}
                  onMouseDown={() => canReorder && setGripped(item.id)}
                  onMouseUp={() => setGripped(null)}
                  onClick={(e) => e.stopPropagation()}
                >
                  <Icon name="grip" size={14} />
                </span>
                {columns.map((column) => <Cell key={column.key} item={item} column={column} />)}
              </button>
            ))}

            {dragId && canReorder && group.items.length > 0 && (
              <div
                className={`drop-tail${dropOn?.group === group.key && dropOn.id === TAIL ? ' active' : ''}`}
                onDragOver={(e) => { e.preventDefault(); setDropOn({ id: TAIL, group: group.key }); }}
                onDrop={(e) => { e.preventDefault(); drop({ afterId: group.items[group.items.length - 1].id }, group.key); }}
              />
            )}
          </div>
        ))
      )}
    </div>
  );
}

function Cell({ item, column }: { item: Item; column: Column }) {
  const value = valueOf(item, column);
  if (column.kind === 'ref') return <span className="id">{item.number}</span>;
  if (column.kind === 'title') return <span className="name">{item.title}</span>;
  if (column.kind === 'description') return <span className="desc">{value}</span>;
  if (!value) return <span className="desc" />;
  if (column.attr?.type === 'date') return <span className="date">{value}</span>;
  return <span><Badge value={value} /></span>;
}
