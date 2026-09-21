import { acceptsFrom, acceptsTo } from './schema.ts';
import type { Diagnostic, Item, Schema } from './types.ts';

/** Validate items against the project's schema. Everything here is a schema
 *  rule — no artifact or link role is named. */
export function check(schema: Schema, items: Item[], moduleOf: Map<string, string>): Diagnostic[] {
  const out: Diagnostic[] = [];
  const byId = new Map(items.map((i) => [i.id, i]));

  const seen = new Map<string, Item>();
  for (const item of items) {
    const where = { module: moduleOf.get(item.id), line: item.line, itemId: item.id };
    const prior = seen.get(item.id);
    if (prior) {
      out.push({ severity: 'error', ...where, message: `Duplicate id "${item.id}" — also used by "${prior.title}".` });
      continue;
    }
    seen.set(item.id, item);

    const artifactDef = schema.artifacts[item.artifact];
    if (!artifactDef) {
      out.push({ severity: 'error', ...where, message: `Unknown artifact "${item.artifact}".` });
      continue;
    }

    for (const [name, def] of Object.entries(artifactDef.attributes)) {
      const value = item.attributes[name];
      if (value === undefined) {
        if (def.required && def.default === undefined) {
          out.push({ severity: 'error', ...where, message: `Missing required attribute "${name}".` });
        }
        continue;
      }
      if (def.type === 'enum' && def.values && !def.values.includes(String(value))) {
        out.push({
          severity: 'error', ...where,
          message: `Attribute "${name}" is "${value}", which is not one of: ${def.values.join(', ')}.`,
        });
      }
      if (def.type === 'number' && typeof value !== 'number') {
        out.push({ severity: 'error', ...where, message: `Attribute "${name}" should be a number.` });
      }
      if (def.type === 'bool' && typeof value !== 'boolean') {
        out.push({ severity: 'error', ...where, message: `Attribute "${name}" should be true or false.` });
      }
    }

    const rolesUsed = new Map<string, number>();
    for (const link of item.links) {
      const linkType = schema.linkTypes[link.role];
      if (!linkType) {
        out.push({ severity: 'error', ...where, message: `Unknown link role "${link.role}".` });
        continue;
      }
      rolesUsed.set(link.role, (rolesUsed.get(link.role) ?? 0) + 1);

      if (!acceptsFrom(linkType, item.artifact)) {
        const allowed = linkType.from === '*' ? 'any type' : linkType.from.join(', ');
        out.push({ severity: 'error', ...where, message: `A ${item.artifact} cannot be the source of "${link.role}" (allowed: ${allowed}).` });
      }

      const target = byId.get(link.to);
      if (!target) {
        out.push({ severity: 'error', ...where, message: `"${link.role}" points at "${link.to}", which does not exist.` });
        continue;
      }
      if (!acceptsTo(linkType, target.artifact, item.artifact)) {
        const allowed = linkType.to === '*' ? 'any type'
          : linkType.to === 'same-artifact' ? `the same type (${item.artifact})`
          : linkType.to.join(', ');
        out.push({ severity: 'error', ...where, message: `"${link.role}" points at a ${target.artifact} (allowed: ${allowed}).` });
      }
      if (link.to === item.id) {
        out.push({ severity: 'warning', ...where, message: `"${link.role}" points at itself.` });
      }
    }

    for (const linkType of Object.values(schema.linkTypes)) {
      if (!acceptsFrom(linkType, item.artifact)) continue;
      const count = rolesUsed.get(linkType.key) ?? 0;
      if (linkType.required && count === 0) {
        out.push({ severity: 'error', ...where, message: `Missing required link "${linkType.key}".` });
      }
      if (linkType.cardinality === 'one' && count > 1) {
        out.push({ severity: 'error', ...where, message: `"${linkType.key}" allows one target but has ${count}.` });
      }
    }
  }

  return out;
}
