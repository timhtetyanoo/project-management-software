import type { GanttDef, Item, TreeDef } from './types.ts';
import { branchOf, childrenOf, parentOf } from './tree.ts';
import { dateOf, dayOf, today } from './days.ts';

/** A chart of when the work happens: a bar per activity, laid out along a
 *  calendar. Everything here is dates and arithmetic; what it looks like is
 *  the view's business. */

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

/** The span a part has to stay inside: the whole's own dates, where the chart
 *  says parts run inside their whole and the whole says a span of its own.
 *
 *  Its *own* dates, not its bar. A bar is read off what is in it, so measuring
 *  a part against it would be measuring it against itself — every part would
 *  fit, always, and the rule would say nothing. What the parent wrote down is
 *  the only thing here that is a claim rather than a summary.
 *
 *  Null where there is nothing to be inside: no parent, a parent that says no
 *  span, or a chart that does not ask this of its parts. */
export function boundsOf(
  id: string,
  items: Item[],
  tree: TreeDef | undefined,
  gantt: GanttDef,
): { from: number; to: number } | null {
  if (!gantt.within || !tree) return null;
  const item = items.find((i) => i.id === id);
  const parentId = item && parentOf(item, tree);
  const parent = parentId ? items.find((i) => i.id === parentId) : undefined;
  return parent ? ownBar(parent, gantt) : null;
}

/** A span held to what it is allowed to be, moving it rather than trimming it
 *  where it will fit and trimming it where it will not.
 *
 *  Dragging a bar is one gesture about one thing — when the work happens —
 *  so a bar pushed past the end of its package slides back to sit against
 *  that end with its length intact, which is what the hand meant. Only a bar
 *  longer than the package it is in has to give up length, and then it gives
 *  up exactly the overhang. */
export function heldWithin(
  span: { from: number; to: number },
  bounds: { from: number; to: number } | null,
): { from: number; to: number } {
  if (!bounds) return span;
  const length = span.to - span.from;
  if (length >= bounds.to - bounds.from) return { from: bounds.from, to: bounds.to };
  if (span.from < bounds.from) return { from: bounds.from, to: bounds.from + length };
  if (span.to > bounds.to) return { from: bounds.to - length, to: bounds.to };
  return span;
}

/** Why an item cannot run from `from` to `to`, or null where it can.
 *
 *  Both directions of the one rule, because they are the one rule: a part may
 *  not step outside its whole, and a whole may not be drawn in so far that it
 *  no longer covers its parts. Said from whichever end the edit came from, so
 *  the answer is about the thing that was just changed.
 *
 *  A part that says no span of its own is not in breach of anything — it has
 *  not been scheduled yet, which is a gap rather than a conflict, and the
 *  checks report it as one. */
export function spanRefusal(
  id: string,
  span: { from: number; to: number } | null,
  items: Item[],
  tree: TreeDef | undefined,
  gantt: GanttDef,
): string | null {
  if (!gantt.within || !tree || !span) return null;
  const name = (of: string) => items.find((i) => i.id === of)?.title ?? of;

  const bounds = boundsOf(id, items, tree, gantt);
  if (bounds && (span.from < bounds.from || span.to > bounds.to)) {
    const item = items.find((i) => i.id === id);
    const parentId = item ? parentOf(item, tree) : undefined;
    return `"${name(id)}" runs outside "${name(parentId!)}", which it is part of: `
      + `it has to fall between ${dateOf(bounds.from)} and ${dateOf(bounds.to)}.`;
  }

  // The other way round: the whole being narrowed past something in it.
  for (const child of childrenOf(id, items, tree)) {
    const own = ownBar(child, gantt);
    if (!own) continue;
    if (own.from < span.from || own.to > span.to) {
      return `"${name(id)}" would no longer cover "${name(child.id)}", which is part of it `
        + `and runs from ${dateOf(own.from)} to ${dateOf(own.to)}.`;
    }
  }
  return null;
}

/** Whether a part's dates would sit inside a prospective whole's — the
 *  question a drag asks before it offers to drop something into something
 *  else, so a move that the write would refuse is never offered.
 *
 *  Everything travelling is measured, not just the one in hand: a branch moves
 *  whole, so a package whose own dates fit but whose work does not is a move
 *  that would land in breach.
 *
 *  True where there is nothing to measure: a whole that says no span of its
 *  own asks nothing of its parts, and a part that says none is not yet
 *  scheduled. */
export function spanFits(
  child: string,
  under: string,
  items: Item[],
  tree: TreeDef | undefined,
  gantt: GanttDef,
): boolean {
  if (!gantt.within || !tree || !under) return true;
  const parent = items.find((i) => i.id === under);
  const bounds = parent ? ownBar(parent, gantt) : null;
  if (!bounds) return true;
  return branchOf(child, items, tree).every((i) => {
    const own = ownBar(i, gantt);
    return !own || (own.from >= bounds.from && own.to <= bounds.to);
  });
}
