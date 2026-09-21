import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse as parseYaml } from 'yaml';
import type { AttributeDef, ItemTypeDef, LinkTypeDef, Schema } from './types.ts';

export const SCHEMA_PATH = join('.pmt', 'schema.yaml');

/** Keys an item's yaml block always has, which a type may therefore not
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

  const itemTypes: Record<string, ItemTypeDef> = {};
  for (const [key, def] of Object.entries(doc['item-types'] ?? {})) {
    const d = def as Record<string, any>;
    if (!d.module) throw new SchemaError(`Item type "${key}" has no module.`);
    itemTypes[key] = {
      key,
      name: d.name ?? key,
      plural: d.plural ?? `${d.name ?? key}s`,
      module: d.module,
      label: d.label ?? key.slice(0, 1).toUpperCase(),
      diagram: d.diagram === true,
      attributes: readAttributes(key, d.attributes ?? {}),
    };
  }
  if (Object.keys(itemTypes).length === 0) {
    throw new SchemaError(`${SCHEMA_PATH} declares no item types.`);
  }

  const linkTypes: Record<string, LinkTypeDef> = {};
  for (const [key, def] of Object.entries(doc['link-types'] ?? {})) {
    const d = def as Record<string, any>;
    linkTypes[key] = {
      key,
      name: d.name ?? key,
      notation: NOTATIONS.has(d.notation) ? d.notation : 'association',
      stereotype: d.stereotype,
      inverse: d.inverse,
      from: d.from ?? '*',
      to: d.to ?? '*',
      cardinality: d.cardinality === 'one' ? 'one' : 'many',
      required: d.required === true,
    };
  }

  // A link role and an attribute share one namespace inside an item's yaml
  // block, so a collision would make the block ambiguous. Catch it here, when
  // the schema loads, rather than on every item that trips over it.
  for (const type of Object.values(itemTypes)) {
    for (const attr of Object.keys(type.attributes)) {
      if (RESERVED_KEYS.has(attr)) {
        throw new SchemaError(`Item type "${type.key}" declares the reserved attribute "${attr}".`);
      }
      if (linkTypes[attr]) {
        throw new SchemaError(
          `Item type "${type.key}" declares an attribute "${attr}", which collides with the link type of the same name.`,
        );
      }
    }
  }

  return {
    version: Number(doc.schema ?? 1),
    project: { name: doc.project?.name ?? 'Untitled project', description: doc.project?.description },
    itemTypes,
    linkTypes,
  };
}

function readAttributes(typeKey: string, raw: Record<string, any>): Record<string, AttributeDef> {
  const out: Record<string, AttributeDef> = {};
  for (const [name, def] of Object.entries(raw)) {
    const d = (def ?? {}) as Record<string, any>;
    if (d.type === 'enum' && !Array.isArray(d.values)) {
      throw new SchemaError(`Attribute "${typeKey}.${name}" is an enum but lists no values.`);
    }
    out[name] = {
      type: d.type ?? 'text',
      values: d.values,
      default: d.default,
      required: d.required === true,
    };
  }
  return out;
}

/** Whether a link type accepts a source of this item type. */
export function acceptsFrom(link: LinkTypeDef, fromType: string): boolean {
  return link.from === '*' || link.from.includes(fromType);
}

/** Whether a link type accepts a target of this item type. */
export function acceptsTo(link: LinkTypeDef, toType: string, fromType: string): boolean {
  if (link.to === '*') return true;
  if (link.to === 'same-type') return toType === fromType;
  return link.to.includes(toType);
}
