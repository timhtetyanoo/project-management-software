import { useMemo, useState } from 'react';
import type { Diagnostic, Item, ArtifactDef, Workspace } from '../src/core/types.ts';
import { Badge } from './badges.tsx';
import { Icon } from './icons.tsx';
import { acceptsFrom } from '../src/core/definitions.ts';
import { applyFilters, columnsFor, sortItems, valueOf, type Column, type View } from './table.ts';
import { indentUnder, outdentUnder, siblingsOf, treeOrder } from '../src/core/tree.ts';

/** One line of the table: the item, how deep it sits where its artifact nests,
 *  and whether it holds anything. Zero and false for everything that does not
 *  nest at all. */
interface Row { item: Item; depth: number; parent: boolean; number: string }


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

export function Table({ workspace, type, kind, items, view, setView, onOpen, onNest, onReorder }: {
  workspace: Workspace; type?: ArtifactDef; kind?: string; items: Item[];
  /** Move an item under another of its own, or under nothing. */
  onNest?: (id: string, parent: string) => void;
  /** Move an item up or down among the things beside it. */
  onReorder?: (id: string, by: -1 | 1) => void;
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
  const folded = useMemo(() => new Set(view.folded ?? []), [view.folded]);
  const shown = useMemo(() => {
    const kept = new Set(applyFilters(items, view.filters, allColumns).map((i) => i.id));
    if (type?.tree && !view.sort) {
      // Tree order decides which rows there are as well as their order: what is
      // under a folded item is not on the page at all.
      return treeOrder(items, type.tree, folded).filter(({ item }) => kept.has(item.id));
    }
    return sortItems(items.filter((i) => kept.has(i.id)), view, allColumns)
      .map((item) => ({ item, depth: 0, parent: false, number: '' }));
  }, [items, view, allColumns, type, folded]);

  const fold = (id: string) => setView({
    ...view,
    folded: folded.has(id) ? (view.folded ?? []).filter((f) => f !== id) : [...(view.folded ?? []), id],
  });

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

            {group.items.map(({ item, depth, parent, number }) => (
              <button key={item.id} className="row" style={{ gridTemplateColumns: grid }}
                onClick={() => onOpen(item.id)} title={type?.tree ? item.id : undefined}>
                {columns.map((column) => (
                  <Cell key={column.key} item={item} column={column} all={workspace.items}
                    // The shape is read down the left edge, in the one column
                    // that is about where a thing sits rather than what it is.
                    depth={column.kind === 'ref' ? depth : 0}
                    outline={column.kind === 'ref' && type?.tree ? number : undefined}
                    fold={column.kind === 'ref' && parent
                      ? { open: !folded.has(item.id), toggle: () => fold(item.id) }
                      : undefined}
                    move={column.kind === 'ref' && type?.tree && onNest && onReorder
                      ? {
                        in: indentUnder(item.id, items, type.tree),
                        out: outdentUnder(item.id, items, type.tree),
                        to: (parent: string) => onNest(item.id, parent),
                        at: siblingsOf(item.id, items, type.tree).findIndex((i) => i.id === item.id),
                        of: siblingsOf(item.id, items, type.tree).length,
                        by: (step: -1 | 1) => onReorder(item.id, step),
                      }
                      : undefined}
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

function Cell({ item, column, all, depth = 0, outline, fold, move, problems }: {
  item: Item; column: Column; all: Item[]; depth?: number;
  /** Where this row could go and how to send it there. A level `in` is under
   *  the row above it at its own level; a level `out` is beside what it is
   *  part of, with an empty string for the top; null either way means nowhere
   *  to go. `at` of `of` is its place among the things beside it, which says
   *  whether it can go up or down. */
  move?: {
    in: string | null; out: string | null; to: (parent: string) => void;
    at: number; of: number; by: (step: -1 | 1) => void;
  };
  /** Where the item sits in a breakdown — `1.2.1` — shown in place of the id
   *  where the artifact nests. The id itself is identity and does not move;
   *  this is a reading of position, and moves whenever the shape does. */
  outline?: string;
  /** Where the row holds others, how to show and fold them. */
  fold?: { open: boolean; toggle: () => void };
  problems?: Diagnostic[];
}) {
  // The whole workspace, so a reference in the text reads as the title it names.
  const value = valueOf(item, column, all);
  if (column.kind === 'ref') {
    const label = item.id.split('-')[0];
    return (
      <span className={`id${outline !== undefined ? ' nests' : ''}`}
        style={depth ? { paddingLeft: depth * 15 } : undefined}>
        {outline !== undefined && (fold ? (
          <button className={`fold${fold.open ? ' open' : ''}`}
            title={fold.open ? 'Fold away what is in this' : 'Show what is in this'}
            onClick={(e) => { e.stopPropagation(); fold.toggle(); }}>
            <Icon name="right" size={13} />
          </button>
        ) : <span className="fold-gap" />)}
        {problems && problems.length > 0 && (
          <span className="warn" title={problems.map((d) => d.message).join('\n')}>
            <Icon name="warn" size={13} />
          </span>
        )}
        {outline === undefined ? item.id : `${label}${outline}`}
        {/* Where it goes, not what it is, so it belongs in this column: push a
            row in to make it part of the one above, pull it out to set it
            beside what it was part of. */}
        {move && (
          <span className="moves">
            <button className="move" disabled={move.at <= 0}
              title={move.at <= 0 ? 'First of its own' : 'Up, past the one above it'}
              onClick={(e) => { e.stopPropagation(); move.by(-1); }}>
              <Icon name="up" size={12} />
            </button>
            <button className="move" disabled={move.at >= move.of - 1}
              title={move.at >= move.of - 1 ? 'Last of its own' : 'Down, past the one below it'}
              onClick={(e) => { e.stopPropagation(); move.by(1); }}>
              <Icon name="down" size={12} />
            </button>
            <button className="move" disabled={move.out === null}
              title={move.out === null ? 'Already at the top level' : 'Out a level'}
              onClick={(e) => { e.stopPropagation(); if (move.out !== null) move.to(move.out); }}>
              <Icon name="left" size={12} />
            </button>
            <button className="move" disabled={move.in === null}
              title={move.in === null ? 'Nothing above it to be part of' : 'In, under the one above it'}
              onClick={(e) => { e.stopPropagation(); if (move.in !== null) move.to(move.in); }}>
              <Icon name="right" size={12} />
            </button>
          </span>
        )}
      </span>
    );
  }
  if (column.kind === 'tag') return <span className="tag">{item.tag}</span>;
  // How deep it sits, stepped in rather than drawn: the shape reads off the
  // left edge the way a contents page does. A row that holds others carries
  // the catch that folds them, which is the row's own business rather than a
  // way of opening it.
  if (column.kind === 'title') return <span className="name">{item.title}</span>;
  if (column.kind === 'description') return <span className="desc">{value}</span>;
  if (!value) return <span className="desc" />;
  if (column.attr?.type === 'date') return <span className="date">{value}</span>;
  return <span><Badge value={value} /></span>;
}
