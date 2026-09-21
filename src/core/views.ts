import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { parse as parseYaml, stringify } from 'yaml';
import { APP_DIR } from './app.ts';
import type { Schema } from './types.ts';

/** A saved way of looking at one artifact's diagram: which items are in front
 *  of you and which are out of the way. Nothing about the model — move a box
 *  and every view moves with it, because positions are the layout's business.
 *
 *  `scope` narrows to one item and whatever links to or from it; `hidden` takes
 *  named items out regardless. A view with neither is the whole diagram. */
export interface DiagramView {
  name: string;
  scope?: string;
  hidden?: string[];
}

/** One file per artifact that has a diagram, beside its layout. Views are a
 *  project's, not a viewer's: a way of looking at a model is worth keeping and
 *  worth sharing, unlike which column a table is sorted by. */
export const VIEWS_DIR = join(APP_DIR, 'views');

export function viewsPath(artifact: string): string {
  return join(VIEWS_DIR, `${artifact}.yaml`);
}

export function readViews(root: string, artifact: string): DiagramView[] {
  const file = join(root, viewsPath(artifact));
  if (!existsSync(file)) return [];
  try {
    const raw = (parseYaml(readFileSync(file, 'utf8')) ?? {}) as Record<string, unknown>;
    const list = Array.isArray(raw.views) ? raw.views : [];
    const out: DiagramView[] = [];
    for (const entry of list) {
      const v = entry as Record<string, unknown>;
      const name = typeof v?.name === 'string' ? v.name.trim() : '';
      if (!name) continue;
      const view: DiagramView = { name };
      if (typeof v.scope === 'string' && v.scope) view.scope = v.scope;
      if (Array.isArray(v.hidden)) {
        const hidden = v.hidden.filter((h): h is string => typeof h === 'string');
        if (hidden.length > 0) view.hidden = hidden;
      }
      out.push(view);
    }
    return out;
  } catch {
    // A view file that will not parse costs nothing to ignore: the diagram is
    // still the diagram, and the layout is in another file.
    return [];
  }
}

export function readAllViews(root: string, schema: Schema): Record<string, DiagramView[]> {
  const out: Record<string, DiagramView[]> = {};
  for (const artifact of Object.values(schema.artifacts)) {
    if (artifact.diagram) out[artifact.key] = readViews(root, artifact.key);
  }
  return out;
}

function writeViews(root: string, artifact: string, views: DiagramView[]): void {
  const file = join(root, viewsPath(artifact));
  mkdirSync(dirname(file), { recursive: true });
  const written = views.map((v) => {
    const out: Record<string, unknown> = { name: v.name };
    if (v.scope) out.scope = v.scope;
    if (v.hidden && v.hidden.length > 0) out.hidden = [...v.hidden].sort();
    return out;
  });
  writeFileSync(file, stringify({ views: written }, { lineWidth: 0 }), 'utf8');
}

/** Save under a name, replacing a view of that name rather than adding a
 *  second one — saving twice over the same name is how you edit a view. */
export function saveView(root: string, artifact: string, view: DiagramView): void {
  const name = view.name.trim();
  if (!name) throw new Error('A view needs a name.');
  const views = readViews(root, artifact);
  const at = views.findIndex((v) => v.name === name);
  const next: DiagramView = { name };
  if (view.scope) next.scope = view.scope;
  if (view.hidden && view.hidden.length > 0) next.hidden = view.hidden;
  if (at >= 0) views[at] = next;
  else views.push(next);
  writeViews(root, artifact, views);
}

/** Rename in place, keeping the view where it sits in the list. A move, not a
 *  save-then-delete: the view is the same view, and its position in the picker
 *  should not jump because it was renamed. */
export function renameView(root: string, artifact: string, from: string, to: string): void {
  const name = to.trim();
  if (!name) throw new Error('A view needs a name.');
  if (name === from) return;
  const views = readViews(root, artifact);
  const at = views.findIndex((v) => v.name === from);
  if (at < 0) throw new Error(`No view called "${from}".`);
  if (views.some((v, i) => i !== at && v.name === name)) {
    throw new Error(`There is already a view called "${name}".`);
  }
  views[at] = { ...views[at], name };
  writeViews(root, artifact, views);
}

export function deleteView(root: string, artifact: string, name: string): void {
  const views = readViews(root, artifact);
  const kept = views.filter((v) => v.name !== name);
  if (kept.length === views.length) return;
  writeViews(root, artifact, kept);
}
