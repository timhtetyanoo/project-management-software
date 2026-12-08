import type { Item, Workspace, Schema } from './types.ts';
import { isStandalone } from './types.ts';

// ---------------------------------------------------------------------------
// The traceability graph: who traces to whom, both ways, as the trace links
// say. Built from the definitions' trace links and nothing else, so it names
// no artifact. Pure and browser-safe: computed on demand, never stored.
//
// A trace link runs from the downstream item to the upstream one — a
// requirement names the needs it meets — so "up" follows links and "down"
// follows them backwards.
// ---------------------------------------------------------------------------

export interface TraceGraph {
  /** Item id → the items it traces to. */
  up: Map<string, string[]>;
  /** Item id → the items that trace to it. */
  down: Map<string, string[]>;
  byId: Map<string, Item>;
}

export function traceGraph(workspace: Workspace): TraceGraph {
  const up = new Map<string, string[]>();
  const down = new Map<string, string[]>();
  const byId = new Map(workspace.items.map((i) => [i.id, i]));
  const add = (map: Map<string, string[]>, from: string, to: string) => {
    const list = map.get(from) ?? [];
    if (!list.includes(to)) list.push(to);
    map.set(from, list);
  };
  for (const item of workspace.items) {
    for (const link of item.links) {
      if (!workspace.schema.traceLinks[link.role] || !byId.has(link.to)) continue;
      add(up, item.id, link.to);
      add(down, link.to, item.id);
    }
  }
  return { up, down, byId };
}

function closure(start: string, next: Map<string, string[]>): Set<string> {
  const seen = new Set<string>();
  const stack = [...(next.get(start) ?? [])];
  while (stack.length) {
    const id = stack.pop()!;
    if (seen.has(id)) continue;
    seen.add(id);
    stack.push(...(next.get(id) ?? []));
  }
  return seen;
}

/** Everything upstream of an item, transitively. */
export const upstream = (g: TraceGraph, id: string) => closure(id, g.up);
/** Everything downstream of an item, transitively. */
export const downstream = (g: TraceGraph, id: string) => closure(id, g.down);

/** An item's trace chain: itself, all it traces to, and all that traces to it.
 *  Not its siblings — two requirements meeting the same need are each in the
 *  need's chain, not in each other's. */
export function chainOf(g: TraceGraph, id: string): Set<string> {
  return new Set([id, ...upstream(g, id), ...downstream(g, id)]);
}

/** A line to draw between two shown columns. `indirect` when it only exists
 *  through a hidden column — a need to a test while requirements are hidden. */
export interface TraceEdge { from: string; to: string; indirect: boolean }

/** The lines between items of the shown artifacts, upstream to downstream.
 *  From each shown item the walk goes downstream; a shown item ends it with a
 *  line, and a hidden one is walked through, so the line that comes out the
 *  other side bridges the hidden column rather than vanishing with it. */
export function traceEdges(g: TraceGraph, shown: ReadonlySet<string>): TraceEdge[] {
  const isShown = (id: string) => shown.has(g.byId.get(id)?.artifact ?? '');
  const edges: TraceEdge[] = [];
  const seen = new Set<string>();
  const walk = (origin: string, at: string, hidden: boolean, visited: Set<string>) => {
    for (const next of g.down.get(at) ?? []) {
      if (isShown(next)) {
        const key = `${origin}|${next}`;
        if (!seen.has(key)) { seen.add(key); edges.push({ from: origin, to: next, indirect: hidden }); }
      } else if (!visited.has(next)) {
        visited.add(next);
        walk(origin, next, true, visited);
      }
    }
  };
  for (const id of g.byId.keys()) if (isShown(id)) walk(id, id, false, new Set());
  return edges;
}

/** How the chain is laid out, from the trace links alone. Each artifact sits
 *  one column right of the furthest artifact it traces to, counting from the
 *  scope artifact at the root; artifacts equally far along share a column, so
 *  the chain can branch — tests and concerns both sit one step past
 *  requirements. The scope artifact itself is the view's filter, not a column.
 *  Artifacts in a column keep the order the definitions declare them. */
export function traceLayout(schema: Schema): string[][] {
  const root = schema.traceability.scope;
  const upstreamOf = new Map<string, string[]>();
  for (const link of Object.values(schema.traceLinks)) {
    // A link that is a reference rather than a derivation is no part of the
    // chain: it still shows on both items' pages, and traceability is about
    // what came from what.
    if (link.chain === false) continue;
    for (const from of link.from) {
      upstreamOf.set(from, [...(upstreamOf.get(from) ?? []), ...link.to]);
    }
  }
  const depth = new Map<string, number>([[root, 0]]);
  const depthOf = (artifact: string, seen = new Set<string>()): number | null => {
    if (depth.has(artifact)) return depth.get(artifact)!;
    if (seen.has(artifact)) return null;
    seen.add(artifact);
    const ups = (upstreamOf.get(artifact) ?? []).map((u) => depthOf(u, seen)).filter((d): d is number => d !== null);
    if (ups.length === 0) return null;
    const d = 1 + Math.max(...ups);
    depth.set(artifact, d);
    return d;
  };
  const columns: string[][] = [];
  for (const key of Object.keys(schema.artifacts)) {
    const d = depthOf(key);
    if (!d) continue; // the root, or not in the chain
    (columns[d - 1] ??= []).push(key);
  }
  return columns.filter(Boolean);
}

/** Every artifact in the chain, the root included. */
export function chainArtifacts(schema: Schema): Set<string> {
  return new Set([schema.traceability.scope, ...traceLayout(schema).flat()]);
}

/** What an item is missing from below: each artifact whose trace link to this
 *  item's artifact `covers`, and of which nothing traces to it — a need no
 *  requirement meets, a concern no decision addresses.
 *
 *  A kind that stands alone takes no part in coverage, either way round:
 *  nothing is asked to cover it, and it covers nothing. A constraint may name
 *  the need it came from, and that need still wants a requirement — being
 *  limited by something is not the same as being met by it. */
export function coverageGaps(workspace: Workspace, g: TraceGraph, item: Item): string[] {
  const gaps: string[] = [];
  if (isStandalone(workspace.schema.artifacts[item.artifact], item.kind)) return gaps;
  for (const link of Object.values(workspace.schema.traceLinks)) {
    if (!link.covers || !link.to.includes(item.artifact)) continue;
    for (const from of link.from) {
      const covered = (g.down.get(item.id) ?? []).some((d) => {
        const below = g.byId.get(d);
        return below?.artifact === from && !isStandalone(workspace.schema.artifacts[from], below.kind);
      });
      if (!covered && !gaps.includes(from)) gaps.push(from);
    }
  }
  return gaps;
}
