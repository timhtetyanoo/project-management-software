/** A log: what happened, when — one dated line each, in the order written.
 *  Kept as a plain markdown list in the section that holds it:
 *
 *      - 2026-09-03: Asked the vendors for a compliance matrix.
 *      - 2026-09-14: Received the vendors' answers.
 *
 *  A line without a date is kept, undated; a line that continues the one
 *  before it joins it. */

export interface LogEntry { date: string; text: string }

const ITEM = /^\s*[-*+]\s+(.*)$/;
const DATED = /^(\d{4}-\d{2}-\d{2})\s*[:—–-]?\s*(.*)$/;

/** What was written above the entries, if anything: prose there is prose, not
 *  an entry with no date. */
export function readLogIntro(text: string): string {
  const lines = text.split('\n');
  const at = lines.findIndex((line) => ITEM.test(line));
  return (at < 0 ? text : lines.slice(0, at).join('\n')).trim();
}

export function readLog(text: string): LogEntry[] {
  const out: LogEntry[] = [];
  const lines = text.split('\n');
  const from = lines.findIndex((line) => ITEM.test(line));
  for (const line of (from < 0 ? [] : lines.slice(from))) {
    if (!line.trim()) continue;
    const item = ITEM.exec(line);
    if (item) {
      const dated = DATED.exec(item[1].trim());
      out.push(dated ? { date: dated[1], text: dated[2].trim() } : { date: '', text: item[1].trim() });
    } else if (out.length > 0) {
      out[out.length - 1].text = `${out[out.length - 1].text} ${line.trim()}`.trim();
    } else {
      out.push({ date: '', text: line.trim() });
    }
  }
  return out;
}

/** The entries as a list, under whatever was written above them. */
export function writeLog(entries: LogEntry[], intro = ''): string {
  const list = entries
    .filter((e) => e.text.trim())
    .map((e) => `- ${e.date ? `${e.date}: ` : ''}${e.text.trim().replace(/\s*\n\s*/g, ' ')}`)
    .join('\n');
  return [intro.trim(), list].filter(Boolean).join('\n\n');
}
