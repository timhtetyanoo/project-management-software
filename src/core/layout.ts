import { parse as parseYaml, stringify } from 'yaml';
import type { Schema } from './types.ts';
import { APP_DIR } from './app.ts';
import type { Files } from './files.ts';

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

/** One layout file per artifact that has a diagram:
 *  `.pma/layouts/concept.yaml`, `.pma/layouts/component.yaml`, and so on.
 *
 *  Named for the type rather than a single `layout.yaml`, because a workspace will
 *  have more than one diagram as more types gain canvases. The directory also
 *  leaves room for several diagrams of the same type later
 *  (`.pma/layouts/concept/<name>.yaml`) without moving what is already there. */
export const LAYOUTS_DIR = `${APP_DIR}/layouts`;

export function layoutPath(artifact: string): string {
  return `${LAYOUTS_DIR}/${artifact}.yaml`;
}

export async function readLayout(files: Files, artifact: string): Promise<Layout> {
  const text = await files.read(layoutPath(artifact));
  if (text === null) return {};
  try {
    const raw = (parseYaml(text) ?? {}) as Record<string, unknown>;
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
    // A malformed layout is not worth failing a workspace load over: the diagram
    // falls back to an arranged grid.
    return {};
  }
}

/** Every diagram's layout, keyed by artifact. */
export async function readLayouts(files: Files, schema: Schema): Promise<Record<string, Layout>> {
  const out: Record<string, Layout> = {};
  for (const type of Object.values(schema.artifacts)) {
    if (type.diagram) out[type.key] = await readLayout(files, type.key);
  }
  return out;
}

export async function writeLayout(files: Files, artifact: string, layout: Layout): Promise<void> {
  const nodes = Object.fromEntries(
    Object.entries(layout)
      .filter(([, b]) => b && Number.isFinite(b.x) && Number.isFinite(b.y))
      // By number, so C-2 comes before C-10 and a move is a small diff.
      .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
      .map(([id, b]) => {
        const box: NodeBox = { x: Math.round(b.x), y: Math.round(b.y) };
        if (Number.isFinite(b.w)) box.w = Math.round(b.w!);
        if (Number.isFinite(b.h)) box.h = Math.round(b.h!);
        return [id, box];
      }),
  );
  await files.write(layoutPath(artifact), stringify({ nodes }, { lineWidth: 0 }));
}

/** Merge a change into one node. Size is left alone unless given, so moving a
 *  resized box does not reset it to its natural size. */
export async function setNode(files: Files, artifact: string, id: string, box: Partial<NodeBox>): Promise<void> {
  const layout = await readLayout(files, artifact);
  const current = layout[id] ?? { x: 0, y: 0 };
  layout[id] = {
    ...current,
    ...(Number.isFinite(box.x) ? { x: box.x! } : {}),
    ...(Number.isFinite(box.y) ? { y: box.y! } : {}),
    ...(Number.isFinite(box.w) ? { w: box.w! } : {}),
    ...(Number.isFinite(box.h) ? { h: box.h! } : {}),
  };
  await writeLayout(files, artifact, layout);
}

/** Move many nodes at once, in one write — an arrangement is one change, and
 *  undoing it should be one step. Sizes are kept: only positions move. */
export async function setNodes(files: Files, artifact: string, boxes: Record<string, { x: number; y: number }>): Promise<void> {
  const layout = await readLayout(files, artifact);
  for (const [id, box] of Object.entries(boxes)) {
    if (!Number.isFinite(box.x) || !Number.isFinite(box.y)) continue;
    layout[id] = { ...(layout[id] ?? { x: 0, y: 0 }), x: box.x, y: box.y };
  }
  await writeLayout(files, artifact, layout);
}

export async function forgetNode(files: Files, artifact: string, id: string): Promise<void> {
  const layout = await readLayout(files, artifact);
  if (!(id in layout)) return;
  delete layout[id];
  await writeLayout(files, artifact, layout);
}
