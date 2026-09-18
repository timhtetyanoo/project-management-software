import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { parse as parseYaml, stringify } from 'yaml';

/** Where a diagram node sits on the canvas, in canvas pixels. */
export interface Point { x: number; y: number }
export type Layout = Record<string, Point>;

/** Diagram positions live in `.pmt/layout.yaml`, not in the modules.
 *
 *  They are project data — you want a diagram you arranged to come back, and to
 *  travel with the repo — but they are not part of the model: an item means the
 *  same thing wherever it sits. Keeping them out of the yaml blocks also keeps
 *  them from showing up as attributes, and so as table columns. */
export const LAYOUT_PATH = join('.pmt', 'layout.yaml');

export function readLayout(root: string): Layout {
  const file = join(root, LAYOUT_PATH);
  if (!existsSync(file)) return {};
  try {
    const raw = (parseYaml(readFileSync(file, 'utf8')) ?? {}) as Record<string, unknown>;
    const out: Layout = {};
    for (const [id, value] of Object.entries(raw.positions ?? raw)) {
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

export function writeLayout(root: string, layout: Layout): void {
  const file = join(root, LAYOUT_PATH);
  mkdirSync(dirname(file), { recursive: true });
  const ordered = Object.fromEntries(
    Object.entries(layout)
      .filter(([, p]) => p && Number.isFinite(p.x) && Number.isFinite(p.y))
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([id, p]) => [id, { x: Math.round(p.x), y: Math.round(p.y) }]),
  );
  writeFileSync(file, stringify({ positions: ordered }, { lineWidth: 0 }), 'utf8');
}

export function setPosition(root: string, id: string, point: Point): Layout {
  const layout = readLayout(root);
  layout[id] = point;
  writeLayout(root, layout);
  return layout;
}

export function forgetPosition(root: string, id: string): void {
  const layout = readLayout(root);
  if (!(id in layout)) return;
  delete layout[id];
  writeLayout(root, layout);
}
