import type { DiagramViewRef, Item, Project } from '../src/core/types.ts';

/** What the diagram is showing. `items` and `relations` are the explicit lists
 *  a view holds; `null` means everything, which is what Default shows and what
 *  Show all goes back to. `name` is the saved view on screen, or empty. */
export interface DiagramFilter {
  name: string;
  items: string[] | null;
  relations: string[] | null;
}

export const NO_FILTER: DiagramFilter = { name: '', items: null, relations: null };

/** A relation as one comparable string. Ids and role keys never contain a `|`. */
export const relKey = (from: string, role: string, to: string) => `${from}|${role}|${to}`;

export const parseKey = (key: string) => {
  const [from, relation, to] = key.split('|');
  return { from, relation, to };
};

/** Every relation among these items, as keys: each link whose role is a
 *  relation drawn on this artifact's diagram and whose far end is one of them. */
export function relationsAmong(project: Project, artifact: string, items: Item[]): string[] {
  const here = new Set(items.map((i) => i.id));
  const out: string[] = [];
  for (const item of items) {
    for (const link of item.links) {
      if (link.where !== 'yaml' || !here.has(link.to)) continue;
      if (project.schema.relations[link.role]?.on !== artifact) continue;
      out.push(relKey(item.id, link.role, link.to));
    }
  }
  return out;
}

/** What a filter actually puts on screen, against what exists now. Entries
 *  naming something since deleted simply fall out — which is also what a
 *  saved view is cut down to the next time it is saved. */
export function resolveFilter(
  filter: DiagramFilter, project: Project, artifact: string, all: Item[],
): { items: Set<string>; relations: Set<string> } {
  const items = new Set(filter.items === null
    ? all.map((i) => i.id)
    : filter.items.filter((id) => all.some((i) => i.id === id)));
  const possible = relationsAmong(project, artifact, all.filter((i) => items.has(i.id)));
  const relations = new Set(filter.relations === null
    ? possible
    : possible.filter((k) => filter.relations!.includes(k)));
  return { items, relations };
}

export function filterFromView(view: DiagramViewRef): DiagramFilter {
  return {
    name: view.name,
    items: [...view.items],
    relations: view.relations.map((r) => relKey(r.from, r.relation, r.to)),
  };
}

export const sameSet = (a: Set<string>, b: Set<string>) =>
  a.size === b.size && [...a].every((x) => b.has(x));
