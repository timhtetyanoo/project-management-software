import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { Document, isMap, isSeq, parse as parseYaml } from 'yaml';
import { APP_DIR } from './app.ts';
import type { Schema } from './types.ts';

/** A saved way of looking at one artifact's diagram: which items are in it.
 *  A list, not a rule — however it was arrived at, by scoping or removing or
 *  ticking one at a time, what is kept is what was on screen. A line is drawn
 *  whenever both its ends are in the view, so relations need no list of their
 *  own. Nothing about the model: positions are the layout's, and removing an
 *  item from a view takes it out of a diagram, never the workspace.
 *
 *  An entry naming something that no longer exists is skipped on display and
 *  dropped the next time the view is saved, so deleting an item does not have
 *  to reach into every view — and undoing the delete brings it straight back. */
export interface DiagramView {
  name: string;
  items: string[];
}

/** One file per artifact that has a diagram, beside its layout. Views are a
 *  workspace's, not a viewer's: a way of looking at a model is worth keeping and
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
      const items = Array.isArray(v.items)
        ? v.items.filter((i): i is string => typeof i === 'string')
        : [];
      out.push({ name, items });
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
  const doc = new Document({
    views: views.map((v) => ({ name: v.name, items: [...v.items].sort(byNumber) })),
  });
  // Items on one line: it reads as the list it is, and a change is a small diff.
  const list = doc.get('views', true);
  for (const view of isSeq(list) ? list.items : []) {
    if (!isMap(view)) continue;
    const items = view.get('items', true);
    if (isSeq(items)) items.flow = true;
  }
  writeFileSync(file, doc.toString({ lineWidth: 0 }), 'utf8');
}

/** `C-2` before `C-10`: ids sort by their number, not as text. */
function byNumber(a: string, b: string): number {
  const n = (s: string) => Number(/-(\d+)$/.exec(s)?.[1] ?? 0);
  return n(a) - n(b) || a.localeCompare(b);
}

/** Save under a name, replacing a view of that name rather than adding a
 *  second one — saving twice over the same name is how you edit a view. */
export function saveView(root: string, artifact: string, view: DiagramView): void {
  const name = view.name.trim();
  if (!name) throw new Error('A view needs a name.');
  const views = readViews(root, artifact);
  const at = views.findIndex((v) => v.name === name);
  const next: DiagramView = { name, items: [...new Set(view.items)] };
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
