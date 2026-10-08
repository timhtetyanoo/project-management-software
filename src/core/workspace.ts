import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { check } from './check.ts';
import { SCHEMA } from './definitions.ts';
import { readWorkspaceFile } from './workspacefile.ts';
import { parseModule } from './parse.ts';
import { readLayouts } from './layout.ts';
import { readAllViews } from './views.ts';
import { checkPlan } from './plan.ts';
import type { Diagnostic, IncomingLink, Item, PlanRow, Workspace } from './types.ts';

/** Load a workspace from a folder: read what it says about itself, parse each
 *  artifact's module, resolve links, compute incoming ones, and check the lot
 *  against the tool's definitions. */
export function loadWorkspace(path: string): Workspace {
  const root = resolve(path);
  const info = readWorkspaceFile(root);

  const items: Item[] = [];
  const diagnostics: Diagnostic[] = [];
  const moduleOf = new Map<string, string>();
  const plans: Record<string, PlanRow[]> = {};

  for (const artifactDef of Object.values(SCHEMA.artifacts)) {
    // No file yet means none of this artifact yet: a new workspace starts
    // empty, and a module is written the first time it has something in it.
    const file = join(root, artifactDef.module);
    const parsed = parseModule(existsSync(file) ? readFileSync(file, 'utf8') : '', artifactDef);
    diagnostics.push(...parsed.diagnostics);
    for (const item of parsed.items) {
      moduleOf.set(item.id, artifactDef.module);
      items.push(item);
    }
    if (artifactDef.plan) plans[artifactDef.key] = parsed.plan;
  }

  diagnostics.push(...check(SCHEMA, items, moduleOf));
  // The plan is checked once the items are all in: a row may name any of them.
  for (const artifactDef of Object.values(SCHEMA.artifacts)) {
    if (artifactDef.plan) diagnostics.push(...checkPlan(artifactDef, artifactDef.plan, plans[artifactDef.key] ?? [], items));
  }

  return {
    root, name: info.name,
    schema: SCHEMA, items, plans, span: info.span, layouts: readLayouts(root, SCHEMA),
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
