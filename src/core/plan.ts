import { Document, isMap, isSeq, parse as parseYaml } from 'yaml';
import type { ArtifactDef, Diagnostic, Item, PlanDef, PlanRow } from './types.ts';

/** A plan: rows of who, what, how and how often, kept at the end of the
 *  artifact's own module under a heading of its own:
 *
 *      # Communication plan
 *
 *      ```yaml
 *      plan:
 *        - { with: P-1, about: Progress against the baseline, how: meeting, when: monthly }
 *      ```
 *
 *  In the module, so an artifact is still one file. A row belongs to no single
 *  item — "a monthly progress meeting with the authority" is as much about the
 *  meeting as about the authority — so, like a relation, it is a list beside
 *  the items rather than a field on one. Which columns there are is the
 *  schema's: see `PlanDef`. */

/** The rows as read, in file order. Columns the schema does not declare are
 *  dropped, so the file cannot grow fields the page has no way to show. */
export function readPlanSection(
  yaml: string | null, line: number, artifact: ArtifactDef, plan: PlanDef,
): { rows: PlanRow[]; diagnostics: Diagnostic[] } {
  const diagnostics: Diagnostic[] = [];
  const module = artifact.module;
  const title = plan.title;
  if (yaml === null) {
    diagnostics.push({ severity: 'error', module, line, message: `The ${title} section has no yaml block.` });
    return { rows: [], diagnostics };
  }

  let raw: unknown;
  try {
    raw = parseYaml(yaml);
  } catch (err) {
    diagnostics.push({ severity: 'error', module, line, message: `The ${title} block does not parse: ${(err as Error).message}` });
    return { rows: [], diagnostics };
  }
  // An empty block is an empty plan. Anything else that is not a map with a
  // `plan` list is said out loud: read in silence, every row would be gone on
  // the next save.
  const shape = `The ${title} block should hold a list under "plan".`;
  if (raw == null) return { rows: [], diagnostics };
  const list = typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>).plan : undefined;
  if (!Array.isArray(list)) {
    diagnostics.push({ severity: 'error', module, line, message: shape });
    return { rows: [], diagnostics };
  }

  const rows: PlanRow[] = [];
  for (const entry of list) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const held = entry as Record<string, unknown>;
    const row: PlanRow = {};
    for (const column of plan.columns) {
      const value = held[column.key];
      if (value !== undefined && value !== null && value !== '') row[column.key] = String(value).trim();
    }
    rows.push(row);
  }
  return { rows, diagnostics };
}

/** What is wrong with the plan, against the items it names and the values its
 *  columns allow. A row naming nothing is worth saying out loud: it is a
 *  conversation planned with somebody who is no longer in the workspace. */
export function checkPlan(artifact: ArtifactDef, plan: PlanDef, rows: PlanRow[], items: Item[]): Diagnostic[] {
  const out: Diagnostic[] = [];
  const mine = new Set(items.filter((i) => i.artifact === artifact.key).map((i) => i.id));
  rows.forEach((row, n) => {
    const where = `${plan.title}: row ${n + 1}`;
    for (const column of plan.columns) {
      const value = row[column.key];
      if (!value) continue;
      if (column.type === 'item' && !mine.has(value)) {
        out.push({ severity: 'error', module: artifact.module, message: `${where} names "${value}", which is not a ${artifact.name.toLowerCase()}.` });
      }
      if (column.type === 'enum') {
        const allowed = planValues(artifact, column);
        if (allowed.length > 0 && !allowed.includes(value)) {
          out.push({ severity: 'error', module: artifact.module, message: `${where} has ${column.name.toLowerCase()} "${value}"; it must be one of ${allowed.join(', ')}.` });
        }
      }
    }
  });
  return out;
}

/** What an enum column may hold: its own list, or the values of the attribute
 *  it follows — so a plan's How cannot drift from a party's own channels. */
export function planValues(artifact: ArtifactDef, column: PlanDef['columns'][number]): string[] {
  if (column.values) return column.values;
  return (column.follows ? artifact.attributes[column.follows]?.values : undefined) ?? [];
}

/** The plan section for a module, or nothing when there is no plan to hold and
 *  no prose to keep. Rows are written in their own order: a plan is a running
 *  list, and reordering it under its author would be rude. */
export function planSection(plan: PlanDef, rows: PlanRow[], note = ''): string {
  const entries = rows
    .map((row) => Object.fromEntries(plan.columns.map((c) => [c.key, row[c.key] ?? '']).filter(([, v]) => v)))
    .filter((row) => Object.keys(row).length > 0);
  if (entries.length === 0) return note ? `# ${plan.title}\n\n${note}\n` : '';

  const doc = new Document({ plan: entries });
  const seq = doc.get('plan', true);
  // One row per line reads like the table it is, and diffs like one.
  if (isSeq(seq)) for (const node of seq.items) if (isMap(node)) node.flow = true;
  const list = `\`\`\`yaml\n${doc.toString({ lineWidth: 0 }).trimEnd()}\n\`\`\`\n`;
  return `# ${plan.title}\n\n${note ? `${note}\n\n` : ''}${list}`;
}
