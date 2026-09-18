import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { parse as parseYaml, stringify } from 'yaml';
import type { Schema } from './types.ts';

/** Where a diagram node sits on the canvas, in canvas pixels. */
export interface Point { x: number; y: number }

/** Node positions for one diagram, by item id. */
export type Layout = Record<string, Point>;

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
    const positions = (raw.positions ?? raw) as Record<string, unknown>;
    const out: Layout = {};
    for (const [id, value] of Object.entries(positions)) {
      const p = value as Partial<Point>;
      if (typeof p?.x === 'number' && typeof p?.y === 'number') out[id] = { x: p.x, y: p.y };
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
  const ordered = Object.fromEntries(
    Object.entries(layout)
      .filter(([, p]) => p && Number.isFinite(p.x) && Number.isFinite(p.y))
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([id, p]) => [id, { x: Math.round(p.x), y: Math.round(p.y) }]),
  );
  writeFileSync(file, stringify({ positions: ordered }, { lineWidth: 0 }), 'utf8');
}

export function setPosition(root: string, itemType: string, id: string, point: Point): void {
  const layout = readLayout(root, itemType);
  layout[id] = point;
  writeLayout(root, itemType, layout);
}

export function forgetPosition(root: string, itemType: string, id: string): void {
  const layout = readLayout(root, itemType);
  if (!(id in layout)) return;
  delete layout[id];
  writeLayout(root, itemType, layout);
}
