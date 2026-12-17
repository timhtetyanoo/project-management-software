import { acceptsFrom, acceptsTo } from './definitions.ts';
import { refsIn, resolveRef } from './refs.ts';
import { applies, isSet, isStandalone, hasMultiplicity, valuesOf, isMultiplicity, MULTIPLICITIES, tagProblem } from './types.ts';
import { loops } from './tree.ts';
import { boundsOf } from './gantt.ts';
import { dateOf, dayOf } from './days.ts';
import type { Diagnostic, Item, Schema } from './types.ts';
import { splitSections } from './sections.ts';
import { readTradeoff, tradeoffProblems } from './tradeoff.ts';

/** Validate items against the workspace's schema. Everything here is a schema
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

    // Prose that names an item by a tag nothing holds any more — the item
    // deleted, or its tag cleared or rewritten by hand.
    for (const ref of refsIn(item.description)) {
      if (!resolveRef(items, ref)) {
        out.push({ severity: 'warning', ...where, message: `"@${ref.artifact}.${ref.tag}" names nothing.` });
      }
    }

    const tagIssue = tagProblem(item.tag, item, items);
    if (tagIssue) out.push({ severity: 'error', ...where, message: tagIssue });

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
      if (!applies(def, item.kind, item.attributes)) {
        const kind = artifactDef.kinds?.find((k) => k.key === item.kind)?.name.toLowerCase() ?? item.kind;
        const unless = def.when?.set;
        out.push({
          severity: 'warning', ...where,
          message: unless && applies(def, item.kind)
            ? `"${name}" is set, but "${unless}" is not.`
            : `A ${kind} has no "${name}".`,
        });
      }
      if (def.type === 'enum' && def.values) {
        if (!def.many && Array.isArray(value)) {
          out.push({
            severity: 'error', ...where,
            message: `Attribute "${name}" holds a list, but only one value may be chosen.`,
          });
        }
        for (const one of valuesOf(value)) {
          if (def.values.includes(one)) continue;
          out.push({
            severity: 'error', ...where,
            message: `Attribute "${name}" is "${one}", which is not one of: ${def.values.join(', ')}.`,
          });
        }
      }
      if (def.type === 'number' && typeof value !== 'number') {
        out.push({ severity: 'error', ...where, message: `Attribute "${name}" should be a number.` });
      }
      if (def.type === 'bool' && typeof value !== 'boolean') {
        out.push({ severity: 'error', ...where, message: `Attribute "${name}" should be true or false.` });
      }
      if (def.type === 'members' && (value === null || typeof value !== 'object' || Array.isArray(value))) {
        out.push({ severity: 'error', ...where, message: `"${name}" should be a list of names, each with an optional type — like "length: metres".` });
      }
      // A name and nothing else. A map here is somebody reaching for a field
      // that does not exist, and saying so is better than dropping what they
      // wrote: the fix is either a plain name or an item in a register.
      if (def.type === 'list' && value !== null && typeof value === 'object' && !Array.isArray(value)) {
        out.push({ severity: 'error', ...where, message: `"${name}" should be a list of names and nothing else. Anything that needs a date or a state of its own belongs in a register, not here.` });
      }
    }

    for (const [i, text] of splitSections(item.description, artifactDef).entries()) {
      const section = artifactDef.sections?.[i];
      // A section that waits on something, written before that something was
      // said: the page is not showing it, so the file had better say so.
      const unless = section?.when?.set;
      if (unless && text.trim() && !isSet(item.attributes[unless])) {
        out.push({
          severity: 'warning', ...where,
          message: `"${section!.title}" is written, but "${unless}" is not set.`,
        });
      }
      if (!section?.tradeoff) continue;
      const { tradeoff } = readTradeoff(text);
      for (const message of tradeoff ? tradeoffProblems(tradeoff) : []) {
        out.push({ severity: 'warning', ...where, message });
      }
    }

    // Where the chart says parts run inside their whole, a file that says
    // otherwise is a plan at odds with itself rather than a gap in one.
    //
    // Asked of the part only, though the rule has two ends: one breach is one
    // problem, and reporting it on the whole as well would say the same thing
    // twice in two places and leave the reader looking for a second fault.
    // The part is where it is said — its own dates are a claim, while a
    // whole's bar is a summary of what is in it.
    if (artifactDef.gantt?.within) {
      const { from: fromKey, to: toKey } = artifactDef.gantt;
      const from = dayOf(item.attributes[fromKey]);
      const to = dayOf(item.attributes[toKey]);
      const bounds = boundsOf(item.id, items, artifactDef.tree, artifactDef.gantt);
      if (from !== null && to !== null && bounds) {
        const span = { from: Math.min(from, to), to: Math.max(from, to) };
        if (span.from < bounds.from || span.to > bounds.to) {
          const up = item.links.find((l) => l.role === artifactDef.tree?.role)?.to;
          const name = byId.get(up ?? '')?.title ?? up;
          out.push({
            severity: 'error',
            ...where,
            message: `"${item.title}" runs outside "${name}", which it is part of: `
              + `it has to fall between ${dateOf(bounds.from)} and ${dateOf(bounds.to)}.`,
          });
        }
      }
    }

    const rolesUsed = new Map<string, number>();
    for (const link of item.links) {
      // A role is a trace link or a relation, never both — the schema refuses
      // a name declared in both registries — so which one it resolves in says
      // which rules to apply.
      const trace = schema.traceLinks[link.role];
      const relation = schema.relations[link.role];
      // What an item is part of is neither: it joins two items of the one
      // artifact, and it is the child's own to say. See tree.ts.
      const tree = artifactDef?.tree?.role === link.role ? artifactDef.tree : undefined;
      if (!trace && !relation && !tree) {
        out.push({ severity: 'error', ...where, message: `Unknown link role "${link.role}".` });
        continue;
      }
      rolesUsed.set(link.role, (rolesUsed.get(link.role) ?? 0) + 1);

      if (trace && !acceptsFrom(trace, item.artifact)) {
        const allowed = trace.from.join(', ');
        out.push({ severity: 'error', ...where, message: `A ${item.artifact} cannot be the source of trace link "${link.role}" (allowed: ${allowed}).` });
      }
      if (tree) {
        const held = item.links.filter((l) => l.role === tree.role);
        if (held.length > 1 && held[0] === link) {
          out.push({ severity: 'error', ...where, message: `"${item.id}" is part of ${held.length} things; it can be part of one.` });
        }
        if (loops(item.id, items, tree)) {
          out.push({ severity: 'error', ...where, message: `"${item.id}" is part of something that is part of it.` });
        }
      }
      if (relation && relation.on !== item.artifact) {
        out.push({ severity: 'error', ...where, message: `"${link.role}" is a relation on ${relation.on}, so a ${item.artifact} cannot hold it.` });
      }

      const target = byId.get(link.to);
      if (!target) {
        out.push({ severity: 'error', ...where, message: `"${link.role}" points at "${link.to}", which does not exist.` });
        continue;
      }
      if (tree && target.artifact !== item.artifact) {
        out.push({ severity: 'error', ...where, message: `"${link.role}" joins ${artifactDef?.plural.toLowerCase()}, but points at a ${target.artifact}.` });
      }
      if (trace && !acceptsTo(trace, target.artifact)) {
        const allowed = trace.to.join(', ');
        out.push({ severity: 'error', ...where, message: `Trace link "${link.role}" points at a ${target.artifact} (allowed: ${allowed}).` });
      }
      if (relation && target.artifact !== relation.on) {
        out.push({ severity: 'error', ...where, message: `"${link.role}" relates ${relation.on}s, but points at a ${target.artifact}.` });
      }
      if (link.to === item.id) {
        out.push({ severity: 'warning', ...where, message: `"${link.role}" points at itself.` });
      }

      if (link.multiplicity) {
        if (trace) {
          out.push({ severity: 'error', ...where, message: `Trace link "${link.role}" cannot carry a multiplicity — that is a relation's.` });
        }
        if (relation && !hasMultiplicity(relation)) {
          out.push({ severity: 'error', ...where, message: `"${link.role}" is drawn as a ${relation.notation}, which has no multiplicity — only an association end does.` });
        }
        for (const [end, value] of Object.entries(link.multiplicity)) {
          if (value && !isMultiplicity(value)) {
            out.push({ severity: 'error', ...where, message: `"${link.role}" has multiplicity "${value}" at its ${end} end; it must be one of ${MULTIPLICITIES.join(', ')}.` });
          }
        }
      }
    }

    // Only a trace link can be required: an item with nothing to trace to is a
    // hole in the traceability graph, while a concept that relates to nothing
    // is just a concept.
    for (const trace of Object.values(schema.traceLinks)) {
      if (!acceptsFrom(trace, item.artifact) || isStandalone(artifactDef, item.kind)) continue;
      const count = rolesUsed.get(trace.key) ?? 0;
      if (trace.required && count === 0) {
        out.push({ severity: 'error', ...where, message: `Missing required trace link "${trace.key}".` });
      }
      if (trace.cardinality === 'one' && count > 1) {
        out.push({ severity: 'error', ...where, message: `"${trace.key}" allows one target but has ${count}.` });
      }
    }

    for (const relation of Object.values(schema.relations)) {
      if (relation.on !== item.artifact) continue;
      const count = rolesUsed.get(relation.key) ?? 0;
      if (relation.cardinality === 'one' && count > 1) {
        out.push({ severity: 'error', ...where, message: `"${relation.key}" allows one target but has ${count}.` });
      }
    }
  }

  return out;
}
