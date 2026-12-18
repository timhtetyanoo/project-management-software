import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { Diagnostic, Item, ArtifactDef, Workspace } from '../src/core/types.ts';
import { Badge } from './badges.tsx';
import { Icon } from './icons.tsx';
import { acceptsFrom } from '../src/core/definitions.ts';
import { applyFilters, columnsFor, sortItems, valueOf, type Column, type View } from './table.ts';
import { attributeValue, isStarred, listOf, starName, valuesOf } from '../src/core/types.ts';
import { SCHEMA } from '../src/core/definitions.ts';
import { canHold, treeOrder } from '../src/core/tree.ts';
import { useDrag } from './drag.ts';
import { FoldAll } from './fold.tsx';

/** One line of the table: the item, how deep it sits where its artifact nests,
 *  and whether it holds anything. Zero and false for everything that does not
 *  nest at all. */
interface Row { item: Item; depth: number; parent: boolean; number: string }

/** The gap the stylesheet puts between columns, which a frozen column has to
 *  cover as well as its own width or the scrolled rows show through it. */
const GAP = 14;

/** No column goes narrower than this: a column you cannot see is a column you
 *  cannot get hold of again. */
const MIN_WIDTH = 56;

/** The column of ticks. Not one of the artifact's own columns — it is about
 *  the table rather than about the items — so it is never hidden, sorted on
 *  or dragged, and the schema knows nothing of it. */
const TICK = '26px';

/** The trace link a list groups under, where it has one: the artifact's first
 *  single-target link in the chain — a need under its stakeholder, a
 *  milestone under the activity it comes out of. Grouping is a traceability
 *  question ("whose needs are these?"), so relations are not candidates, and
 *  neither is a link that only says one thing is a case of another: a party
 *  may be classified as a stakeholder, which is a field on the party and no
 *  reason to break the register into sections.
 *
 *  Null for most artifacts, which have no such link. The switch that turns
 *  grouping on is then not offered at all — a switch that does nothing is
 *  worse than no switch, since it leaves you wondering what you have
 *  misunderstood about it. */
function groupingLink(artifact?: string) {
  if (!artifact) return null;
  return Object.values(SCHEMA.traceLinks)
    .find((l) => l.chain !== false && l.cardinality === 'one' && acceptsFrom(l, artifact)) ?? null;
}


export function TableControls({ type, kind, items, view, setView }: {
  type?: ArtifactDef; kind?: string; view: View; setView: (v: View) => void;
  /** The items the list is showing, for folding the whole breakdown at once. */
  items: Item[];
}) {
  const [open, setOpen] = useState<'columns' | 'filter' | null>(null);
  const columns = columnsFor(type, kind);
  const groups = groupingLink(type?.key);
  // A switch filters like a list of one value: on.
  const enums = columns.filter((c) => c.attr?.type === 'enum' || c.attr?.type === 'bool');
  const activeFilters = Object.values(view.filters).reduce((n, v) => n + v.length, 0);

  const toggle = (list: string[], value: string) =>
    list.includes(value) ? list.filter((v) => v !== value) : [...list, value];

  return (
    <>
      {type?.tree && (
        <FoldAll items={items} tree={type.tree} folded={new Set(view.folded ?? [])}
          setFolded={(folded) => setView({ ...view, folded })} look="chip" />
      )}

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
                    {(column.attr?.type === 'bool' ? ['yes'] : column.attr?.values ?? []).map((value) => {
                      const on = (view.filters[column.key] ?? []).includes(value);
                      return (
                        <button key={value} className="pop-row"
                          onClick={() => setView({
                            ...view,
                            filters: { ...view.filters, [column.key]: toggle(view.filters[column.key] ?? [], value) },
                          })}>
                          <span className={`pop-tick${on ? ' on' : ''}`}>{on && <Icon name="check" size={12} />}</span>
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
                      <span className={`pop-tick${on ? ' on' : ''}`}>{on && <Icon name="check" size={12} />}</span>
                      {column.label}
                    </button>
                  );
                })}
              </div>
              {(groups || view.sort) && (
                <div className="pop-group">
                  <div className="pop-label">Layout</div>
                  {groups && (
                    <button className="pop-row" onClick={() => setView({ ...view, grouped: !view.grouped })}>
                      <span className={`pop-tick${view.grouped ? ' on' : ''}`}>{view.grouped && <Icon name="check" size={12} />}</span>
                      {/* Named for what the rows gather under, not for the
                          link's own name: "Group by activity" rather than
                          "Group by from activity". */}
                      Group by {((groups.to.length === 1
                        ? SCHEMA.artifacts[groups.to[0]]?.name : undefined) ?? groups.name).toLowerCase()}
                    </button>
                  )}
                  {view.sort && (
                    <button className="pop-action" onClick={() => setView({ ...view, sort: null })}>
                      Clear sort ({view.sort.key})
                    </button>
                  )}
                </div>
              )}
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

export function Table({ workspace, type, kind, items, view, setView, onOpen, onAddUnder, onOrder, picked, setPicked, offChart }: {
  workspace: Workspace; type?: ArtifactDef; kind?: string; items: Item[];
  /** Which rows the chart under the list is leaving out, and how to say so.
   *  Absent where the page has no chart to leave anything out of. */
  offChart?: { hidden: ReadonlySet<string>; set: (ids: string[]) => void };
  /** Make a new item under this one, where the artifact nests. */
  onAddUnder?: (parent: string) => void;
  view: View; setView: (v: View) => void;
  onOpen: (id: string) => void;
  /** The rows as they now read, top to bottom, told whenever that changes.
   *  Sorting, filtering, folding and grouping all move rows about, and the
   *  table is the only thing that knows where they ended up — so stepping
   *  from one item to the next, which happens outside it, asks it. */
  onOrder?: (ids: string[]) => void;
  /** The rows ticked, for the edit that is about a set rather than an item. */
  picked: ReadonlySet<string>;
  setPicked: (ids: string[]) => void;
}) {
  const problems = useMemo(() => problemsByItem(workspace.diagnostics), [workspace.diagnostics]);
  const allColumns = columnsFor(type, kind);
  // A tag column with no tags in it only squeezes the titles.
  const tagged = workspace.items.some((i) => i.artifact === type?.key && i.kind === kind && i.tag);
  const columns = allColumns.filter((c) => !view.hidden.includes(c.key) && (c.kind !== 'tag' || tagged));

  /** A column pulled wider or narrower, while the pointer still has it. The
   *  view is written when it is let go: a width is kept in the browser, and
   *  rewriting it on every pixel of travel would store the whole journey. */
  const [pulling, setPulling] = useState<{ key: string; px: number } | null>(null);
  const widthOf = (c: Column) => {
    const px = pulling?.key === c.key ? pulling.px : view.widths?.[c.key];
    return px === undefined ? c.width : `${px}px`;
  };
  const grid = [TICK, ...columns.map(widthOf)].join(' ');

  const head = useRef<HTMLDivElement>(null);
  /** Whether the last gesture was a pull, so the click it ends with does not
   *  also sort the column. Cleared once that click has come and gone. */
  const pulled = useRef(false);
  const pull = useDrag<{ key: string; from: number; x0: number }>({
    move: (e, held) => {
      lastX.current = e.clientX;
      pulled.current = true;
      setPulling({ key: held.key, px: Math.max(MIN_WIDTH, Math.round(held.from + e.clientX - held.x0)) });
    },
    end: (held, moved) => {
      setPulling(null);
      setTimeout(() => { pulled.current = false; }, 0);
      if (!moved) return;
      const px = Math.max(MIN_WIDTH, Math.round(held.from + lastX.current - held.x0));
      setView({ ...view, widths: { ...view.widths, [held.key]: px } });
    },
  });
  const lastX = useRef(0);
  /** Back to the width the column works out for itself. */
  const letGo = (key: string) => {
    const rest = { ...view.widths };
    delete rest[key];
    setView({ ...view, widths: rest });
  };

  /** The columns that keep their place when the table is scrolled sideways,
   *  by how far from the left edge each one sits.
   *
   *  Which row am I looking at is the one question a wide table stops being
   *  able to answer: scroll right past nine columns of a register and the
   *  dates and badges are anybody's. So the id holds still, and the title
   *  with it, and everything after them scrolls underneath.
   *
   *  Only while the widths before it are fixed. A column that stretches has
   *  no left edge to pin anything to, so the freezing stops there — which in
   *  practice means at the title, the last column before the flexible ones. */
  const frozen = useMemo(() => {
    const out = new Map<string, number>();
    let at = 0;
    for (const column of columns) {
      out.set(column.key, at);
      if (column.kind === 'title') break;
      const fixed = /^(\d+(?:\.\d+)?)px$/.exec(widthOf(column));
      if (!fixed) { out.delete(column.key); break; }
      at += Number(fixed[1]) + GAP;
    }
    return out;
    // Re-read when a width changes: what holds still depends on what is fixed.
  }, [columns, view.widths, pulling]);

  const byId = useMemo(() => new Map(workspace.items.map((i) => [i.id, i])), [workspace.items]);

  /** What the rows group under, where the artifact has anything to group by
   *  and the switch is on. Nothing here names an artifact. */
  const link = useMemo(
    () => (view.grouped ? groupingLink(type?.key) : null),
    [type, view.grouped],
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

  /** Said on every change of order rather than on every render: the list is
   *  compared as one string, so a table that merely redrew says nothing. */
  const order = groups.flatMap((g) => g.items.map((r) => r.item.id)).join(' ');
  useEffect(() => { onOrder?.(order ? order.split(' ') : []); }, [order, onOrder]);

  const sortBy = (key: string) => {
    if (view.sort?.key !== key) return setView({ ...view, sort: { key, dir: 'asc' } });
    if (view.sort.dir === 'asc') return setView({ ...view, sort: { key, dir: 'desc' } });
    setView({ ...view, sort: null });
  };

  return (
    <div className="table">
      <div className="table-inner">
      <div className="headrow" ref={head} style={{ gridTemplateColumns: grid }}>
        <span className="tickcell">
          <input type="checkbox" className="tick" aria-label="Select every row shown"
            checked={shown.length > 0 && shown.every((r) => picked.has(r.item.id))}
            ref={(el) => { if (el) el.indeterminate = picked.size > 0 && !shown.every((r) => picked.has(r.item.id)); }}
            onChange={(e) => setPicked(e.target.checked ? shown.map((r) => r.item.id) : [])} />
        </span>
        {columns.map((column) => (
          <button key={column.key} style={stick(frozen.get(column.key))}
            className={`sorter${view.sort?.key === column.key ? ' on' : ''}${frozen.has(column.key) ? ' frozen' : ''}`}
            onClick={() => { if (!pulled.current) sortBy(column.key); }}>
            {column.label}
            {view.sort?.key === column.key && <Icon name={view.sort.dir === 'asc' ? 'asc' : 'desc'} size={12} />}
            {/* The edge between this column and the next. Dragging it is not
                a press on the header, so the sort does not follow. */}
            <span className="widener" title={`Drag to set the width of ${column.label}; double-click to let it choose again`}
              onPointerDown={(e) => {
                e.stopPropagation();
                const cell = (e.currentTarget.parentElement as HTMLElement).getBoundingClientRect();
                lastX.current = e.clientX;
                pull.start(e, { key: column.key, from: cell.width, x0: e.clientX });
              }}
              // The edge is not the header: neither the clicks a double-click
              // is made of, nor the one a drag ends with, may sort it.
              onClick={(e) => e.stopPropagation()}
              onDoubleClick={(e) => { e.stopPropagation(); letGo(column.key); }} />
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
                {/* The whole group at once, which is the point of grouping
                    them: a chart is thinned an activity at a time far more
                    often than a milestone at a time. */}
                {offChart && (() => {
                  const mine = group.items.map((g) => g.item.id);
                  const off = mine.every((id) => offChart.hidden.has(id));
                  return (
                    <button className={`offchart${off ? ' off' : ''}`}
                      title={off ? 'Show this group on the chart' : 'Hide this group from the chart'}
                      onClick={() => offChart.set(off
                        ? [...offChart.hidden].filter((id) => !mine.includes(id))
                        : [...new Set([...offChart.hidden, ...mine])])}>
                      <Icon name={off ? 'hide' : 'show'} size={13} />
                    </button>
                  );
                })()}
                <span className="rule" />
              </div>
            )}

            {group.items.map(({ item, depth, parent, number }) => (
              <div key={item.id}
                className={`row${picked.has(item.id) ? ' picked' : ''}`}
                style={{ gridTemplateColumns: grid }} role="button" tabIndex={0}
                onClick={() => onOpen(item.id)} title={type?.tree ? item.id : undefined}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(item.id); } }}>
                <span className="tickcell" onClick={(e) => e.stopPropagation()}>
                  <input type="checkbox" className="tick" aria-label={`Select ${item.id}`}
                    checked={picked.has(item.id)}
                    onChange={(e) => setPicked(e.target.checked
                      ? [...picked, item.id]
                      : [...picked].filter((p) => p !== item.id))} />
                </span>
                {columns.map((column) => (
                  <Cell key={column.key} item={item} column={column} all={workspace.items}
                    stick={frozen.get(column.key)}
                    // The shape is read down the left edge, in the one column
                    // that is about where a thing sits rather than what it is.
                    depth={column.kind === 'ref' ? depth : 0}
                    outline={column.kind === 'ref' && type?.tree ? number : undefined}
                    fold={column.kind === 'ref' && parent
                      ? { open: !folded.has(item.id), toggle: () => fold(item.id) }
                      : undefined}
                    // Nothing can go inside something on the last level the
                    // breakdown has, so the row does not offer it.
                    addUnder={column.kind === 'ref' && type?.tree && onAddUnder
                      && canHold(item.id, items, type.tree)
                      ? { name: type.name.toLowerCase(), add: () => onAddUnder(item.id) }
                      : undefined}
                    offChart={column.kind === 'ref' && offChart
                      ? {
                        off: offChart.hidden.has(item.id),
                        toggle: () => offChart.set(offChart.hidden.has(item.id)
                          ? [...offChart.hidden].filter((id) => id !== item.id)
                          : [...offChart.hidden, item.id]),
                      }
                      : undefined}
                    problems={problems.get(item.id)} />
                ))}
              </div>
            ))}
          </div>
        ))
      )}
      </div>
    </div>
  );
}

/** Where a frozen column sits, as a style. Undefined for one that scrolls. */
function stick(left: number | undefined): CSSProperties | undefined {
  return left === undefined ? undefined : { position: 'sticky', left };
}

function Cell({ item, column, all, depth = 0, outline, fold, addUnder, offChart, problems, stick: left }: {
  item: Item; column: Column; all: Item[]; depth?: number;
  /** How far from the left edge it holds still, where it does. */
  stick?: number;
  /** Making one more, inside this one. */
  addUnder?: { name: string; add: () => void };
  /** Where the item sits in a breakdown — `1.2.1` — shown in place of the id
   *  where the artifact nests. The id itself is identity and does not move;
   *  this is a reading of position, and moves whenever the shape does. */
  outline?: string;
  /** Where the row holds others, how to show and fold them. */
  fold?: { open: boolean; toggle: () => void };
  /** Whether the chart under the list is leaving this row out, and how to say
   *  otherwise. Absent where the page has no chart. */
  offChart?: { off: boolean; toggle: () => void };
  problems?: Diagnostic[];
}) {
  // The whole workspace, so a reference in the text reads as the title it names.
  const value = valueOf(item, column, all);
  /** Every branch below returns the row's grid child, so each one carries the
   *  holding-still where it has any. */
  const cell = (className: string, style?: CSSProperties) => ({
    className: left === undefined ? className : `${className} frozen`,
    style: { ...style, ...stick(left) },
  });
  if (column.kind === 'ref') {
    const label = item.id.split('-')[0];
    return (
      <span {...cell(`id${outline !== undefined ? ' nests' : ''}`, depth ? { paddingLeft: depth * 15 } : undefined)}>
        {outline !== undefined && (fold ? (
          <button className={`fold${fold.open ? ' open' : ''}`}
            title={fold.open ? 'Collapse' : 'Expand'} aria-label={fold.open ? 'Collapse' : 'Expand'} aria-expanded={fold.open}
            onClick={(e) => { e.stopPropagation(); fold.toggle(); }}>
            <Icon name="right" size={15} />
          </button>
        ) : <span className="fold-gap" />)}
        {problems && problems.length > 0 && (
          <span className="warn" title={problems.map((d) => d.message).join('\n')}>
            <Icon name="warn" size={13} />
          </span>
        )}
        {outline === undefined ? item.id : `${label}${outline}`}
        {/* One more, inside this one. Where something sits is settled when it
            is made — under the thing it is part of — rather than afterwards. */}
        {addUnder && (
          <button className="under" title={`New ${addUnder.name} under this`}
            onClick={(e) => { e.stopPropagation(); addUnder.add(); }}>
            <Icon name="plus" size={12} />
          </button>
        )}
        {/* Only the chart. The row itself is untouched — same ink, same
            place — because this says what is drawn below, not what the
            register holds. The struck eye is the whole of the signal. */}
        {offChart && (
          <button className={`offchart${offChart.off ? ' off' : ''}`}
            title={offChart.off ? 'Show on the chart' : 'Hide from the chart'}
            onClick={(e) => { e.stopPropagation(); offChart.toggle(); }}>
            <Icon name={offChart.off ? 'hide' : 'show'} size={12} />
          </button>
        )}
      </span>
    );
  }
  if (column.kind === 'tag') return <span {...cell('tag')}>{item.tag}</span>;
  // How deep it sits, stepped in rather than drawn: the shape reads off the
  // left edge the way a contents page does. A row that holds others carries
  // the catch that folds them, which is the row's own business rather than a
  // way of opening it.
  if (column.kind === 'title') {
    const def = SCHEMA.artifacts[item.artifact];
    return (
      <span {...cell('name')}>
        {isStarred(item, def) && <span className="star" title={starName(def)}><Icon name="star" size={13} /></span>}
        {item.title}
      </span>
    );
  }
  if (column.kind === 'description') return <span {...cell('desc')}>{value}</span>;
  if (!value) return <span {...cell('desc')} />;
  if (column.attr?.type === 'date') return <span {...cell('date')}>{value}</span>;
  if (column.attr?.type === 'bool') return <span {...cell('')}><Badge value="yes" /></span>;
  // Names somebody wrote, not values from a list, so they read as prose with
  // commas between rather than as a row of badges.
  if (column.attr?.type === 'list') {
    const names = listOf(attributeValue(item.attributes, column.key, SCHEMA.artifacts[item.artifact]));
    return <span {...cell('desc')} title={names.join('\n')}>{names.join(', ')}</span>;
  }
  // One badge per value, so a row says all of what it holds rather than the
  // first of them with the rest hidden behind a comma.
  if (column.attr?.many) {
    return (
      <span {...cell('badges')}>
        {valuesOf(attributeValue(item.attributes, column.key, SCHEMA.artifacts[item.artifact]))
          .map((v) => <Badge key={v} value={v} />)}
      </span>
    );
  }
  return <span {...cell('')}><Badge value={value} /></span>;
}
