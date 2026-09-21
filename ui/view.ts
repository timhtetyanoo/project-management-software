import type { DiagramViewRef, Item } from '../src/core/types.ts';

/** What the diagram is showing: the items in it, or `null` for everything —
 *  what Default shows and what Clear filter goes back to. A line is drawn
 *  whenever both its ends are shown, so there is no list of relations.
 *  `name` is the saved view on screen, or empty. */
export interface DiagramFilter {
  name: string;
  items: string[] | null;
}

export const NO_FILTER: DiagramFilter = { name: '', items: null };

/** The items a filter actually puts on screen, against what exists now.
 *  Entries naming something since deleted simply fall out — which is also
 *  what a saved view is cut down to the next time it is saved. */
export function resolveFilter(filter: DiagramFilter, all: Item[]): Set<string> {
  if (filter.items === null) return new Set(all.map((i) => i.id));
  const exists = new Set(all.map((i) => i.id));
  return new Set(filter.items.filter((id) => exists.has(id)));
}

export function filterFromView(view: DiagramViewRef): DiagramFilter {
  return { name: view.name, items: [...view.items] };
}

export const sameSet = (a: Set<string>, b: Set<string>) =>
  a.size === b.size && [...a].every((x) => b.has(x));
