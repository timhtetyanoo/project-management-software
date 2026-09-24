/** A reference from one item's prose to another, written as the artifact and
 *  the item's tag: `@stakeholder.skp`. The tag is the author's own name for
 *  the item, so a reference reads as what it means rather than as a number,
 *  and the artifact in front says where to look — tags are unique within an
 *  artifact, not across them.
 *
 *  Unlike a trace link, a reference says nothing about coverage: it is a
 *  mention, and the graph never sees it. */

import type { Item } from './types.ts';

export const REF_PATTERN = /@([a-z][a-z0-9_]*)\.([A-Za-z0-9][A-Za-z0-9_]*)/g;

export interface Ref { artifact: string; tag: string }

/** How a reference to an item is written. */
export function refOf(item: Item): string {
  return `@${item.artifact}.${item.tag}`;
}

/** The item a reference names, if there is one. */
export function resolveRef(items: Item[], ref: Ref): Item | undefined {
  return items.find((i) => i.artifact === ref.artifact && i.tag.toLowerCase() === ref.tag.toLowerCase());
}

export type Piece = { text: string } | { ref: Ref; raw: string };

/** Prose cut into plain text and the references in it, in order. */
export function splitRefs(text: string): Piece[] {
  const out: Piece[] = [];
  let at = 0;
  for (const m of text.matchAll(REF_PATTERN)) {
    if (m.index > at) out.push({ text: text.slice(at, m.index) });
    out.push({ ref: { artifact: m[1], tag: m[2] }, raw: m[0] });
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push({ text: text.slice(at) });
  return out;
}

/** Every reference in some prose, in order, without the text around them. */
export function refsIn(text: string): Ref[] {
  return splitRefs(text).flatMap((p) => ('ref' in p ? [p.ref] : []));
}
