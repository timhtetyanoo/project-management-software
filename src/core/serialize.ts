import { stringify } from 'yaml';
import type { Item, Schema } from './types.ts';

/** Write a module back out. Deterministic: `id` first, then attributes and
 *  trace links in the order the schema declares them, so an edit produces a
 *  clean diff rather than a reshuffled file. */
export function serializeModule(opts: {
  artifact: string;
  name?: string;
  preamble: string;
  items: Item[];
  schema: Schema;
}): string {
  const { artifact, name, preamble, items, schema } = opts;
  const front = [`artifact: ${artifact}`];
  if (name) front.push(`module: ${name}`);

  const parts = [`---\n${front.join('\n')}\n---\n`];
  if (preamble) parts.push(`\n${preamble}\n`);
  for (const item of items) parts.push(`\n${serializeItem(item, schema)}`);
  return parts.join('');
}

function serializeItem(item: Item, schema: Schema): string {
  const artifactDef = schema.artifacts[item.artifact];
  // `id` and `ref` lead, and both are stable: reordering rewrites neither.
  const block: Record<string, unknown> = { id: item.id, ref: item.ref };

  for (const name of Object.keys(artifactDef?.attributes ?? {})) {
    const value = item.attributes[name];
    if (value !== undefined && value !== null && value !== '') block[name] = value;
  }

  // Only links authored in the yaml block are written there. Inline links live
  // in the description and round-trip as part of the prose.
  // Trace links only. Relations are written to the artifact's relations file:
  // a relation belongs to neither of its ends, so it is not a field on one.
  // One still found here from an older file is carried into that file on the
  // next save, and so leaves the block as it does.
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

  const yaml = stringify(block, { lineWidth: 0 }).trimEnd();
  const body = item.description.trim();
  return `## ${item.title}\n\n\`\`\`yaml\n${yaml}\n\`\`\`\n${body ? `\n${body}\n` : ''}`;
}

/** A slug usable as an id, derived from a title. */
export function slugify(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'item';
}
