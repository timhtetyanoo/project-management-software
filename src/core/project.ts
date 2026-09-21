import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { check } from './check.ts';
import { loadSchema } from './schema.ts';
import { parseModule } from './parse.ts';
import { readLayouts } from './layout.ts';
import { readAllViews } from './views.ts';
import { readRelations } from './relations.ts';
import type { Diagnostic, IncomingLink, Item, Project } from './types.ts';

/** Load a project from a folder: read its schema, parse every module it
 *  declares, resolve trace links, compute incoming links, and check the lot. */
export function loadProject(path: string): Project {
  const root = resolve(path);
  const schema = loadSchema(root);

  const items: Item[] = [];
  const diagnostics: Diagnostic[] = [];
  const moduleOf = new Map<string, string>();

  for (const artifactDef of Object.values(schema.artifacts)) {
    const file = join(root, artifactDef.module);
    if (!existsSync(file)) {
      diagnostics.push({
        severity: 'error', module: artifactDef.module,
        message: `Artifact "${artifactDef.key}" declares module ${artifactDef.module}, which does not exist.`,
      });
      continue;
    }
    const parsed = parseModule(readFileSync(file, 'utf8'), artifactDef.module, artifactDef);
    if (parsed.artifact !== artifactDef.key) {
      diagnostics.push({
        severity: 'error', module: artifactDef.module, line: 1,
        message: `${artifactDef.module} declares artifact "${parsed.artifact}" but the schema maps it to "${artifactDef.key}".`,
      });
    }
    diagnostics.push(...parsed.diagnostics);
    diagnostics.push(...readRelations(root, schema, artifactDef, parsed.items));
    for (const item of parsed.items) {
      moduleOf.set(item.id, artifactDef.module);
      items.push(item);
    }
  }

  diagnostics.push(...check(schema, items, moduleOf));

  return {
    root, schema, items, layouts: readLayouts(root, schema),
    views: readAllViews(root, schema),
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
