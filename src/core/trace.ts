import type { Item, Project } from './types.ts';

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

export function traceGraph(project: Project): TraceGraph {
  const up = new Map<string, string[]>();
  const down = new Map<string, string[]>();
  const byId = new Map(project.items.map((i) => [i.id, i]));
  const add = (map: Map<string, string[]>, from: string, to: string) => {
    const list = map.get(from) ?? [];
    if (!list.includes(to)) list.push(to);
    map.set(from, list);
  };
  for (const item of project.items) {
    for (const link of item.links) {
      if (!project.schema.traceLinks[link.role] || !byId.has(link.to)) continue;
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

/** Whether anything of the given artifact traces to this item — a need no
 *  requirement meets, a requirement no test verifies. */
export function coveredBy(g: TraceGraph, id: string, artifact: string): boolean {
  return (g.down.get(id) ?? []).some((d) => g.byId.get(d)?.artifact === artifact);
}
