import type { Item, TreeDef } from './types.ts';

/** An artifact whose items nest inside one another — a work breakdown. The
 *  parent is written on the child, in the child's own yaml block:
 *
 *      ## Survey the chamber
 *
 *      ```yaml
 *      id: A-2
 *      parent: A-1
 *      ```
 *
 *  Which is what separates it from the other two kinds of link. A relation
 *  belongs to neither of its ends — "gate is related to sill" is no more
 *  Gate's than Sill's — so it lives in a list beside the items. A parent is
 *  the child's own fact: it is the child that was broken out of something, and
 *  the child that can say so in one line. And it is not a trace link, which
 *  runs between artifacts and asks what covers what; nothing covers anything
 *  here, it is one shape made of items. */

/** What an item says its parent is, if it says anything. */
export function parentOf(item: Item, tree: TreeDef): string | undefined {
  return item.links.find((l) => l.role === tree.role)?.to;
}

/** The items directly under one, in the order they sit in the module. */
export function childrenOf(id: string, items: Item[], tree: TreeDef): Item[] {
  return items.filter((i) => parentOf(i, tree) === id);
}

/** Everything under an item, however deep, and the item itself. */
export function branchOf(id: string, items: Item[], tree: TreeDef): Item[] {
  const out: Item[] = [];
  const walk = (at: string) => {
    const item = items.find((i) => i.id === at);
    if (item) out.push(item);
    for (const child of childrenOf(at, items, tree)) walk(child.id);
  };
  walk(id);
  return out;
}

/** The items in reading order — each root in file order, each followed by what
 *  is under it — with how deep each one sits.
 *
 *  An item whose parent is missing, or part of a loop, is read as a root. A
 *  file can say anything; the shape it describes still has to be drawable, and
 *  an item that fell out of the tree is better on the top line than gone. */
export function treeOrder(items: Item[], tree: TreeDef): { item: Item; depth: number }[] {
  const byId = new Map(items.map((i) => [i.id, i]));
  const out: { item: Item; depth: number }[] = [];
  const seen = new Set<string>();

  const walk = (item: Item, depth: number) => {
    if (seen.has(item.id)) return;
    seen.add(item.id);
    out.push({ item, depth });
    for (const child of childrenOf(item.id, items, tree)) walk(child, depth + 1);
  };

  for (const item of items) {
    const parent = parentOf(item, tree);
    if (!parent || !byId.has(parent) || loops(item.id, items, tree)) walk(item, 0);
  }
  // Anything a loop kept out of the walk still belongs on the page.
  for (const item of items) if (!seen.has(item.id)) walk(item, 0);
  return out;
}

/** Whether following an item's parents comes back round to it. */
export function loops(id: string, items: Item[], tree: TreeDef): boolean {
  const byId = new Map(items.map((i) => [i.id, i]));
  const seen = new Set<string>([id]);
  let at = byId.get(id);
  while (at) {
    const next = parentOf(at, tree);
    if (!next) return false;
    if (seen.has(next)) return true;
    seen.add(next);
    at = byId.get(next);
  }
  return false;
}

/** Whether an item may be put under another: not itself, and not under
 *  anything it already holds. Asked before offering the choice, so a loop is
 *  never made rather than reported afterwards. */
export function canNest(child: string, under: string, items: Item[], tree: TreeDef): boolean {
  if (child === under) return false;
  return !branchOf(child, items, tree).some((i) => i.id === under);
}
