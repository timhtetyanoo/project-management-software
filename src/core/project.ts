import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { check } from './check.ts';
import { SCHEMA } from './definitions.ts';
import { readProjectFile } from './projectfile.ts';
import { parseModule } from './parse.ts';
import { readLayouts } from './layout.ts';
import { readAllViews } from './views.ts';
import { readRelations } from './relations.ts';
import type { Diagnostic, IncomingLink, Item, Project } from './types.ts';

/** Load a project from a folder: read what it says about itself, parse each
 *  artifact's module, resolve links, compute incoming ones, and check the lot
 *  against the tool's definitions. */
export function loadProject(path: string): Project {
  const root = resolve(path);
  const info = readProjectFile(root);

  const items: Item[] = [];
  const diagnostics: Diagnostic[] = [];
  const moduleOf = new Map<string, string>();

  for (const artifactDef of Object.values(SCHEMA.artifacts)) {
    // No file yet means none of this artifact yet: a new project starts
    // empty, and a module is written the first time it has something in it.
    const file = join(root, artifactDef.module);
    const parsed = parseModule(existsSync(file) ? readFileSync(file, 'utf8') : '', artifactDef);
    diagnostics.push(...parsed.diagnostics);
    diagnostics.push(...readRelations(root, SCHEMA, artifactDef, parsed.items));
    for (const item of parsed.items) {
      moduleOf.set(item.id, artifactDef.module);
      items.push(item);
    }
  }

  diagnostics.push(...check(SCHEMA, items, moduleOf));

  return {
    root, name: info.name, description: info.description,
    schema: SCHEMA, items, layouts: readLayouts(root, SCHEMA),
    views: readAllViews(root, SCHEMA),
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
