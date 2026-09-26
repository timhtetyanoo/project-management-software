import { Document, isMap, isSeq, parse as parseYaml } from 'yaml';
import type { ArtifactDef, Diagnostic, Item, Link, Schema } from './types.ts';

/** Where an artifact's relations live: at the end of its own module, under a
 *  top-level heading, as one line per relation:
 *
 *      # Relations
 *
 *      ```yaml
 *      relations:
 *        - { from: C-3, relation: is-related, to: C-4 }
 *      ```
 *
 *  In the module so an artifact is one file. At the end and under a `#`, not a
 *  `##`, so it reads as its own part of the file and can never be taken for an
 *  item — items are `##` sections. And as a list rather than a field on either
 *  end, because a relation belongs to neither: "gate is related to sill" is no
 *  more Gate's than Sill's. */
export const RELATIONS_TITLE = 'Relations';

/** Whether an artifact has any relations declared on it, and so a section. */
function relatesAnything(schema: Schema, artifact: string): boolean {
  return Object.values(schema.relations).some((r) => r.on === artifact);
}

/** Read the relations list — the Relations section's yaml block — and attach each relation to the item it runs
 *  from. In memory a relation is a link on its source item — the diagram, the
 *  checks and the relation page read it from there — so only where it is
 *  written is particular to relations. */
export function readRelationsSection(
  yaml: string | null, line: number, artifact: ArtifactDef, items: Item[],
): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  const module = artifact.module;
  if (yaml === null) {
    diagnostics.push({ severity: 'error', module, line, message: 'The Relations section has no yaml block.' });
    return diagnostics;
  }

  let raw: unknown;
  try {
    raw = parseYaml(yaml);
  } catch (err) {
    diagnostics.push({ severity: 'error', module, line, message: `The Relations block does not parse: ${(err as Error).message}` });
    return diagnostics;
  }
  // An empty block is an empty list. Anything else that is not a map with a
  // `relations` list is said out loud: read in silence, every relation in it
  // would be gone on the next save.
  const shape = 'The Relations block should hold a list under "relations".';
  if (raw == null) return diagnostics;
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    diagnostics.push({ severity: 'error', module, line, message: shape });
    return diagnostics;
  }
  const list = (raw as Record<string, unknown>).relations;
  if (list == null) {
    diagnostics.push({ severity: 'error', module, line, message: shape });
    return diagnostics;
  }
  if (!Array.isArray(list)) {
    diagnostics.push({ severity: 'error', module, line, message: shape });
    return diagnostics;
  }

  const byId = new Map(items.map((i) => [i.id, i]));
  list.forEach((entry, n) => {
    const e = (entry ?? {}) as Record<string, unknown>;
    const from = typeof e.from === 'string' ? e.from : '';
    const role = typeof e.relation === 'string' ? e.relation : '';
    const to = typeof e.to === 'string' ? e.to : '';
    const where = `relation ${n + 1}`;
    if (!from || !role || !to) {
      diagnostics.push({ severity: 'error', module, line, message: `Relations: ${where} needs "from", "relation" and "to".` });
      return;
    }
    const source = byId.get(from);
    if (!source) {
      diagnostics.push({ severity: 'error', module, line, message: `Relations: ${where} runs from "${from}", which is not a ${artifact.name.toLowerCase()}.` });
      return;
    }
    // Written twice is still one relation.
    if (source.links.some((l) => l.where === 'yaml' && l.role === role && l.to === to)) return;

    const link: Link = { role, to, where: 'yaml' };
    const m = e.multiplicity as Record<string, unknown> | undefined;
    if (m && typeof m === 'object') {
      const s = m.source == null ? undefined : String(m.source);
      const t = m.target == null ? undefined : String(m.target);
      if (s || t) link.multiplicity = { source: s, target: t };
    }
    source.links.push(link);
  });
  return diagnostics;
}

/** The relations section for a module, or nothing if it has none to hold.
 *
 *  Ordered by the items as they sit in the module, then by relation in the
 *  order the definitions declare them, then as added — so a new relation is a
 *  one-line diff in a predictable place, and saving without a change rewrites
 *  nothing. */
export function relationsSection(schema: Schema, artifact: string, items: Item[], note = ''): string {
  if (!relatesAnything(schema, artifact)) return '';
  const kinds = Object.values(schema.relations).filter((r) => r.on === artifact);

  const entries: Record<string, unknown>[] = [];
  for (const item of items) {
    for (const kind of kinds) {
      for (const link of item.links) {
        if (link.where !== 'yaml' || link.role !== kind.key) continue;
        const entry: Record<string, unknown> = { from: item.id, relation: kind.key, to: link.to };
        const m = link.multiplicity;
        if (m && (m.source || m.target)) {
          const mult: Record<string, string> = {};
          if (m.source) mult.source = m.source;
          if (m.target) mult.target = m.target;
          entry.multiplicity = mult;
        }
        entries.push(entry);
      }
    }
  }
  if (entries.length === 0) return note ? `# ${RELATIONS_TITLE}\n\n${note}\n` : '';

  const doc = new Document({ relations: entries });
  const seq = doc.get('relations', true);
  // One relation per line reads like the list it is, and diffs like one.
  if (isSeq(seq)) for (const node of seq.items) if (isMap(node)) node.flow = true;
  const list = `\`\`\`yaml\n${doc.toString({ lineWidth: 0 }).trimEnd()}\n\`\`\`\n`;
  return `# ${RELATIONS_TITLE}\n\n${note ? `${note}\n\n` : ''}${list}`;
}
