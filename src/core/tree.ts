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

/** One line of a tree as it is read: the item, how deep it sits, whether
 *  anything is under it — which is what decides whether it can be folded — and
 *  its number in the breakdown.
 *
 *  That number says where the item sits: `1`, `1.1`, `1.1.1`. It is not the
 *  item's id and never could be. An id is identity — it is what a link, a
 *  layout and a saved view point at, and it is promised never to change — while
 *  this changes the moment anything is moved or anything above it is deleted.
 *  One says *which* item; the other says *where it is this morning*. */
export interface TreeRow { item: Item; depth: number; parent: boolean; number: string }

/** The items in reading order — each root in file order, each followed by what
 *  is under it — with how deep each one sits. What is under a folded item is
 *  left out; the folded item itself still shows, and still says it is one.
 *
 *  An item whose parent is missing, or part of a loop, is read as a root. A
 *  file can say anything; the shape it describes still has to be drawable, and
 *  an item that fell out of the tree is better on the top line than gone. */
export function treeOrder(items: Item[], tree: TreeDef, folded?: ReadonlySet<string>): TreeRow[] {
  const byId = new Map(items.map((i) => [i.id, i]));
  const out: TreeRow[] = [];
  const seen = new Set<string>();

  // Counted per parent, so a folded branch leaves its siblings' numbers alone.
  const walk = (item: Item, depth: number, number: string) => {
    if (seen.has(item.id)) return;
    seen.add(item.id);
    const under = childrenOf(item.id, items, tree);
    out.push({ item, depth, parent: under.length > 0, number });
    if (folded?.has(item.id)) {
      // Out of the reading, but still read, so a loop below cannot bring one
      // of them back round as a root.
      for (const child of under) for (const i of branchOf(child.id, items, tree)) seen.add(i.id);
      return;
    }
    under.forEach((child, at) => walk(child, depth + 1, `${number}.${at + 1}`));
  };

  let top = 0;
  for (const item of items) {
    const parent = parentOf(item, tree);
    if (!parent || !byId.has(parent) || loops(item.id, items, tree)) walk(item, 0, String(++top));
  }
  // Anything a loop kept out of the walk still belongs on the page.
  for (const item of items) if (!seen.has(item.id)) walk(item, 0, String(++top));
  return out;
}

/** The items at the top level: everything not inside anything, in file order.
 *  An item whose parent is missing is one of them, the same way the reading
 *  puts it on the top line. */
export function rootsIn(items: Item[], tree: TreeDef): Item[] {
  return items.filter((i) => {
    const up = parentOf(i, tree);
    return !up || !items.some((x) => x.id === up);
  });
}

/** Every item that has something under it: what Collapse all folds. */
export function parentsIn(items: Item[], tree: TreeDef): string[] {
  return items.filter((i) => childrenOf(i.id, items, tree).length > 0).map((i) => i.id);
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

/** How many levels sit above an item, counting itself: a top-level item is on
 *  level 1, something inside one is on level 2. An item whose parent is
 *  missing, or part of a loop, is on level 1, the same way the reading puts it
 *  on the top line. */
export function levelOf(id: string, items: Item[], tree: TreeDef): number {
  const byId = new Map(items.map((i) => [i.id, i]));
  let level = 1;
  let at = byId.get(id);
  const seen = new Set<string>([id]);
  while (at) {
    const up = parentOf(at, tree);
    if (!up || !byId.has(up) || seen.has(up)) return level;
    seen.add(up);
    level += 1;
    at = byId.get(up);
  }
  return level;
}

/** How many levels an item's own branch runs to, counting itself: a leaf is
 *  1, something with children under it is 2. What has to fit, when a branch is
 *  carried somewhere else. */
export function heightOf(id: string, items: Item[], tree: TreeDef): number {
  const under = childrenOf(id, items, tree);
  if (under.length === 0) return 1;
  return 1 + Math.max(...under.map((c) => heightOf(c.id, items, tree)));
}

/** Whether anything may be put inside an item at all: no, once it is on the
 *  last level the breakdown has. Asked where a child would be offered — the
 *  **+** on a row, a parent to pick for a new item — so the offer is simply
 *  not there, rather than there and refused. */
export function canHold(id: string, items: Item[], tree: TreeDef): boolean {
  return tree.depth === undefined || levelOf(id, items, tree) < tree.depth;
}

/** Why an item may not be put under another, or null where it may: not
 *  itself, not under anything it already holds, and not where the two
 *  together would run deeper than the breakdown goes — a branch three deep
 *  does not fit on the second level of two.
 *
 *  The rule and the reason are one thing, so the views that decline to offer a
 *  nesting and the edit that refuses one cannot come to different answers, or
 *  give the same answer different words. */
export function nestRefusal(child: string, under: string, items: Item[], tree: TreeDef): string | null {
  if (child === under) return `"${child}" cannot be part of itself.`;
  if (branchOf(child, items, tree).some((i) => i.id === under)) {
    return `"${child}" cannot be part of "${under}": it already holds it.`;
  }
  if (tree.depth !== undefined
    && levelOf(under, items, tree) + heightOf(child, items, tree) > tree.depth) {
    return `"${child}" cannot be part of "${under}": a breakdown goes ${tree.depth} levels deep.`;
  }
  return null;
}

/** Whether an item may be put under another. Asked before offering the
 *  choice, so a shape the plan does not allow is never made rather than
 *  reported afterwards. */
export function canNest(child: string, under: string, items: Item[], tree: TreeDef): boolean {
  return nestRefusal(child, under, items, tree) === null;
}
