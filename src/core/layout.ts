import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { parse as parseYaml, stringify } from 'yaml';
import type { Schema } from './types.ts';

/** Where a node sits on a diagram canvas, and how big it is, in canvas pixels.
 *  `w`/`h` are optional: a node without them is drawn at its natural size. */
export interface NodeBox {
  x: number;
  y: number;
  w?: number;
  h?: number;
}

/** Every node of one diagram, by item id. */
export type Layout = Record<string, NodeBox>;

/** One layout file per item type that has a diagram:
 *  `.pmt/layouts/concept.yaml`, `.pmt/layouts/component.yaml`, and so on.
 *
 *  Named for the type rather than a single `layout.yaml`, because a project will
 *  have more than one diagram as more types gain canvases. The directory also
 *  leaves room for several diagrams of the same type later
 *  (`.pmt/layouts/concept/<name>.yaml`) without moving what is already there. */
export const LAYOUTS_DIR = join('.pmt', 'layouts');

export function layoutPath(itemType: string): string {
  return join(LAYOUTS_DIR, `${itemType}.yaml`);
}

export function readLayout(root: string, itemType: string): Layout {
  const file = join(root, layoutPath(itemType));
  if (!existsSync(file)) return {};
  try {
    const raw = (parseYaml(readFileSync(file, 'utf8')) ?? {}) as Record<string, unknown>;
    const nodes = (raw.nodes ?? {}) as Record<string, unknown>;
    const out: Layout = {};
    for (const [id, value] of Object.entries(nodes)) {
      const box = value as Partial<NodeBox>;
      if (typeof box?.x !== 'number' || typeof box?.y !== 'number') continue;
      out[id] = { x: box.x, y: box.y };
      if (typeof box.w === 'number') out[id].w = box.w;
      if (typeof box.h === 'number') out[id].h = box.h;
    }
    return out;
  } catch {
    // A malformed layout is not worth failing a project load over: the diagram
    // falls back to an arranged grid.
    return {};
  }
}

/** Every diagram's layout, keyed by item type. */
export function readLayouts(root: string, schema: Schema): Record<string, Layout> {
  const out: Record<string, Layout> = {};
  for (const type of Object.values(schema.itemTypes)) {
    if (type.diagram) out[type.key] = readLayout(root, type.key);
  }
  return out;
}

export function writeLayout(root: string, itemType: string, layout: Layout): void {
  const file = join(root, layoutPath(itemType));
  mkdirSync(dirname(file), { recursive: true });
  const nodes = Object.fromEntries(
    Object.entries(layout)
      .filter(([, b]) => b && Number.isFinite(b.x) && Number.isFinite(b.y))
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([id, b]) => {
        const box: NodeBox = { x: Math.round(b.x), y: Math.round(b.y) };
        if (Number.isFinite(b.w)) box.w = Math.round(b.w!);
        if (Number.isFinite(b.h)) box.h = Math.round(b.h!);
        return [id, box];
      }),
  );
  writeFileSync(file, stringify({ nodes }, { lineWidth: 0 }), 'utf8');
}

/** Merge a change into one node. Size is left alone unless given, so moving a
 *  resized box does not reset it to its natural size. */
export function setNode(root: string, itemType: string, id: string, box: Partial<NodeBox>): void {
  const layout = readLayout(root, itemType);
  const current = layout[id] ?? { x: 0, y: 0 };
  layout[id] = {
    ...current,
    ...(Number.isFinite(box.x) ? { x: box.x! } : {}),
    ...(Number.isFinite(box.y) ? { y: box.y! } : {}),
    ...(Number.isFinite(box.w) ? { w: box.w! } : {}),
    ...(Number.isFinite(box.h) ? { h: box.h! } : {}),
  };
  writeLayout(root, itemType, layout);
}

export function forgetNode(root: string, itemType: string, id: string): void {
  const layout = readLayout(root, itemType);
  if (!(id in layout)) return;
  delete layout[id];
  writeLayout(root, itemType, layout);
}
