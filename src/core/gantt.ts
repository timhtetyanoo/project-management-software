import type { GanttDef, Item, TreeDef } from './types.ts';
import { childrenOf } from './tree.ts';

/** A chart of when the work happens: a bar per activity, laid out along a
 *  calendar. Everything here is dates and arithmetic; what it looks like is
 *  the view's business.
 *
 *  Dates are plain `YYYY-MM-DD` and are handled as such — parsed and built in
 *  UTC, never through the local calendar. A bar that moved by an hour because
 *  the clocks changed would be a bar that moved for no reason. */

const DAY = 86_400_000;

/** A date string as a day number, or null where it says nothing. */
export function dayOf(date: unknown): number | null {
  if (typeof date !== 'string') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date.trim());
  if (!m) return null;
  const at = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isFinite(at) ? Math.round(at / DAY) : null;
}

/** A day number back as a date string. */
export function dateOf(day: number): string {
  return new Date(day * DAY).toISOString().slice(0, 10);
}

/** Today, by the clock on the wall rather than in UTC: the line down the chart
 *  should sit on the date the reader thinks it is. */
export function today(): number {
  const now = new Date();
  return dayOf(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`)!;
}

/** When an activity runs and how far along it is.
 *
 *  An activity with others under it takes its span from them — the earliest
 *  thing in it to the latest — and its progress from them too, weighted by how
 *  long each one runs, so a fortnight finished counts for more than a day. It
 *  is a summary of its parts, and saying otherwise on the parent would only be
 *  a second answer to a question its children have already answered. */
export interface Bar {
  from: number;
  to: number;
  progress: number;
  /** Whether it was worked out from what is under it rather than written. */
  rolled: boolean;
}

export function barOf(item: Item, items: Item[], tree: TreeDef | undefined, gantt: GanttDef): Bar | null {
  const own = ownBar(item, gantt);
  const under = tree ? childrenOf(item.id, items, tree) : [];
  if (under.length === 0) return own;

  const bars = under
    .map((child) => barOf(child, items, tree, gantt))
    .filter((b): b is Bar => b !== null);
  if (bars.length === 0) return own;

  // The whole of what is in it. Its own dates count too where it has any:
  // something half broken down is still partly work of its own, and dropping
  // what was written on it would take that work off the chart altogether.
  const ends = own ? [...bars, own] : bars;
  const length = (b: Bar) => Math.max(1, b.to - b.from + 1);
  // How far along it is, though, is its parts' answer, weighted by how long
  // each one runs — a fortnight finished counts for more than a day.
  const span = bars.reduce((n, b) => n + length(b), 0);
  const done = bars.reduce((n, b) => n + b.progress * length(b), 0);
  return {
    from: Math.min(...ends.map((b) => b.from)),
    to: Math.max(...ends.map((b) => b.to)),
    progress: span > 0 ? Math.round(done / span) : 0,
    rolled: true,
  };
}

/** What an item says about itself, before anything under it is read. */
function ownBar(item: Item, gantt: GanttDef): Bar | null {
  const from = dayOf(item.attributes[gantt.from]);
  const to = dayOf(item.attributes[gantt.to]);
  if (from === null || to === null) return null;
  const progress = Number(item.attributes[gantt.progress] ?? 0);
  return {
    from: Math.min(from, to),
    to: Math.max(from, to),
    progress: Number.isFinite(progress) ? Math.min(100, Math.max(0, progress)) : 0,
    rolled: false,
  };
}

/** The window the chart draws, as a pair of day numbers.
 *
 *  What the workspace says, where it says anything. Otherwise what the work
 *  itself covers, with a week's room either side so the first and last bars
 *  are not against the edge — and, failing even that, the month around today,
 *  so an empty chart is still a calendar. */
export function windowOf(span: { from?: string; to?: string } | undefined, bars: Bar[]): { from: number; to: number } {
  const said = { from: dayOf(span?.from), to: dayOf(span?.to) };
  if (said.from !== null && said.to !== null && said.to > said.from) return { from: said.from, to: said.to };

  if (bars.length > 0) {
    const from = said.from ?? Math.min(...bars.map((b) => b.from)) - 7;
    const to = said.to ?? Math.max(...bars.map((b) => b.to)) + 7;
    if (to > from) return { from, to };
  }
  const now = today();
  return { from: said.from ?? now - 14, to: said.to ?? now + 45 };
}

/** How an activity stands against the calendar, as of a given day.
 *
 *  Worked out, never written down. A status someone sets by hand is a second
 *  answer to a question the dates and the progress have already answered, and
 *  the two part company the moment either of them changes.
 *
 *  Behind means behind by more than a day of its own work: three weeks long
 *  and 30% through the first of them is where it should be, five weeks long
 *  and 5% in is not. Counting the slip in the activity's own days rather than
 *  in percentage points keeps one rule fair to a fortnight and to half a year.
 *  Past its finish and not done is late however nearly done it is, and
 *  anything not yet begun is simply not begun — it cannot be late for work
 *  that has not come round yet. */
export type Standing = 'done' | 'on-track' | 'delayed' | 'not-started';

export const STANDING: Record<Standing, string> = {
  done: 'Done',
  'on-track': 'In progress, on track',
  delayed: 'Delayed',
  'not-started': 'Not started',
};

export function standingOf(bar: Bar, now: number): Standing {
  if (bar.progress >= 100) return 'done';
  if (now > bar.to) return 'delayed';
  if (now < bar.from) return bar.progress > 0 ? 'on-track' : 'not-started';
  const length = Math.max(1, bar.to - bar.from + 1);
  // Today is a day of it spent, so a bar that starts today has one day gone.
  const spent = now - bar.from + 1;
  const done = (bar.progress / 100) * length;
  return done + 1 < spent ? 'delayed' : 'on-track';
}
