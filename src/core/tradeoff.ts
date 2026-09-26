/** A trade-off analysis: the options for a decision scored against weighted
 *  criteria. Written as a plain markdown table in the section that holds it,
 *  after its prose — criteria as rows, options as columns:
 *
 *      | Criterion | Weight | Single | Duplex | Two-out-of-three |
 *      |---|--:|--:|--:|--:|
 *      | Safety    | 0.5    | 1      | 3      | 5                |
 *
 *  It is known by its first two header cells. Weights are decimals that add up
 *  to 1; each score is 1 to 5, or blank while not yet scored. The totals are
 *  worked out, never written. */

export interface Criterion {
  name: string;
  weight: number;
  /** One per option, in column order; null while not scored. */
  scores: (number | null)[];
}

export interface Tradeoff {
  options: string[];
  criteria: Criterion[];
}

export const SCORES = [1, 2, 3, 4, 5] as const;

const ROW = /^\s*\|(.*)\|\s*$/;
const RULE = /^\s*\|?(\s*:?-{1,}:?\s*\|)+\s*(:?-{1,}:?\s*)?\|?\s*$/;

function cells(line: string): string[] {
  const m = ROW.exec(line);
  if (!m) return [];
  return m[1].split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));
}

function isHeader(row: string[]): boolean {
  return row.length >= 2 && /^criteri(on|a)$/i.test(row[0]) && /^weight$/i.test(row[1]);
}

/** The analysis in a section's text, if it has one, the prose around it, and
 *  whether the table came before that prose — so writing it back puts it where
 *  it was found rather than moving it. */
export function readTradeoff(text: string): { tradeoff: Tradeoff | null; prose: string; first?: boolean } {
  const lines = text.split('\n');
  for (let i = 0; i + 1 < lines.length; i++) {
    const head = cells(lines[i]);
    if (!isHeader(head) || !RULE.test(lines[i + 1])) continue;
    const options = head.slice(2);
    const criteria: Criterion[] = [];
    let end = i + 2;
    for (; end < lines.length && ROW.test(lines[end]); end++) {
      const row = cells(lines[end]);
      const weight = Number(row[1]);
      criteria.push({
        name: row[0] ?? '',
        weight: row[1] && Number.isFinite(weight) ? weight : 0,
        scores: options.map((_, k) => {
          const v = Number(row[k + 2]);
          return row[k + 2] && Number.isFinite(v) ? v : null;
        }),
      });
    }
    const prose = [...lines.slice(0, i), ...lines.slice(end)].join('\n').replace(/\n{3,}/g, '\n\n').trim();
    const first = lines.slice(0, i).join('').trim() === '';
    return { tradeoff: { options, criteria }, prose, first };
  }
  return { tradeoff: null, prose: text.trim() };
}

const cell = (s: string) => s.replace(/\|/g, '\\|').replace(/\n/g, ' ').trim();

/** The analysis as a markdown table. */
export function tableOf(t: Tradeoff): string {
  const head = ['Criterion', 'Weight', ...t.options.map(cell)];
  const rule = ['---', '--:', ...t.options.map(() => '--:')];
  const rows = t.criteria.map((c) => [
    cell(c.name), String(round(c.weight)), ...c.scores.map((s) => (s == null ? '' : String(s))),
  ]);
  return [head, rule, ...rows].map((r) => `| ${r.join(' | ')} |`).join('\n');
}

/** A section's text: its prose and the analysis, in the order they were in. */
export function writeTradeoff(prose: string, t: Tradeoff | null, first = false): string {
  const table = t ? tableOf(t) : '';
  const parts = first ? [table, prose.trim()] : [prose.trim(), table];
  return parts.filter(Boolean).join('\n\n');
}

export function weightTotal(t: Tradeoff): number {
  return round(t.criteria.reduce((sum, c) => sum + c.weight, 0));
}

/** Each option's weighted score, on the same 1–5 scale as the scores. An
 *  unscored cell counts as nothing. */
export function totals(t: Tradeoff): number[] {
  return t.options.map((_, k) => round(t.criteria.reduce((sum, c) => sum + c.weight * (c.scores[k] ?? 0), 0)));
}

/** What is wrong with it, in words. */
export function tradeoffProblems(t: Tradeoff): string[] {
  const out: string[] = [];
  if (t.criteria.length > 0 && Math.abs(weightTotal(t) - 1) > 0.001) {
    out.push(`The trade-off weights add up to ${weightTotal(t)}, not 1.`);
  }
  for (const c of t.criteria) {
    if (c.weight < 0 || c.weight > 1) out.push(`"${c.name}" has weight ${c.weight}; a weight is between 0 and 1.`);
    for (const [k, s] of c.scores.entries()) {
      if (s != null && !(SCORES as readonly number[]).includes(s)) {
        out.push(`"${t.options[k]}" scores ${s} on "${c.name}"; a score is 1 to 5.`);
      }
    }
  }
  return out;
}

export function round(n: number): number {
  return Math.round(n * 1000) / 1000;
}
