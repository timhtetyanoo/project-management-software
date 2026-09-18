import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { check } from './check.ts';
import { loadSchema } from './schema.ts';
import { parseModule } from './parse.ts';
import { readLayouts } from './layout.ts';
import type { Diagnostic, IncomingLink, Item, Project } from './types.ts';

/** Load a project from a folder: read its schema, parse every module it
 *  declares, resolve trace links, compute incoming links, and check the lot. */
export function loadProject(path: string): Project {
  const root = resolve(path);
  const schema = loadSchema(root);

  const items: Item[] = [];
  const diagnostics: Diagnostic[] = [];
  const moduleOf = new Map<string, string>();

  for (const typeDef of Object.values(schema.itemTypes)) {
    const file = join(root, typeDef.module);
    if (!existsSync(file)) {
      diagnostics.push({
        severity: 'error', module: typeDef.module,
        message: `Item type "${typeDef.key}" declares module ${typeDef.module}, which does not exist.`,
      });
      continue;
    }
    const parsed = parseModule(readFileSync(file, 'utf8'), typeDef.module, typeDef);
    if (parsed.itemType !== typeDef.key) {
      diagnostics.push({
        severity: 'error', module: typeDef.module, line: 1,
        message: `${typeDef.module} declares item-type "${parsed.itemType}" but the schema maps it to "${typeDef.key}".`,
      });
    }
    diagnostics.push(...parsed.diagnostics);
    for (const item of parsed.items) {
      moduleOf.set(item.id, typeDef.module);
      items.push(item);
    }
  }

  diagnostics.push(...check(schema, items, moduleOf));

  return {
    root, schema, items, layouts: readLayouts(root, schema),
    incoming: computeIncoming(items), diagnostics,
  };
}

/** Incoming trace links are computed on load and never written to disk. */
function computeIncoming(items: Item[]): Record<string, IncomingLink[]> {
  const incoming: Record<string, IncomingLink[]> = {};
  for (const item of items) {
    const seen = new Set<string>();
    for (const link of item.links) {
      // The same edge may be authored in both the yaml block and the
      // description; it is still one edge. Roles and ids are word characters
      // and dashes, so a colon cannot collide.
      const key = `${link.role}:${link.to}`;
      if (seen.has(key)) continue;
      seen.add(key);
      (incoming[link.to] ??= []).push({ role: link.role, from: item.id });
    }
  }
  return incoming;
}
