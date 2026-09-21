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
  const roles = [...Object.values(schema.traceLinks), ...Object.values(schema.relations)];
  for (const role of roles) {
    const targets = item.links.filter((l) => l.where === 'yaml' && l.role === role.key).map((l) => l.to);
    if (targets.length === 0) continue;
    block[role.key] = role.cardinality === 'one' ? targets[0] : targets;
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
