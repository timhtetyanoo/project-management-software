import { Document, isSeq } from 'yaml';
import { listOf, membersOf, membersValue, type Item, type Schema } from './types.ts';
import { relationsSection } from './relations.ts';
import { planSection } from './plan.ts';
import type { PlanRow } from './types.ts';
import { withScenarioName } from './gherkin.ts';

/** Write a module back out: its items, and nothing to say which artifact it
 *  holds — the file is named for that. Deterministic: `id` first, then
 *  attributes and trace links in the order the definitions declare them, so an
 *  edit produces a clean diff rather than a reshuffled file. */
export function serializeModule(opts: {
  artifact: string; preamble: string; items: Item[]; schema: Schema; relationsNote?: string;
  plan?: PlanRow[]; planNote?: string;
}): string {
  const { artifact, preamble, items, schema, relationsNote, plan, planNote } = opts;
  const parts: string[] = [];
  if (preamble) parts.push(`${preamble}\n`);
  for (const item of items) parts.push(serializeItem(item, schema));
  const relations = relationsSection(schema, artifact, items, relationsNote ?? '');
  if (relations) parts.push(relations);
  const planDef = schema.artifacts[artifact]?.plan;
  if (planDef) {
    const section = planSection(planDef, plan ?? [], planNote ?? '');
    if (section) parts.push(section);
  }
  return parts.join('\n');
}

function serializeItem(item: Item, schema: Schema): string {
  const artifactDef = schema.artifacts[item.artifact];
  // `id` leads, and never changes: not on reorder, not on retitle.
  const block: Record<string, unknown> = { id: item.id };
  if (item.tag) block.tag = item.tag;

  for (const [name, def] of Object.entries(artifactDef?.attributes ?? {})) {
    const value = item.attributes[name];
    if (value === undefined || value === null || value === '') continue;
    // A members list with nothing in it is no list at all.
    if (def.type === 'members' && Object.keys(membersValue(membersOf(value))).length === 0) continue;
    // A list with nothing in it is no list at all, the same as a members map:
    // an empty key reads as somebody having answered "none", and nobody did.
    if (def.type === 'list' && listOf(value).length === 0) continue;
    block[name] = def.type === 'members' ? membersValue(membersOf(value))
      : def.type === 'list' ? listOf(value)
        : value;
  }

  // What an item is part of is its own to say, so it is written on the item
  // rather than in a list beside it: see tree.ts.
  if (artifactDef?.tree) {
    const up = item.links.find((l) => l.where === 'yaml' && l.role === artifactDef.tree!.role);
    if (up) block[artifactDef.tree.role] = up.to;
  }

  // Only links authored in the yaml block are written there. Inline links live
  // in the description and round-trip as part of the prose.
  // Trace links only. Relations go in the module's Relations list: a relation
  // belongs to neither of its ends, so it is not a field on one. One still
  // found here from an older file moves to that list on the next save.
  const roles = Object.values(schema.traceLinks);
  for (const role of roles) {
    const mine = item.links.filter((l) => l.where === 'yaml' && l.role === role.key);
    if (mine.length === 0) continue;
    // A bare id while that is all there is to say, a map once it is not, so a
    // file only grows the extra shape where it carries something.
    const written = mine.map((l) => {
      const m = l.multiplicity;
      if (!m || (!m.source && !m.target)) return l.to;
      const out: Record<string, unknown> = { to: l.to, multiplicity: {} };
      const mult = out.multiplicity as Record<string, string>;
      if (m.source) mult.source = m.source;
      if (m.target) mult.target = m.target;
      return out;
    });
    block[role.key] = role.cardinality === 'one' ? written[0] : written;
  }

  // A member with no type reads as `mitre:`, not `mitre: null`.
  const doc = new Document(block);
  // An attribute holding several values reads on one line — `channel: [email,
  // meeting]` — rather than as three. It is a short list of short words, and
  // a line per word buries the rest of the block.
  for (const [name, def] of Object.entries(artifactDef?.attributes ?? {})) {
    if (!def.many) continue;
    const list = doc.get(name, true);
    if (isSeq(list)) list.flow = true;
  }
  const yaml = doc.toString({ lineWidth: 0, nullStr: '', flowCollectionPadding: false }).trimEnd();
  // A scenario always carries the item's current title as its name.
  const body = (artifactDef?.scenario ? withScenarioName(item.description, item.title) : item.description).trim();
  return `## ${item.title}\n\n\`\`\`yaml\n${yaml}\n\`\`\`\n${body ? `\n${body}\n` : ''}`;
}

