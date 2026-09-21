import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Document, parse as parseYaml, YAMLMap, isMap, isSeq } from 'yaml';
import type { ArtifactDef, Diagnostic, Item, Link, Schema } from './types.ts';

/** Where an artifact's relations live: a file beside its module, named after
 *  it — `concepts.md` keeps its relations in `concepts.relations.yaml`.
 *
 *  Beside the module rather than in `.pma/`, because relations are the model,
 *  not a way of looking at it: they belong in the repo where the concepts are,
 *  not with layouts and views. And out of the module, because a relation
 *  belongs to neither of its ends — "gate is related to sill" is no more
 *  Gate's than Sill's, and its multiplicity is a property of the relation, not
 *  a field on one concept. */
export function relationsPath(artifact: ArtifactDef): string {
  return artifact.module.replace(/\.md$/i, '') + '.relations.yaml';
}

/** Whether an artifact has any relations declared on it at all, and so a
 *  relations file worth reading or writing. */
function relatesAnything(schema: Schema, artifact: string): boolean {
  return Object.values(schema.relations).some((r) => r.on === artifact);
}

/** Read the file and attach each relation to the item it runs from.
 *
 *  In memory a relation stays a link on its source item, exactly as before —
 *  the diagram, the checks and the relation page all read it from there — so
 *  only where it is written has changed, not what it is. */
export function readRelations(
  root: string, schema: Schema, artifact: ArtifactDef, items: Item[],
): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  if (!relatesAnything(schema, artifact.key)) return diagnostics;
  const rel = relationsPath(artifact);
  const file = join(root, rel);
  if (!existsSync(file)) return diagnostics;

  let raw: unknown;
  try {
    raw = parseYaml(readFileSync(file, 'utf8'));
  } catch (err) {
    diagnostics.push({ severity: 'error', module: rel, message: `Could not read ${rel}: ${(err as Error).message}` });
    return diagnostics;
  }
  const list = (raw as Record<string, unknown> | null)?.relations;
  if (list == null) return diagnostics;
  if (!Array.isArray(list)) {
    diagnostics.push({ severity: 'error', module: rel, message: `${rel} should hold a list under "relations".` });
    return diagnostics;
  }

  const byId = new Map(items.map((i) => [i.id, i]));
  list.forEach((entry, n) => {
    const e = (entry ?? {}) as Record<string, unknown>;
    const from = typeof e.from === 'string' ? e.from : '';
    const role = typeof e.relation === 'string' ? e.relation : '';
    const to = typeof e.to === 'string' ? e.to : '';
    const where = `${rel}, relation ${n + 1}`;
    if (!from || !role || !to) {
      diagnostics.push({ severity: 'error', module: rel, message: `${where} needs "from", "relation" and "to".` });
      return;
    }
    const source = byId.get(from);
    if (!source) {
      diagnostics.push({ severity: 'error', module: rel, message: `${where} runs from "${from}", which is not a ${artifact.name.toLowerCase()}.` });
      return;
    }
    // Written once is enough; a second copy of the same relation is the same
    // relation, not two.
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

/** Write every relation the artifact's items hold, one line each.
 *
 *  Ordered by the items as they sit in the module, then by relation in the
 *  order the schema declares them, then as they were added — so a new relation
 *  is a one-line diff in a predictable place, and saving without a change
 *  rewrites nothing. */
export function writeRelations(root: string, schema: Schema, artifact: ArtifactDef, items: Item[]): void {
  if (!relatesAnything(schema, artifact.key)) return;
  const file = join(root, relationsPath(artifact));
  const kinds = Object.values(schema.relations).filter((r) => r.on === artifact.key);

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

  // Nothing to say and nothing said before: leave the repo without an empty file.
  if (entries.length === 0 && !existsSync(file)) return;

  const doc = new Document({ relations: entries });
  const seq = (doc.contents as YAMLMap).get('relations', true);
  if (isSeq(seq)) {
    // One relation per line reads like the list it is, and diffs like one.
    for (const node of seq.items) if (isMap(node)) node.flow = true;
  }
  writeFileSync(file, doc.toString({ lineWidth: 0 }), 'utf8');
}

/** Which roles are relations, so a module can leave them out of item blocks. */
export function relationRoles(schema: Schema): Set<string> {
  return new Set(Object.keys(schema.relations));
}
