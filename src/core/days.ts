/** Plain days, counted from the epoch.
 *
 *  Dates in a workspace are plain `YYYY-MM-DD` and are handled as such —
 *  parsed and built in UTC, never through the local calendar. A bar that moved
 *  by an hour because the clocks changed would be a bar that moved for no
 *  reason. Today is the exception, and is read off the wall clock: the line
 *  down a chart should sit on the date the reader thinks it is. */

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

/** The parts of a day, for labelling a calendar. */
export function partsOf(day: number): { y: number; m: number; d: number; wd: number } {
  const at = new Date(day * DAY);
  return { y: at.getUTCFullYear(), m: at.getUTCMonth(), d: at.getUTCDate(), wd: at.getUTCDay() };
}

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function today(): number {
  const now = new Date();
  return dayOf(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`)!;
}
