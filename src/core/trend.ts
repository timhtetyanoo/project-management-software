import type { ArtifactDef, Item, TrendDef } from './types.ts';
import { dayOf } from './days.ts';
import { readLog } from './log.ts';
import { splitSections } from './sections.ts';

/** A milestone trend analysis: not when things are due, but how what was
 *  expected has changed with each telling.
 *
 *  Each item keeps a series — on this day, that was the day expected — and the
 *  chart puts the day it was said along the bottom and the day it was expected
 *  up the side. Both axes are the same calendar at the same scale, so the
 *  diagonal is where the two agree: the day a thing is expected *today*. A
 *  series that runs flat is a promise being kept; one that climbs is slipping,
 *  a week of delay for every week that passes if it climbs at the diagonal's
 *  own angle; one that falls is being pulled in. A line meets the diagonal on
 *  the day the thing is delivered, and cannot cross it — nothing is expected
 *  in the past.
 *
 *  The first entry is the baseline. It is not kept anywhere else: what was
 *  first promised is simply the first thing that was said, and a second field
 *  holding it would only drift from the series it was taken from. */

/** One telling: the day it was said, and the day then expected. */
export interface Forecast { on: number; expected: number }

/** One item's series, in the order it was told. */
export interface Track {
  item: Item;
  forecasts: Forecast[];
  /** The day it landed, where it has. On the diagonal, by definition. */
  delivered: number | null;
}

/** What an item says about itself. Null where it says nothing at all — no
 *  forecasts and not delivered — since an empty series draws no line. */
export function trackOf(item: Item, artifactDef: ArtifactDef, trend: TrendDef): Track | null {
  const at = (artifactDef.sections ?? []).findIndex((s) => s.title === trend.section);
  const text = at < 0 ? '' : splitSections(item.description, artifactDef)[at] ?? '';
  const forecasts = readLog(text)
    .map((e) => ({ on: dayOf(e.date), expected: dayOf(e.text.trim()) }))
    .filter((f): f is Forecast => f.on !== null && f.expected !== null)
    .sort((a, b) => a.on - b.on);
  const delivered = dayOf(item.attributes[trend.delivered]);
  if (forecasts.length === 0 && delivered === null) return null;
  return { item, forecasts, delivered };
}

export function tracksOf(items: Item[], artifactDef: ArtifactDef, trend: TrendDef): Track[] {
  return items.map((i) => trackOf(i, artifactDef, trend)).filter((t): t is Track => t !== null);
}

/** Every day either axis has to reach. Both axes carry the same range, which
 *  is what makes the diagonal a diagonal. */
export function trendWindow(
  tracks: Track[],
  span: { from?: string; to?: string } | undefined,
  now: number,
  marks: number[] = [],
): { from: number; to: number } {
  const days: number[] = [];
  for (const t of tracks) {
    for (const f of t.forecasts) days.push(f.on, f.expected);
    if (t.delivered !== null) days.push(t.delivered);
  }
  const said = { from: dayOf(span?.from), to: dayOf(span?.to) };
  if (said.from !== null) days.push(said.from);
  if (said.to !== null) days.push(said.to);
  // A date the project is read against belongs on the chart even where no
  // line reaches it: that a deliverable is nowhere near the stoppage is the
  // sort of thing the chart is being asked.
  days.push(...marks);
  // Today belongs on it either way: a chart of how things are going is read
  // from where the reader is standing.
  days.push(now);
  if (days.length === 0) return { from: now - 30, to: now + 60 };
  const from = Math.min(...days);
  const to = Math.max(...days);
  const room = Math.max(7, Math.round((to - from) * 0.04));
  return { from: from - room, to: to + room };
}

/** How late it has become: the last expectation against the first, in days.
 *  Nought where nothing has moved, and negative where it has been pulled in. */
export function slipOf(track: Track): number | null {
  const first = track.forecasts[0];
  const last = track.delivered ?? track.forecasts[track.forecasts.length - 1]?.expected;
  if (!first || last === undefined) return null;
  return last - first.expected;
}
