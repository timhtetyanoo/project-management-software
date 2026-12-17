import type { Notation } from './types.ts';

// ---------------------------------------------------------------------------
// Automatic arrangement of a diagram: a mixed-upward Sugiyama layout, the
// standard treatment for diagrams that mix hierarchy with associations, ported
// from Throughline's concept model.
//
//   Sugiyama, Tagawa, Toda (1981) — layer, reduce crossings, assign coordinates.
//   Seemann (1997) — UML class diagrams: directed hierarchy versus undirected
//     associations, which may share a layer.
//   Gansner et al., "dot" (1993) — barycentre ordering, adjacent transposition,
//     parent/child straightening.
//
// Which relations are hierarchy is read from how UML draws them, not from their
// names: a generalization puts the general concept above the special one, and
// an aggregation or composition puts the whole above its part. Associations and
// dependencies pull concepts together without forcing a layer.
//
// Pure: boxes and lines in, positions out. Real box sizes are respected, since
// boxes here grow with their text and can be resized.
// ---------------------------------------------------------------------------

export interface LayoutBox { id: string; w: number; h: number }
export interface LayoutLine { from: string; to: string; notation: Notation }
export type Placement = Record<string, { x: number; y: number }>;

/** Room beside a box for lines that pass it, and for multiplicities. */
const H_GAP = 60;
/** Room between layers for markers and multiplicities at the line ends, and
 *  for the lanes lines turn in when several cross the same gap. */
const V_GAP = 120;
/** Air between unconnected groups. */
const GROUP_GAP = 120;
const SWEEPS = 12;
const TRANSPOSE_PASSES = 8;

const byName = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });

/** The downward edge a line implies, top to bottom, or null if it is not
 *  hierarchy. */
function downward(l: LayoutLine): { from: string; to: string } | null {
  if (l.notation === 'generalization') return { from: l.to, to: l.from };
  if (l.notation === 'aggregation' || l.notation === 'composition') return { from: l.from, to: l.to };
  return null;
}

function neighbours(ids: string[], lines: LayoutLine[]): Map<string, string[]> {
  const sets = new Map(ids.map((id) => [id, new Set<string>()]));
  for (const l of lines) {
    if (!sets.has(l.from) || !sets.has(l.to) || l.from === l.to) continue;
    sets.get(l.from)!.add(l.to);
    sets.get(l.to)!.add(l.from);
  }
  return new Map([...sets].map(([id, s]) => [id, [...s].sort(byName)]));
}

function groups(ids: string[], adj: Map<string, string[]>): string[][] {
  const left = new Set(ids);
  const out: string[][] = [];
  for (const start of [...ids].sort(byName)) {
    if (!left.has(start)) continue;
    const stack = [start];
    left.delete(start);
    const group: string[] = [];
    while (stack.length) {
      const id = stack.pop()!;
      group.push(id);
      for (const n of adj.get(id) ?? []) if (left.delete(n)) stack.push(n);
    }
    out.push(group.sort(byName));
  }
  return out;
}

/** Drop back-edges so the hierarchy is acyclic. */
function acyclic(ids: string[], edges: { from: string; to: string }[]): { from: string; to: string }[] {
  const out = new Map<string, { from: string; to: string }[]>();
  for (const e of edges) (out.get(e.from) ?? out.set(e.from, []).get(e.from)!).push(e);
  const state = new Map<string, 0 | 1 | 2>(ids.map((id) => [id, 0]));
  const kept: { from: string; to: string }[] = [];
  const visit = (id: string) => {
    state.set(id, 1);
    for (const e of out.get(id) ?? []) {
      const s = state.get(e.to) ?? 0;
      if (s === 1) continue; // back-edge
      kept.push(e);
      if (s === 0) visit(e.to);
    }
    state.set(id, 2);
  };
  for (const id of [...ids].sort(byName)) if (state.get(id) === 0) visit(id);
  return kept;
}

/** Longest path: sources on layer 0, each node one below its deepest parent. */
function rankOf(ids: string[], dag: { from: string; to: string }[]): Map<string, number> {
  const parents = new Map(ids.map((id) => [id, [] as string[]]));
  for (const e of dag) parents.get(e.to)!.push(e.from);
  const rank = new Map<string, number>();
  const walk = (id: string, seen = new Set<string>()): number => {
    if (rank.has(id)) return rank.get(id)!;
    if (seen.has(id)) return 0;
    seen.add(id);
    const ps = parents.get(id) ?? [];
    const r = ps.length === 0 ? 0 : 1 + Math.max(...ps.map((p) => walk(p, seen)));
    rank.set(id, r);
    return r;
  };
  for (const id of ids) walk(id);
  return rank;
}

/** A concept with only associations moves to the median layer of its
 *  neighbours, so related concepts sit together. */
function pullAssociations(ids: string[], rank: Map<string, number>, inHierarchy: Set<string>, adj: Map<string, string[]>): void {
  const loose = ids.filter((id) => !inHierarchy.has(id));
  for (let pass = 0; pass < 6; pass++) {
    let changed = false;
    for (const id of loose) {
      const rs = (adj.get(id) ?? []).map((n) => rank.get(n)!).sort((a, b) => a - b);
      if (rs.length === 0) continue;
      const mid = rs[Math.floor((rs.length - 1) / 2)];
      if (rank.get(id) !== mid) { rank.set(id, mid); changed = true; }
    }
    if (!changed) break;
  }
}

function crossings(layers: string[][], lines: LayoutLine[]): number {
  const where = new Map<string, [number, number]>();
  layers.forEach((layer, r) => layer.forEach((id, i) => where.set(id, [r, i])));
  const between = new Map<string, [number, number][]>();
  const within = new Map<number, [number, number][]>();
  for (const l of lines) {
    const a = where.get(l.from);
    const b = where.get(l.to);
    if (!a || !b) continue;
    if (a[0] === b[0]) {
      (within.get(a[0]) ?? within.set(a[0], []).get(a[0])!).push(a[1] < b[1] ? [a[1], b[1]] : [b[1], a[1]]);
    } else {
      const [top, bottom] = a[0] < b[0] ? [a, b] : [b, a];
      const key = `${top[0]}|${bottom[0]}`;
      (between.get(key) ?? between.set(key, []).get(key)!).push([top[1], bottom[1]]);
    }
  }
  let c = 0;
  for (const segs of between.values()) {
    for (let i = 0; i < segs.length; i++) {
      for (let j = i + 1; j < segs.length; j++) {
        if ((segs[i][0] - segs[j][0]) * (segs[i][1] - segs[j][1]) < 0) c++;
      }
    }
  }
  for (const segs of within.values()) {
    for (let i = 0; i < segs.length; i++) {
      for (let j = i + 1; j < segs.length; j++) {
        const [a, b] = segs[i];
        const [p, q] = segs[j];
        if (a === p || a === q || b === p || b === q) continue;
        if ((a < p && p < b && b < q) || (p < a && a < q && q < b)) c++;
      }
    }
  }
  return c;
}

function orderLayers(layers: string[][], adj: Map<string, string[]>, lines: LayoutLine[]): void {
  const pos = new Map<string, number>();
  const refresh = () => { pos.clear(); for (const layer of layers) layer.forEach((id, i) => pos.set(id, i)); };
  const byBarycentre = (layer: string[]) => layer
    .map((id, i) => {
      const ps = (adj.get(id) ?? []).map((n) => pos.get(n)).filter((p): p is number => p !== undefined);
      return { id, i, bc: ps.length ? ps.reduce((s, p) => s + p, 0) / ps.length : i };
    })
    .sort((a, b) => a.bc - b.bc || a.i - b.i)
    .map((d) => d.id);

  refresh();
  for (let sweep = 0; sweep < SWEEPS; sweep++) {
    const down = sweep % 2 === 0;
    const rows = layers.map((_, r) => r);
    for (const r of down ? rows.slice(1) : rows.slice(0, -1).reverse()) {
      layers[r] = byBarycentre(layers[r]);
      layers[r].forEach((id, i) => pos.set(id, i));
    }
    // Swap neighbours while it removes crossings.
    for (let pass = 0; pass < TRANSPOSE_PASSES; pass++) {
      let better = false;
      for (const layer of layers) {
        for (let i = 0; i < layer.length - 1; i++) {
          const before = crossings(layers, lines);
          [layer[i], layer[i + 1]] = [layer[i + 1], layer[i]];
          if (crossings(layers, lines) < before) better = true;
          else [layer[i], layer[i + 1]] = [layer[i + 1], layer[i]];
        }
      }
      if (!better) break;
    }
    refresh();
  }
}

/** Nearest positions to `desired` (box centres) that keep boxes `H_GAP` apart. */
function fit(order: string[], desired: number[], width: Map<string, number>): number[] {
  const sep = (i: number, j: number) => (width.get(order[i])! + width.get(order[j])!) / 2 + H_GAP;
  const x = [...desired];
  for (let i = 1; i < order.length; i++) x[i] = Math.max(desired[i], x[i - 1] + sep(i - 1, i));
  for (let i = order.length - 2; i >= 0; i--) {
    const hi = x[i + 1] - sep(i, i + 1);
    const lo = i === 0 ? -Infinity : x[i - 1] + sep(i - 1, i);
    x[i] = Math.min(Math.max(desired[i], lo), hi);
  }
  return x;
}

function placeGroup(ids: string[], lines: LayoutLine[], size: Map<string, LayoutBox>): Placement {
  const adj = neighbours(ids, lines);
  const inHierarchy = new Set<string>();
  const hierarchy: { from: string; to: string }[] = [];
  for (const l of lines) {
    const d = downward(l);
    if (!d || d.from === d.to) continue;
    hierarchy.push(d);
    inHierarchy.add(d.from);
    inHierarchy.add(d.to);
  }
  const dag = acyclic(ids, hierarchy);
  const rank = rankOf(ids, dag);
  pullAssociations(ids, rank, inHierarchy, adj);

  const depth = Math.max(0, ...ids.map((id) => rank.get(id)!));
  const layers: string[][] = Array.from({ length: depth + 1 }, () => []);
  for (const id of [...ids].sort(byName)) layers[rank.get(id)!].push(id);
  orderLayers(layers, adj, lines);

  const width = new Map(ids.map((id) => [id, size.get(id)!.w]));
  const children = new Map(ids.map((id) => [id, [] as string[]]));
  const parents = new Map(ids.map((id) => [id, [] as string[]]));
  for (const e of dag) { children.get(e.from)!.push(e.to); parents.get(e.to)!.push(e.from); }

  const cx = new Map<string, number>();
  const mean = (list: string[]) => {
    const placed = list.filter((id) => cx.has(id));
    return placed.length ? placed.reduce((s, id) => s + cx.get(id)!, 0) / placed.length : undefined;
  };
  const apply = (order: string[], desired: number[]) =>
    fit(order, desired, width).forEach((x, i) => cx.set(order[i], x));
  const spread = (order: string[]) => {
    let at = 0;
    return order.map((id) => { const c = at + width.get(id)! / 2; at += width.get(id)! + H_GAP; return c; });
  };

  apply(layers[0], spread(layers[0]));
  for (let r = 1; r < layers.length; r++) {
    const fallback = spread(layers[r]);
    apply(layers[r], layers[r].map((id, i) =>
      mean((adj.get(id) ?? []).filter((n) => rank.get(n)! < r)) ?? fallback[i]));
  }
  // Straighten: centre parents over children, then children under parents.
  for (let pass = 0; pass < 2; pass++) {
    for (let r = layers.length - 1; r >= 0; r--) {
      apply(layers[r], layers[r].map((id) => mean(children.get(id)!) ?? cx.get(id)!));
    }
    for (let r = 0; r < layers.length; r++) {
      apply(layers[r], layers[r].map((id) => mean(parents.get(id)!) ?? cx.get(id)!));
    }
  }

  // Layers stack by their tallest box.
  const tops: number[] = [];
  let y = 0;
  for (const layer of layers) {
    tops.push(y);
    y += Math.max(...layer.map((id) => size.get(id)!.h)) + V_GAP;
  }

  const out: Placement = {};
  let minX = Infinity;
  for (const id of ids) minX = Math.min(minX, cx.get(id)! - width.get(id)! / 2);
  for (const id of ids) {
    out[id] = { x: cx.get(id)! - width.get(id)! / 2 - minX, y: tops[rank.get(id)!] };
  }
  return out;
}

/** Arrange boxes and the lines between them, with the top-left of the result
 *  at `origin`. Unconnected groups are laid out on their own and tiled left to
 *  right, wrapping to a new row. */
export function autoLayout(boxes: LayoutBox[], lines: LayoutLine[], origin = { x: 0, y: 0 }): Placement {
  const ids = boxes.map((b) => b.id);
  const size = new Map(boxes.map((b) => [b.id, b]));
  const here = new Set(ids);
  const own = lines.filter((l) => here.has(l.from) && here.has(l.to));

  const laid = groups(ids, neighbours(ids, own)).map((group) => {
    const inGroup = new Set(group);
    const placed = placeGroup(group, own.filter((l) => inGroup.has(l.from) && inGroup.has(l.to)), size);
    let w = 0;
    let h = 0;
    for (const [id, p] of Object.entries(placed)) {
      w = Math.max(w, p.x + size.get(id)!.w);
      h = Math.max(h, p.y + size.get(id)!.h);
    }
    return { placed, w, h };
  });
  // Biggest groups first: the model reads from its main structure outward.
  laid.sort((a, b) => Object.keys(b.placed).length - Object.keys(a.placed).length);

  const wrap = Math.max(4 * (210 + H_GAP), ...laid.map((g) => g.w));
  const out: Placement = {};
  let x = 0;
  let y = 0;
  let rowH = 0;
  for (const g of laid) {
    if (x > 0 && x + g.w > wrap) { x = 0; y += rowH + GROUP_GAP; rowH = 0; }
    for (const [id, p] of Object.entries(g.placed)) out[id] = { x: origin.x + x + p.x, y: origin.y + y + p.y };
    x += g.w + GROUP_GAP;
    rowH = Math.max(rowH, g.h);
  }
  return out;
}
