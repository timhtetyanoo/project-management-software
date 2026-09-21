import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse as parseYaml } from 'yaml';
import type { AttributeDef, ArtifactDef, RelationDef, Schema, TraceLinkDef } from './types.ts';
import { APP_DIR } from './app.ts';

export const SCHEMA_PATH = join(APP_DIR, 'schema.yaml');

/** Keys an item's yaml block always has, which an artifact may therefore not
 *  declare as an attribute or a link role. */
export const RESERVED_KEYS = new Set(['id', 'ref']);

export class SchemaError extends Error {}

const NOTATIONS = new Set(['association', 'generalization', 'aggregation', 'composition', 'dependency']);

export function loadSchema(root: string): Schema {
  let raw: unknown;
  try {
    raw = parseYaml(readFileSync(join(root, SCHEMA_PATH), 'utf8'));
  } catch (err) {
    throw new SchemaError(`Could not read ${SCHEMA_PATH}: ${(err as Error).message}`);
  }
  if (!raw || typeof raw !== 'object') throw new SchemaError(`${SCHEMA_PATH} is empty.`);
  const doc = raw as Record<string, any>;

  const artifacts: Record<string, ArtifactDef> = {};
  for (const [key, def] of Object.entries(doc['artifacts'] ?? {})) {
    const d = def as Record<string, any>;
    if (!d.module) throw new SchemaError(`Artifact "${key}" has no module.`);
    artifacts[key] = {
      key,
      name: d.name ?? key,
      plural: d.plural ?? `${d.name ?? key}s`,
      module: d.module,
      label: d.label ?? key.slice(0, 1).toUpperCase(),
      diagram: d.diagram === true,
      attributes: readAttributes(key, d.attributes ?? {}),
    };
  }
  if (Object.keys(artifacts).length === 0) {
    throw new SchemaError(`${SCHEMA_PATH} declares no artifacts.`);
  }

  // Two registries, never merged. A trace link joins artifacts; a relation
  // joins items inside one. Keeping them apart in the file is what stops the
  // UI, the checks and the diagram having to guess which kind they are holding.
  const traceLinks: Record<string, TraceLinkDef> = {};
  for (const [key, def] of Object.entries(doc['trace-links'] ?? {})) {
    const d = def as Record<string, any>;
    traceLinks[key] = {
      key,
      name: d.name ?? key,
      inverse: d.inverse,
      from: d.from ?? '*',
      to: d.to ?? '*',
      cardinality: d.cardinality === 'one' ? 'one' : 'many',
      required: d.required === true,
    };
  }

  const relations: Record<string, RelationDef> = {};
  for (const [key, def] of Object.entries(doc['relations'] ?? {})) {
    const d = def as Record<string, any>;
    if (!d.on) throw new SchemaError(`Relation "${key}" does not say which artifact it is "on".`);
    if (!artifacts[d.on]) throw new SchemaError(`Relation "${key}" is on "${d.on}", which is not an artifact.`);
    relations[key] = {
      key,
      name: d.name ?? key,
      inverse: d.inverse,
      symmetric: d.symmetric === true,
      on: String(d.on),
      cardinality: d.cardinality === 'one' ? 'one' : 'many',
      notation: NOTATIONS.has(d.notation) ? d.notation : 'association',
      stereotype: d.stereotype,
      description: typeof d.description === 'string' ? d.description : undefined,
    };
  }

  for (const key of Object.keys(relations)) {
    if (traceLinks[key]) {
      throw new SchemaError(
        `"${key}" is declared both as a trace link and as a relation. A role name means one or the other.`,
      );
    }
  }

  // A link role and an attribute share one namespace inside an item's yaml
  // block, so a collision would make the block ambiguous. Catch it here, when
  // the schema loads, rather than on every item that trips over it.
  for (const type of Object.values(artifacts)) {
    for (const attr of Object.keys(type.attributes)) {
      if (RESERVED_KEYS.has(attr)) {
        throw new SchemaError(`Artifact "${type.key}" declares the reserved attribute "${attr}".`);
      }
      if (traceLinks[attr] || relations[attr]) {
        throw new SchemaError(
          `Artifact "${type.key}" declares an attribute "${attr}", which collides with the link role of the same name.`,
        );
      }
    }
  }

  return {
    version: Number(doc.schema ?? 1),
    project: { name: doc.project?.name ?? 'Untitled project', description: doc.project?.description },
    artifacts,
    traceLinks,
    relations,
  };
}

function readAttributes(artifactKey: string, raw: Record<string, any>): Record<string, AttributeDef> {
  const out: Record<string, AttributeDef> = {};
  for (const [name, def] of Object.entries(raw)) {
    const d = (def ?? {}) as Record<string, any>;
    if (d.type === 'enum' && !Array.isArray(d.values)) {
      throw new SchemaError(`Attribute "${artifactKey}.${name}" is an enum but lists no values.`);
    }
    out[name] = {
      type: d.type ?? 'text',
      values: d.values,
      default: d.default,
      required: d.required === true,
      description: typeof d.description === 'string' ? d.description : undefined,
    };
  }
  return out;
}

/** Whether a trace link accepts a source of this artifact. */
export function acceptsFrom(link: TraceLinkDef, artifact: string): boolean {
  return link.from === '*' || link.from.includes(artifact);
}

/** Whether a trace link accepts a target of this artifact. */
export function acceptsTo(link: TraceLinkDef, artifact: string): boolean {
  return link.to === '*' || link.to.includes(artifact);
}

/** Relations never cross artifacts, so one test covers both ends. */
export function relatesOn(relation: RelationDef, artifact: string): boolean {
  return relation.on === artifact;
}
