import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import type { ArtifactDef, GanttDef, Item } from '../src/core/types.ts';
import { barOf, dateOf, today, windowOf, type Bar } from '../src/core/gantt.ts';
import { treeOrder } from '../src/core/tree.ts';
import { useDrag } from './drag.ts';

/** How wide a day is drawn at each zoom, and how the calendar above the bars
 *  is divided at it. A month of work and a year of it are not read the same
 *  way: one wants the days, the other wants to fit. */
export const ZOOMS = {
  day: { px: 30, tick: 'day' as const, name: 'Days' },
  week: { px: 9, tick: 'week' as const, name: 'Weeks' },
  month: { px: 2.6, tick: 'month' as const, name: 'Months' },
};
export type Zoom = keyof typeof ZOOMS;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const dayParts = (day: number) => {
  const d = new Date(day * 86_400_000);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate(), wd: d.getUTCDay() };
};

/** One division of the calendar above the bars. */
interface Tick { at: number; span: number; label: string; strong: boolean }

function ticksFor(from: number, to: number, tick: 'day' | 'week' | 'month'): Tick[] {
  const out: Tick[] = [];
  let at = from;
  while (at <= to) {
    const p = dayParts(at);
    if (tick === 'day') {
      out.push({ at, span: 1, label: String(p.d), strong: p.wd === 1 });
      at += 1;
    } else if (tick === 'week') {
      // A week begins on Monday, which is where a project's week begins.
      const until = Math.min(to + 1, at + (7 - ((p.wd + 6) % 7)));
      out.push({ at, span: until - at, label: `${p.d} ${MONTHS[p.m]}`, strong: p.d <= 7 });
      at = until;
    } else {
      const until = Math.min(to + 1, Date.UTC(p.y, p.m + 1, 1) / 86_400_000);
      out.push({ at, span: until - at, label: `${MONTHS[p.m]}${p.m === 0 ? ` ${p.y}` : ''}`, strong: p.m === 0 });
      at = until;
    }
  }
  return out;
}

/** A bar being pulled: which one, by which end, where it was, and where the
 *  pointer started. Days are counted from the pointer's own travel, so nothing
 *  has to be measured against the page. */
interface Pull { id: string; edge: 'move' | 'from' | 'to'; was: Bar; x0: number; px: number }

/** Where a pull has got to, in days. */
function pulled(p: Pull, clientX: number): { from: number; to: number } {
  const by = Math.round((clientX - p.x0) / p.px);
  if (p.edge === 'move') return { from: p.was.from + by, to: p.was.to + by };
  // An end pulled past the other stops a day short of it: a bar always has at
  // least one day in it.
  if (p.edge === 'from') return { from: Math.min(p.was.from + by, p.was.to), to: p.was.to };
  return { from: p.was.from, to: Math.max(p.was.to + by, p.was.from) };
}

/** The work along a calendar: a bar per activity, in the order the breakdown
 *  reads, each stepped in under what it is part of.
 *
 *  An activity with others under it is drawn as the summary it is — the span
 *  of its parts — and is not dragged: its dates are theirs, and the way to
 *  move it is to move them. */
export function GanttView({ type, items, gantt, span, zoom, setZoom, onOpen, onMove }: {
  type: ArtifactDef;
  items: Item[];
  gantt: GanttDef;
  span: { from?: string; to?: string } | undefined;
  zoom: Zoom;
  setZoom: (zoom: Zoom) => void;
  onOpen: (id: string) => void;
  onMove: (id: string, from: string, to: string) => void;
}) {
  /** Where a bar is while it is being pulled, and where it was put until the
   *  file says the same — so it does not flick home for the frames a write
   *  takes. */
  const [live, setLive] = useState<{ id: string; from: number; to: number } | null>(null);

  const rows = useMemo(
    () => (type.tree ? treeOrder(items, type.tree) : items.map((item) => ({ item, depth: 0 }))),
    [items, type.tree],
  );
  const bars = useMemo(
    () => new Map(rows.map(({ item }) => [item.id, barOf(item, items, type.tree, gantt)])),
    [rows, items, type.tree, gantt],
  );

  const view = windowOf(span, [...bars.values()].filter((b): b is Bar => b !== null));
  const px = ZOOMS[zoom].px;
  const ticks = ticksFor(view.from, view.to, ZOOMS[zoom].tick);
  const now = today();
  const days = view.to - view.from + 1;

  /** The last place the pointer was, so the end of a pull knows where it
   *  finished without the moving having to write anything down. */
  const lastX = useRef(0);

  const drag = useDrag<Pull>({
    move: (e, held) => {
      lastX.current = e.clientX;
      setLive({ id: held.id, ...pulled(held, e.clientX) });
    },
    end: (held, moved) => {
      if (!moved) { setLive(null); return; }
      const at = pulled(held, lastX.current);
      // Held where it was dropped until the file says the same.
      setLive({ id: held.id, ...at });
      onMove(held.id, dateOf(at.from), dateOf(at.to));
    },
  });

  const grab = (e: React.PointerEvent, item: Item, bar: Bar, edge: Pull['edge']) => {
    lastX.current = e.clientX;
    drag.start(e, { id: item.id, edge, was: bar, x0: e.clientX, px });
    setLive({ id: item.id, from: bar.from, to: bar.to });
  };

  // Hand a bar back to its activity once the activity has caught up.
  useEffect(() => {
    if (!live || drag.current()) return;
    const bar = bars.get(live.id);
    if (!bar || (bar.from === live.from && bar.to === live.to)) setLive(null);
  }, [bars, live, drag]);

  return (
    <div className="gantt">
      <div className="gantt-scroll">
        <div className="gantt-sheet" style={{ ['--time' as string]: `${days * px}px` }}>
          <div className="gantt-corner" />
          <div className="gantt-cal">
            {ticks.map((t) => (
              <span key={t.at} className={`gantt-tick${t.strong ? ' strong' : ''}`}
                style={{ left: (t.at - view.from) * px, width: t.span * px }}>
                {t.span * px >= 24 ? t.label : ''}
              </span>
            ))}
            {now >= view.from && now <= view.to && (
              <span className="gantt-now-head" style={{ left: (now - view.from + 0.5) * px }} />
            )}
          </div>

          {rows.map(({ item, depth }) => {
            const bar = bars.get(item.id) ?? null;
            const held = live?.id === item.id ? live : null;
            const at = bar && held ? { ...bar, from: held.from, to: held.to } : bar;
            return (
              <Fragment key={item.id}>
                <button className="gantt-name" style={{ paddingLeft: 14 + depth * 15 }}
                  onClick={() => onOpen(item.id)} title={`Open ${item.id}`}>
                  {item.title}
                </button>
                <div className="gantt-lane">
                  {at ? (
                    <div className={`gantt-bar${at.rolled ? ' rolled' : ''}${held ? ' held' : ''}`}
                      style={{ left: (at.from - view.from) * px, width: Math.max(px, (at.to - at.from + 1) * px) }}
                      title={`${dateOf(at.from)} to ${dateOf(at.to)} · ${at.progress}% done`}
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
                  ) : (
                    <span className="gantt-undated">no dates</span>
                  )}
                </div>
              </Fragment>
            );
          })}

          {now >= view.from && now <= view.to && (
            <span className="gantt-now" style={{ left: `calc(var(--names) + ${(now - view.from + 0.5) * px}px)` }} />
          )}
        </div>
      </div>

      <div className="gantt-foot">
        <div className="switch">
          {(Object.keys(ZOOMS) as Zoom[]).map((z) => (
            <button key={z} aria-current={z === zoom} onClick={() => setZoom(z)}>{ZOOMS[z].name}</button>
          ))}
        </div>
      </div>
      {rows.length === 0 && <div className="emptystate">Nothing to draw yet.</div>}
    </div>
  );
}
