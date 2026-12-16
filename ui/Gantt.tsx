import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ArtifactDef, GanttDef, Item, TreeDef } from '../src/core/types.ts';
import { barOf, boundsOf, heldWithin, spanFits, STANDING, standingOf, windowOf, type Bar, type Standing } from '../src/core/gantt.ts';
import { dateOf, dayOf, MONTHS, partsOf, today } from '../src/core/days.ts';
import { branchOf, canNest, childrenOf, parentOf, rootsIn, treeOrder, type TreeRow } from '../src/core/tree.ts';
import { FoldAll } from './fold.tsx';
import { Slider } from './slider.tsx';
import { Icon } from './icons.tsx';
import { useDrag } from './drag.ts';

/** How tall a row is drawn. The stylesheet says the same in --row; a drop is
 *  worked out in arithmetic rather than by measuring each row, so the number
 *  has to be here too. */
const ROW = 30;

/** How wide a day is drawn, in pixels, a step at a time. Zooming moves along
 *  this; fitting may land anywhere between its ends. */
const STEPS = [0.9, 1.4, 2.2, 3.4, 5.2, 8, 12, 18, 27, 40];
const MIN = STEPS[0];
const MAX = STEPS[STEPS.length - 1];

/** What the calendar is divided into at a given width, in two rows: the finer
 *  one along the bottom, the coarser above it. Days at close range, then weeks,
 *  then months — the same ladder the usual tools climb. */
type Grain = 'day' | 'week' | 'month' | 'year';
const grainsAt = (px: number): { low: Grain; high: Grain } => (
  px >= 16 ? { low: 'day', high: 'week' }
    : px >= 4.5 ? { low: 'week', high: 'month' }
      : { low: 'month', high: 'year' });

/** One division of the calendar. */
interface Tick { at: number; span: number; label: string; weekend: boolean }

/** The divisions of one row of the calendar.
 *
 *  `above` says what the row over this one is divided into, where there is
 *  one. A division names itself in full on the top row, and leaves out
 *  whatever the row above has already said: a week under a row of months is
 *  "7", not "7 Sep", because the month is right there and saying it on every
 *  week is both a word nobody reads and the width that made the labels crowd. */
function ticksFor(from: number, to: number, grain: Grain, above?: Grain): Tick[] {
  const out: Tick[] = [];
  let at = from;
  while (at <= to) {
    const p = partsOf(at);
    if (grain === 'day') {
      out.push({ at, span: 1, label: String(p.d), weekend: p.wd === 0 || p.wd === 6 });
      at += 1;
    } else if (grain === 'week') {
      // A week begins on Monday, which is where a project's week begins.
      const until = Math.min(to + 1, at + (7 - ((p.wd + 6) % 7)));
      out.push({
        at,
        span: until - at,
        label: above === 'month' ? String(p.d) : `${p.d} ${MONTHS[p.m]}`,
        weekend: false,
      });
      at = until;
    } else if (grain === 'month') {
      const until = Math.min(to + 1, Date.UTC(p.y, p.m + 1, 1) / 86_400_000);
      out.push({ at, span: until - at, label: MONTHS[p.m], weekend: false });
      at = until;
    } else {
      const until = Math.min(to + 1, Date.UTC(p.y + 1, 0, 1) / 86_400_000);
      out.push({ at, span: until - at, label: String(p.y), weekend: false });
      at = until;
    }
  }
  return out;
}

/** A bar being pulled: which one, by what hold, where it was, and where the
 *  pointer started. Days come from the pointer's own travel, so nothing has to
 *  be measured against the page.
 *
 *  A bar is about when the work happens, and its three holds say the whole of
 *  that: where it starts, where it finishes, and when the lot of it is. How
 *  far along it is belongs to the activity rather than to the calendar, and is
 *  set in its own column beside the name. */
interface Pull {
  id: string; edge: 'move' | 'from' | 'to'; was: Bar; x0: number; px: number;
  /** The span it has to stay inside, where it is part of something that says
   *  one. Read once, when it is taken hold of: what it is part of does not
   *  change under a pull. */
  bounds: { from: number; to: number } | null;
}

/** Where a pull has got the bar to, in days. */
type Pulled = { from: number; to: number };

/** `day` is the day the pointer is over.
 *
 *  An end goes to that day, whereabouts in the cell the pointer happens to
 *  be: pointing at a column and saying "it finishes here" should put the end
 *  in that column, not half a day short of it until the pointer is past the
 *  middle. Zoomed in to a cell a day, half a day is twenty pixels of the bar
 *  refusing to follow.
 *
 *  Carrying the whole bar is a different gesture — it was taken hold of
 *  somewhere along its length and should keep that hold — so it travels by
 *  whole days from where it was, which is what the pointer's own travel
 *  rounds to. */
function pulled(p: Pull, clientX: number, day: number): Pulled {
  const { from, to } = p.was;
  // Carried whole, it slides back inside and keeps its length; pulled by an
  // end, that end stops against the edge and the other stays where it was.
  // Either way the bar never leaves the window, so there is nothing to refuse
  // when the pointer is let go.
  if (p.edge === 'move') {
    const by = Math.round((clientX - p.x0) / p.px);
    return heldWithin({ from: from + by, to: to + by }, p.bounds);
  }
  // An end pulled past the other stops against it: a bar always has a day in it.
  if (p.edge === 'from') {
    const lo = p.bounds ? Math.max(day, p.bounds.from) : day;
    return { from: Math.min(lo, to), to };
  }
  const hi = p.bounds ? Math.min(day, p.bounds.to) : day;
  return { from, to: Math.max(hi, from) };
}

/** Where a carried row would land: which line of the reading it sits on, how
 *  deep it would be, and the two things the file needs — what it becomes part
 *  of, and what it follows.
 *
 *  `into` is the difference between slotting a row under another and putting
 *  it beside one, which is the whole question a breakdown asks. */
interface Landing { line: number; depth: number; parent: string; after: string; into: boolean }

/** What a pointer means, given the rows on screen.
 *
 *  A row says three different things down its height, in equal thirds: the top
 *  one, go above this; the bottom one, go below it; and the middle, go inside
 *  it. Above and below are about the row they are measured against — the
 *  carried item becomes its previous or next sibling, at its depth — and
 *  inside puts it last among whatever the row already holds.
 *
 *  Where a row holds others and is open, below it is still below *it*, so the
 *  mark is drawn under the whole of what is in it rather than under its first
 *  line: a mark that points at one place and means another is worse than no
 *  mark at all.
 *
 *  Null where there is nothing to say: off the pane sideways, over the row in
 *  hand, or over anything inside it, since a thing cannot be put inside
 *  itself. */
function landingAt(
  at: { x: number; y: number },
  pane: { width: number; rowHeight: number },
  rows: TreeRow[],
  held: string,
  items: Item[],
  tree: TreeDef,
  gantt: GanttDef,
): Landing | null {
  if (rows.length === 0 || at.x < 0 || at.x > pane.width) return null;
  const line = Math.min(rows.length - 1, Math.max(0, Math.floor(at.y / pane.rowHeight)));
  const row = rows[line];
  const inHand = new Set(branchOf(held, items, tree).map((i) => i.id));
  if (inHand.has(row.item.id)) return null;

  const kin = (id: string) => (id ? childrenOf(id, items, tree) : rootsIn(items, tree))
    .filter((i) => !inHand.has(i.id));
  const off = at.y - line * pane.rowHeight;
  const third = pane.rowHeight / 3;

  if (off <= third) {
    const up = parentOf(row.item, tree) ?? '';
    const beside = kin(up);
    const where = beside.findIndex((i) => i.id === row.item.id);
    return { line, depth: row.depth, parent: up, after: beside[where - 1]?.id ?? '', into: false };
  }
  // Where the breakdown has no room for it — the row is on the last level, or
  // what is in hand is itself too tall to fit under it — the middle third
  // means below, not nothing: the row is still somewhere a thing can go, and a
  // band of dead pixels across every row would read as the drag having broken.
  // The same for a row that could hold it but does not run long enough to:
  // dropping it in would put work outside the package it is in, which the
  // write refuses — so the drag does not offer it rather than taking it and
  // failing. Beside it, on the other hand, is always somewhere it can go.
  if (off > third * 2
    || !canNest(held, row.item.id, items, tree)
    || !spanFits(held, row.item.id, items, tree, gantt)) {
    // Under the whole of what is in it, which is where it will come out.
    const branch = new Set(branchOf(row.item.id, items, tree).map((i) => i.id));
    let end = line;
    while (end + 1 < rows.length && branch.has(rows[end + 1].item.id)) end += 1;
    return {
      line: end + 1, depth: row.depth, after: row.item.id,
      parent: parentOf(row.item, tree) ?? '', into: false,
    };
  }
  const inside = kin(row.item.id);
  return { line, depth: row.depth + 1, parent: row.item.id, after: inside[inside.length - 1]?.id ?? '', into: true };
}

/** The work along a calendar: a bar per activity, in the order the breakdown
 *  reads, each stepped in under what it is part of.
 *
 *  An activity with others under it is drawn as the summary it is and is not
 *  dragged: its dates are its parts', and the way to move it is to move them. */
export function GanttView({ type, items, gantt, span, dates, zoom, setZoom, folded, setFolded, onOpen, onAdd, onMove, onProgress, onPlace }: {
  type: ArtifactDef;
  items: Item[];
  gantt: GanttDef;
  span: { from?: string; to?: string } | undefined;
  /** The workspace's notable dates, drawn down the chart while they are
   *  ticked. Vertical here and horizontal on a trend, because this chart
   *  reads time along the bottom and that one reads it up the side — the same
   *  fact, drawn against whichever axis is the calendar. */
  dates: { on: string; name: string; hidden?: boolean }[] | undefined;
  /** How wide a day is drawn, where that has been chosen. Unset, the whole of
   *  it is fitted to the room there is. */
  zoom?: number;
  setZoom: (px: number) => void;
  /** What the chart has folded away. Its own: the list folds separately. */
  folded: ReadonlySet<string>;
  setFolded: (ids: string[]) => void;
  onOpen: (id: string) => void;
  onAdd: () => void;
  onMove: (id: string, from: string, to: string) => void;
  onProgress: (id: string, percent: number) => void;
  /** Put an item under `parent` — empty for the top level — after `after`. */
  onPlace: (id: string, parent: string, after: string) => void;
}) {
  // The progress column reads its name and its ends from the attribute the
  // chart was pointed at, so nothing here knows it is called progress or that
  // it runs to a hundred.
  const progressName = gantt.progress.charAt(0).toUpperCase() + gantt.progress.slice(1);
  const scale = type.attributes[gantt.progress]?.scale;

  const scroll = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(0);
  const [live, setLive] = useState<({ id: string } & Pulled) | null>(null);

  const rows = useMemo(
    () => (type.tree
      ? treeOrder(items, type.tree, folded)
      : items.map((item) => ({ item, depth: 0, parent: false, number: '' }))),
    [items, type.tree, folded],
  );
  // Every item, folded or not: a summary still spans what is under it, and the
  // window still covers the lot. Folding is a way of reading, not a filter.
  const bars = useMemo(
    () => new Map(items.map((item) => [item.id, barOf(item, items, type.tree, gantt)])),
    [items, type.tree, gantt],
  );
  const view = windowOf(span, [...bars.values()].filter((b): b is Bar => b !== null));
  const days = view.to - view.from + 1;

  // How wide the timeline has to play with, so a chart that has not been
  // zoomed shows the whole of itself rather than a strip of it.
  useLayoutEffect(() => {
    const el = scroll.current;
    if (!el) return;
    const watch = new ResizeObserver(() => setRoom(el.clientWidth));
    watch.observe(el);
    setRoom(el.clientWidth);
    return () => watch.disconnect();
  }, []);

  const fitted = room > 0 ? Math.min(MAX, Math.max(MIN, (room - 2) / days)) : STEPS[5];
  const px = zoom ?? fitted;
  const grain = grainsAt(px);
  const low = ticksFor(view.from, view.to, grain.low, grain.high);
  const high = ticksFor(view.from, view.to, grain.high);
  const now = today();
  // Ticked only, and only those the window already reaches. A notable date
  // does not stretch this chart the way it stretches a trend: the Gantt's
  // window is the project's span, which is a thing somebody set on purpose,
  // and widening it to reach a date would quietly re-scale the whole plan.
  const marks = useMemo(() => (dates ?? [])
    .filter((d) => d.hidden !== true)
    .map((d) => ({ at: dayOf(d.on), name: d.name }))
    .filter((d): d is { at: number; name: string } => d.at !== null
      && d.at >= view.from && d.at <= view.to), [dates, view.from, view.to]);
  const width = days * px;

  /** The width as it stands, kept where a handler can read it without waiting
   *  for a render: a burst of clicks would otherwise each read the width from
   *  before the burst and all compute the same single step. */
  const at = useRef(px);
  at.current = px;

  /** One step along the ladder, from wherever the chart is now. */
  const step = (by: 1 | -1) => {
    const over = STEPS.findIndex((s) => s > at.current + 0.001);
    const next = by > 0
      ? STEPS[over < 0 ? STEPS.length - 1 : over]
      : STEPS[Math.max(0, (over < 0 ? STEPS.length : over) - 2)];
    at.current = next ?? at.current;
    setZoom(at.current);
  };

  /** The day a point on the page is over. Measured against the calendar
   *  itself rather than against where the pointer started, so it stays right
   *  when the chart scrolls under a drag that has reached the edge. */
  const inner = useRef<HTMLDivElement>(null);
  const dayAt = (clientX: number) => {
    const box = inner.current?.getBoundingClientRect();
    return box ? view.from + Math.floor((clientX - box.x) / px) : view.from;
  };

  const lastX = useRef(0);
  const drag = useDrag<Pull>({
    move: (e, held) => {
      lastX.current = e.clientX;
      setLive({ id: held.id, ...pulled(held, e.clientX, dayAt(e.clientX)) });
    },
    end: (held, moved) => {
      if (!moved) { setLive(null); return; }
      const at = pulled(held, lastX.current, dayAt(lastX.current));
      setLive({ id: held.id, ...at });
      onMove(held.id, dateOf(at.from), dateOf(at.to));
    },
  });

  const grab = (e: React.PointerEvent, item: Item, bar: Bar, edge: Pull['edge']) => {
    lastX.current = e.clientX;
    drag.start(e, { id: item.id, edge, was: bar, x0: e.clientX, px, bounds: boundsOf(item.id, items, type.tree, gantt) });
    setLive({ id: item.id, from: bar.from, to: bar.to });
  };

  /** Carrying a row to somewhere else in the breakdown. The names are a list
   *  of equal rows, so where the pointer is in that list is arithmetic, not a
   *  measurement of each row in turn. */
  const names = useRef<HTMLDivElement>(null);
  const [carry, setCarry] = useState<{ id: string; landing: Landing | null } | null>(null);
  const landed = useRef<Landing | null>(null);

  const readLanding = (e: { clientX: number; clientY: number }, id: string): Landing | null => {
    const el = names.current;
    if (!el || !type.tree || rows.length === 0) return null;
    const box = el.getBoundingClientRect();
    return landingAt(
      { x: e.clientX - box.left, y: e.clientY - box.top },
      { width: box.width, rowHeight: box.height / rows.length },
      rows, id, items, type.tree, gantt,
    );
  };

  const rowDrag = useDrag<{ id: string }>({
    move: (e, held) => {
      const landing = readLanding(e, held.id);
      landed.current = landing;
      setCarry({ id: held.id, landing });
    },
    end: (held, moved) => {
      const landing = landed.current;
      landed.current = null;
      setCarry(null);
      if (moved && landing) onPlace(held.id, landing.parent, landing.after);
    },
  });

  // Hand a bar back to its activity once the activity has caught up.
  useEffect(() => {
    if (!live || drag.current()) return;
    const bar = bars.get(live.id);
    if (!bar || (bar.from === live.from && bar.to === live.to)) setLive(null);
  }, [bars, live, drag]);

  const left = (day: number) => (day - view.from) * px;

  return (
    <div className="gantt">
      <div className="gantt-tool">
        <button className="gantt-act" onClick={onAdd}>
          <Icon name="plus" size={14} /> Add
        </button>
        <span className="gantt-tool-gap" />
        {type.tree && (
          <>
            <FoldAll items={items} tree={type.tree} folded={folded} setFolded={setFolded} look="gantt-act" />
            <span className="gantt-tool-gap" />
          </>
        )}
        <button className="gantt-act" onClick={() => step(-1)} disabled={px <= MIN + 0.001}>
          <Icon name="zoom-out" size={14} /> Zoom out
        </button>
        <button className="gantt-act" onClick={() => step(1)} disabled={px >= MAX - 0.001}>
          <Icon name="zoom-in" size={14} /> Zoom in
        </button>
        <button className="gantt-act" onClick={() => setZoom(0)}>
          <Icon name="fit" size={14} /> Zoom to fit
        </button>

        {/* What the colours mean. A bar says how it stands by its colour and
            nothing else, so the key belongs with the chart rather than in the
            help. */}
        <div className="gantt-key">
          {(Object.keys(STANDING) as Standing[]).map((s) => (
            <span key={s} className="gantt-key-item">
              <span className={`gantt-swatch ${s}`} /> {STANDING[s]}
            </span>
          ))}
        </div>
      </div>

      <div className="gantt-body">
        <div className="gantt-names">
          <div className="gantt-names-head">
            <span className="gantt-head-name">{type.name}</span>
            {scale && <span className="gantt-head-prog">{progressName}</span>}
          </div>
          <div className={`gantt-rows${carry && !carry.landing ? ' refusing' : ''}`} ref={names}>
          {/* Where the row in hand would land: a line between two rows, or the
              row it would go inside, lit up. */}
          {carry?.landing && !carry.landing.into && (
            <span className="gantt-landing"
              style={{ top: carry.landing.line * ROW, left: 8 + carry.landing.depth * 15 }} />
          )}
          {rows.map(({ item, depth, parent }) => {
            const bar = bars.get(item.id);
            const into = carry?.landing?.into && carry.landing.parent === item.id;
            return (
              <div key={item.id}
                className={`gantt-name${carry?.id === item.id ? ' carried' : ''}${into ? ' taking' : ''}`}>
                {type.tree && (
                  <span className="gantt-grab" title={`Drag to move ${item.id}, or to put it inside another`}
                    onPointerDown={(e) => { e.stopPropagation(); rowDrag.start(e, { id: item.id }); }}>
                    <Icon name="grip" size={14} />
                  </span>
                )}
                <span className="gantt-label" style={{ paddingLeft: 2 + depth * 15 }}>
                  {parent ? (
                    <button className={`fold${folded.has(item.id) ? '' : ' open'}`}
                      title={folded.has(item.id) ? 'Show what is in this' : 'Fold away what is in this'}
                      onClick={() => setFolded(folded.has(item.id)
                        ? [...folded].filter((f) => f !== item.id)
                        : [...folded, item.id])}>
                      <Icon name="right" size={13} />
                    </button>
                  ) : <span className="fold-gap" />}
                  {/* The id, not the breakdown number the list shows in its
                      place: the chart has no column saying which item a bar
                      is, and when the thing beside you is pointing at a bar
                      and asking about it, what you both need is the name it
                      will still have tomorrow. */}
                  <button className="gantt-title" onClick={() => onOpen(item.id)} title={`Open ${item.id}`}>
                    <span className="gantt-ref">{item.id}</span>
                    {item.title}
                  </button>
                </span>
                {/* A summary's progress is its parts' answer, so it is shown
                    and not asked for. Everything else is set right here. */}
                {scale && (
                  <Slider compact scale={scale} readOnly={parent}
                    value={parent ? (bar?.progress ?? 0) : Number(item.attributes[gantt.progress] ?? 0)}
                    title={parent ? `${bar?.progress ?? 0}% — taken from what is in it` : undefined}
                    onCommit={(percent) => onProgress(item.id, percent)} />
                )}
              </div>
            );
          })}
          </div>
        </div>

        <div className="gantt-time" ref={scroll}>
          <div className="gantt-inner" ref={inner} style={{ width }}>
            <div className="gantt-cal">
              <div className="gantt-cal-row high">
                {high.map((t) => (
                  <span key={t.at} className="gantt-tick" style={{ left: left(t.at), width: t.span * px }}>
                    {t.span * px >= 34 ? t.label : ''}
                  </span>
                ))}
              </div>
              <div className="gantt-cal-row low">
                {low.map((t) => (
                  <span key={t.at} className={`gantt-tick${t.weekend ? ' weekend' : ''}`}
                    style={{ left: left(t.at), width: t.span * px }}>
                    {t.span * px >= 16 ? t.label : ''}
                  </span>
                ))}
              </div>
            </div>

            {/* The ruling behind everything: a line per division, and the
                weekends shaded where the days are drawn one by one. */}
            <div className="gantt-rule">
              {low.map((t) => (
                <span key={t.at} className={`gantt-col${t.weekend ? ' weekend' : ''}`}
                  style={{ left: left(t.at), width: t.span * px }} />
              ))}
              {high.map((t) => <span key={t.at} className="gantt-edge" style={{ left: left(t.at) }} />)}
            </div>

            {rows.map(({ item }) => {
              const bar = bars.get(item.id) ?? null;
              const held = live?.id === item.id ? live : null;
              const at = bar && held ? { ...bar, ...held } : bar;
              const standing = at && standingOf(at, now);
              return (
                <div className="gantt-lane" key={item.id}>
                  {at && (
                    <div className={`gantt-bar ${standing}${at.rolled ? ' rolled' : ''}${held ? ' held' : ''}`}
                      style={{ left: left(at.from), width: Math.max(px, (at.to - at.from + 1) * px) }}
                      title={`${dateOf(at.from)} to ${dateOf(at.to)} · ${at.progress}% done · ${STANDING[standing!]}`}
                      onPointerDown={(e) => { if (!at.rolled && bar) grab(e, item, bar, 'move'); }}>
                      <span className="gantt-done" style={{ width: `${at.progress}%` }} />
                      {!at.rolled && bar && (
                        <>
                          <span className="gantt-end from"
                            onPointerDown={(e) => { e.stopPropagation(); grab(e, item, bar, 'from'); }} />
                          <span className="gantt-end to"
                            onPointerDown={(e) => { e.stopPropagation(); grab(e, item, bar, 'to'); }} />
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            {marks.map((m, i) => (
              <span key={`m${i}`} className="gantt-mark" style={{ left: left(m.at) + px / 2 }}
                data-name={m.name} title={`${m.name} · ${dateOf(m.at)}`} />
            ))}

            {now >= view.from && now <= view.to && (
              <span className="gantt-now" style={{ left: left(now) + px / 2 }} />
            )}
          </div>
        </div>
      </div>

      {rows.length === 0 && <div className="emptystate">Nothing to draw yet.</div>}
    </div>
  );
}
