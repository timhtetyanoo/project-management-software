import { SCHEMA } from './definitions.ts';
import { parseModule, type ParsedModule } from './parse.ts';
import { serializeModule } from './serialize.ts';
import { applies, hasMultiplicity, labelFor, tagProblem } from './types.ts';
import { readWorkspaceFile, writeWorkspaceFile } from './workspacefile.ts';
import { branchOf, canHold, nestRefusal } from './tree.ts';
import { spanRefusal } from './gantt.ts';
import { dayOf } from './days.ts';
import type { Item, Multiplicity, PlanRow, Schema, Link } from './types.ts';
import type { Files } from './files.ts';

const INLINE_LINK = /\[\[([A-Za-z][\w-]*):([\w-]+)\]\]/g;

export interface ItemPatch {
  title?: string;
  /** Empty clears it. */
  tag?: string;
  description?: string;
  attributes?: Record<string, unknown>;
  /** Replaces every yaml-block link. Inline links come from the description. */
  links?: { role: string; to: string }[];
}

interface Loaded {
  schema: Schema;
  modules: Map<string, { path: string; parsed: ParsedModule }>;
}

/** Refuse a span that breaks the chart's rule about parts and wholes.
 *
 *  Read after the edit has been applied to the items in hand but before
 *  anything is written, so the refusal is about what the file would have said
 *  rather than about what was asked for — a move and a re-dating reach it the
 *  same way, and neither has to work out its own consequences first. Nothing
 *  is written when it throws, so the items in hand are simply dropped. */
function holdSpan(loaded: Loaded, artifactKey: string, id: string): void {
  const def = loaded.schema.artifacts[artifactKey];
  const gantt = def?.gantt;
  if (!gantt?.within) return;
  const items = loaded.modules.get(artifactKey)!.parsed.items;
  const item = items.find((i) => i.id === id);
  if (!item) return;
  const from = dayOf(item.attributes[gantt.from]);
  const to = dayOf(item.attributes[gantt.to]);
  const span = from !== null && to !== null
    ? { from: Math.min(from, to), to: Math.max(from, to) }
    : null;
  const refusal = spanRefusal(id, span, items, def.tree, gantt);
  if (refusal) throw new Error(refusal);
}

/** Every module, parsed. An edit reads the whole workspace because an edit may
 *  reach across it — renaming a tag rewrites the prose that named it — and
 *  writes back only what it changed. */
async function loadAll(files: Files): Promise<Loaded> {
  const schema = SCHEMA;
  const modules = new Map<string, { path: string; parsed: ParsedModule }>();
  for (const artifactDef of Object.values(schema.artifacts)) {
    const path = artifactDef.module;
    const parsed = parseModule(await files.read(path) ?? '', artifactDef);
    modules.set(artifactDef.key, { path, parsed });
  }
  return { schema, modules };
}

async function write(files: Files, loaded: Loaded, artifactKey: string): Promise<void> {
  const entry = loaded.modules.get(artifactKey);
  if (!entry) throw new Error(`No module for artifact "${artifactKey}".`);
  await files.write(
    entry.path,
    serializeModule({
      artifact: artifactKey,
      preamble: entry.parsed.preamble,
      items: entry.parsed.items,
      relationsNote: entry.parsed.relationsNote,
      plan: entry.parsed.plan,
      planNote: entry.parsed.planNote,
      schema: loaded.schema,
    }),
  );
}

/** Put an item under another of its own artifact, or under nothing at all.
 *  One write, so one step back — moving something is one thing done, not an
 *  unlinking and a linking that happen to be next to each other. */
export async function setParent(files: Files, id: string, parentId: string): Promise<void> {
  const loaded = await loadAll(files);
  const { artifactKey, index } = find(loaded, id);
  const tree = loaded.schema.artifacts[artifactKey]?.tree;
  if (!tree) throw new Error(`A ${artifactKey} is not part of anything.`);
  const items = loaded.modules.get(artifactKey)!.parsed.items;
  const refusal = parentId ? nestRefusal(id, parentId, items, tree) : null;
  if (refusal) throw new Error(refusal);
  const item = items[index];
  item.links = item.links.filter((l) => !(l.where === 'yaml' && l.role === tree.role));
  if (parentId) item.links.push({ role: tree.role, to: parentId, where: 'yaml' });
  holdSpan(loaded, artifactKey, id);
  await write(files, loaded, artifactKey);
}

/** Put an item somewhere in the breakdown: under `parentId` — empty for the
 *  top level — and directly after `afterId`, empty meaning first of its new
 *  siblings. Where it sits and what it is part of are one question asked once,
 *  because they are answered by one gesture: this line, there.
 *
 *  Everything under it travels with it, as one block, in the order the file
 *  had them. A breakdown is a shape, and a shape moves whole.
 *
 *  One write, so one step back, rather than an unlinking, a linking and a
 *  shuffle that happen to be next to each other. */
export async function placeItem(files: Files, id: string, parentId: string, afterId: string): Promise<void> {
  const loaded = await loadAll(files);
  const { artifactKey } = find(loaded, id);
  const tree = loaded.schema.artifacts[artifactKey]?.tree;
  if (!tree) throw new Error(`A ${artifactKey} keeps the order it was written in.`);
  const entry = loaded.modules.get(artifactKey)!;
  const items = entry.parsed.items;
  const refusal = parentId ? nestRefusal(id, parentId, items, tree) : null;
  if (refusal) throw new Error(refusal);

  const moving = branchOf(id, items, tree);
  const inHand = new Set(moving.map((i) => i.id));
  if (afterId && inHand.has(afterId)) {
    throw new Error(`"${id}" cannot be placed inside itself.`);
  }

  const item = moving[0];
  item.links = item.links.filter((l) => !(l.where === 'yaml' && l.role === tree.role));
  if (parentId) item.links.push({ role: tree.role, to: parentId, where: 'yaml' });

  const rest = items.filter((i) => !inHand.has(i.id));
  // After the whole of what it follows, not just its first line, so a block
  // dropped below a parent lands below everything in it.
  let at = 0;
  if (afterId) {
    const over = branchOf(afterId, rest, tree);
    const last = over[over.length - 1]?.id ?? afterId;
    at = rest.findIndex((i) => i.id === last) + 1;
  } else if (parentId) {
    at = rest.findIndex((i) => i.id === parentId) + 1;
  }
  rest.splice(at, 0, ...moving);
  entry.parsed.items = rest;
  holdSpan(loaded, artifactKey, id);
  await write(files, loaded, artifactKey);
}

/** Put an artifact's plan as it now stands. The page sends the whole table
 *  rather than one row: a row has no identity of its own — two lines of a plan
 *  may say the same thing — so there is nothing to address a single edit to. */
export async function setPlan(files: Files, artifactKey: string, rows: PlanRow[]): Promise<void> {
  const loaded = await loadAll(files);
  const artifactDef = loaded.schema.artifacts[artifactKey];
  if (!artifactDef?.plan) throw new Error(`"${artifactKey}" has no plan.`);
  const entry = loaded.modules.get(artifactKey);
  if (!entry) throw new Error(`No module for artifact "${artifactKey}".`);
  const columns = artifactDef.plan.columns;
  entry.parsed.plan = rows.map((row) => {
    const clean: PlanRow = {};
    for (const column of columns) {
      const value = row[column.key];
      if (value != null && String(value).trim()) clean[column.key] = String(value).trim();
    }
    return clean;
  });
  await write(files, loaded, artifactKey);
}

function find(loaded: Loaded, id: string): { artifactKey: string; index: number } {
  for (const [artifactKey, { parsed }] of loaded.modules) {
    const index = parsed.items.findIndex((i) => i.id === id);
    if (index >= 0) return { artifactKey, index };
  }
  throw new Error(`No item with id "${id}".`);
}

/** Re-read inline links out of a description, so editing prose keeps the graph
 *  in step with what the prose actually says. */
function inlineLinks(description: string): Link[] {
  return [...description.matchAll(INLINE_LINK)].map((m) => ({ role: m[1], to: m[2], where: 'inline' as const }));
}

export async function updateItem(files: Files, id: string, patch: ItemPatch): Promise<void> {
  const loaded = await loadAll(files);
  const { artifactKey, index } = find(loaded, id);
  const item = loaded.modules.get(artifactKey)!.parsed.items[index];

  if (patch.title !== undefined) item.title = patch.title.trim() || item.title;
  /** Modules this edit changes: this item's, and any whose prose named it. */
  const touched = new Set<string>([artifactKey]);

  if (patch.tag !== undefined) {
    const tag = patch.tag.trim();
    const problem = tagProblem(tag, item, [...loaded.modules.values()].flatMap((m) => m.parsed.items));
    if (problem) throw new Error(problem);
    // Prose names an item by its tag, so a rename carries the references with
    // it. Clearing the tag leaves them to be flagged: there is nothing to
    // point them at any more.
    if (item.tag && tag && tag.toLowerCase() !== item.tag.toLowerCase()) {
      const was = new RegExp(`@${item.artifact}\\.${item.tag}(?![A-Za-z0-9_])`, 'gi');
      for (const [key, { parsed }] of loaded.modules) {
        for (const other of parsed.items) {
          const next = other.description.replace(was, `@${item.artifact}.${tag}`);
          if (next !== other.description) { other.description = next; touched.add(key); }
        }
      }
    }
    item.tag = tag;
  }

  if (patch.description !== undefined) item.description = patch.description;
  if (patch.attributes) {
    item.attributes = { ...item.attributes, ...patch.attributes };
    // An emptied field is no field: a derived one goes back to working itself out.
    for (const [k, v] of Object.entries(patch.attributes)) if (v === '' || v === null) delete item.attributes[k];
  }
  if (patch.links) {
    item.links = patch.links
      .filter((l) => l.to)
      .map((l) => ({ role: l.role, to: l.to, where: 'yaml' as const }));
  } else {
    item.links = item.links.filter((l) => l.where === 'yaml');
  }
  item.links.push(...inlineLinks(item.description));

  holdSpan(loaded, artifactKey, id);
  for (const key of touched) await write(files, loaded, key);
}

/** Set the same attributes on several items at once.
 *
 *  Only attributes: a title or a tag names one thing, and setting them on a
 *  dozen items would name none of them. What this is for is the sweep — these
 *  fifteen are all "should" — which is the one edit that is genuinely about a
 *  set rather than about an item.
 *
 *  One pass over the files, so one write per module and one step back, rather
 *  than fifteen of each. */
export async function updateItems(files: Files, ids: string[], attributes: Record<string, unknown>): Promise<void> {
  const loaded = await loadAll(files);
  const touched = new Set<string>();
  for (const id of ids) {
    const { artifactKey, index } = find(loaded, id);
    const item = loaded.modules.get(artifactKey)!.parsed.items[index];
    item.attributes = { ...item.attributes, ...attributes };
    // An emptied field is no field: a derived one goes back to working itself
    // out, which is how one of these clears a value as well as setting one.
    for (const [k, v] of Object.entries(attributes)) if (v === '' || v === null) delete item.attributes[k];
    touched.add(artifactKey);
  }
  // Every one of them, after all of them: a sweep that moves a parent and a
  // part of it in the same breath is one plan, and judging each as it went
  // would refuse it halfway through for a state it was never left in.
  for (const id of ids) holdSpan(loaded, find(loaded, id).artifactKey, id);
  for (const key of touched) await write(files, loaded, key);
}

/** Add one trace link. Appending rather than replacing the whole set, because
 *  the caller drawing a line on a canvas knows about one edge, not all of them. */
export async function addLink(files: Files, fromId: string, role: string, toId: string): Promise<void> {
  const loaded = await loadAll(files);
  const { artifactKey, index } = find(loaded, fromId);
  const item = loaded.modules.get(artifactKey)!.parsed.items[index];

  const already = item.links.some((l) => l.role === role && l.to === toId);
  if (already || fromId === toId) return;

  item.links.push({ role, to: toId, where: 'yaml' });
  await write(files, loaded, artifactKey);
}

/** Remove one trace link. Only links written in the yaml block can be removed
 *  this way — an inline one lives inside a sentence, and deleting it silently
 *  would edit the user's prose. */
export async function removeLink(files: Files, fromId: string, role: string, toId: string): Promise<void> {
  const loaded = await loadAll(files);
  const { artifactKey, index } = find(loaded, fromId);
  const item = loaded.modules.get(artifactKey)!.parsed.items[index];

  const before = item.links.length;
  item.links = item.links.filter((l) => !(l.where === 'yaml' && l.role === role && l.to === toId));
  if (item.links.length === before) return;
  await write(files, loaded, artifactKey);
}

/** Set or clear the multiplicity at one end of an existing link. An empty
 *  value clears that end, and a link with neither end set goes back to being
 *  written as a bare id. */
export async function setMultiplicity(files: Files, fromId: string, role: string, toId: string,
  end: 'source' | 'target', value: string,
): Promise<void> {
  const loaded = await loadAll(files);
  const { artifactKey, index } = find(loaded, fromId);
  const item = loaded.modules.get(artifactKey)!.parsed.items[index];

  const link = item.links.find((l) => l.where === 'yaml' && l.role === role && l.to === toId);
  if (!link) throw new Error(`No "${role}" link from "${fromId}" to "${toId}".`);

  const next: Multiplicity = { ...link.multiplicity, [end]: value.trim() || undefined };
  link.multiplicity = next.source || next.target ? next : undefined;
  await write(files, loaded, artifactKey);
}

/** Change a relation's kind or either of its ends, as one edit, carrying its
 *  multiplicity where the new kind can hold one. */
export async function moveRelation(
  files: Files,
  was: { from: string; role: string; to: string },
  now: { from: string; role: string; to: string },
): Promise<void> {
  const loaded = await loadAll(files);
  const src = find(loaded, was.from);
  const source = loaded.modules.get(src.artifactKey)!.parsed.items[src.index];
  const link = source.links.find((l) => l.where === 'yaml' && l.role === was.role && l.to === was.to);
  if (!link) throw new Error(`No "${was.role}" relation from "${was.from}" to "${was.to}".`);
  if (now.from === now.to) throw new Error('A relation cannot run from an item to itself.');

  const def = loaded.schema.relations[now.role];
  if (!def) throw new Error(`Unknown relation "${now.role}".`);
  source.links = source.links.filter((l) => l !== link);

  const dst = find(loaded, now.from);
  const target = loaded.modules.get(dst.artifactKey)!.parsed.items[dst.index];
  if (!target.links.some((l) => l.where === 'yaml' && l.role === now.role && l.to === now.to)) {
    target.links.push({
      role: now.role, to: now.to, where: 'yaml',
      ...(link.multiplicity && hasMultiplicity(def) ? { multiplicity: link.multiplicity } : {}),
    });
  }
  await write(files, loaded, src.artifactKey);
  if (dst.artifactKey !== src.artifactKey) await write(files, loaded, dst.artifactKey);
}

/** The next number for a label: above the highest any item with it holds, and
 *  above the highest ever given out — which the workspace file remembers, so a
 *  deleted item's number is never handed to another item. */
function nextRef(items: Item[], label: string, everGiven = 0): number {
  const here = items.filter((i) => i.id.startsWith(`${label}-`)).reduce((max, i) => Math.max(max, i.ref), 0);
  return Math.max(here, everGiven) + 1;
}

/** A copy of an item, placed directly after it.
 *
 *  Everything the item says about itself comes along — its attributes, its
 *  description, the links it holds — because a copy is made when the next one
 *  is *almost* this one, and deleting a field is quicker than finding it.
 *
 *  Three things do not. Its id, which is identity and is never given out
 *  twice. Its tag, which is a name chosen for one item and must stay unique,
 *  so the copy starts unnamed. And whatever is nested under it: this makes
 *  one item, not a branch, and the copy sits beside the original under the
 *  same parent.
 *
 *  One write, so one step back. */
export async function duplicateItem(files: Files, id: string): Promise<string> {
  const loaded = await loadAll(files);
  const { artifactKey, index } = find(loaded, id);
  const entry = loaded.modules.get(artifactKey)!;
  const from = entry.parsed.items[index];
  const artifactDef = loaded.schema.artifacts[artifactKey];

  const label = labelFor(artifactDef, from.kind);
  const info = await readWorkspaceFile(files);
  const ref = nextRef(entry.parsed.items, label, info.numbers?.[label] ?? 0);
  const made = `${label}-${ref}`;
  await writeWorkspaceFile(files, { ...info, numbers: { ...info.numbers, [label]: ref } });

  const copy: Item = {
    ...from,
    id: made,
    ref,
    tag: '',
    attributes: { ...from.attributes },
    links: from.links.map((l) => ({ ...l })),
  };
  entry.parsed.items.splice(index + 1, 0, copy);
  await write(files, loaded, artifactKey);
  return made;
}

export async function createItem(files: Files, artifactKey: string, afterId?: string, kind?: string, parentId?: string,
): Promise<string> {
  const loaded = await loadAll(files);
  const entry = loaded.modules.get(artifactKey);
  if (!entry) throw new Error(`Unknown artifact "${artifactKey}".`);
  const artifactDef = loaded.schema.artifacts[artifactKey];
  const kindDef = artifactDef.kinds?.find((k) => k.key === kind) ?? artifactDef.kinds?.[0];

  // The next number for its label, never one a deleted item once had. It is
  // the item's id from the start: there is no placeholder to replace once it
  // has a title.
  const label = labelFor(artifactDef, kindDef?.key);
  const info = await readWorkspaceFile(files);
  const ref = nextRef(entry.parsed.items, label, info.numbers?.[label] ?? 0);
  const id = `${label}-${ref}`;
  await writeWorkspaceFile(files, { ...info, numbers: { ...info.numbers, [label]: ref } });

  const item: Item = {
    id, artifact: artifactKey, ...(kindDef ? { kind: kindDef.key } : {}), title: 'New item', description: '',
    tag: '', attributes: {}, links: [], ref, position: 0, line: 0,
  };
  // A required date is the day the item is made — its registration — so a new
  // item does not start out flagged for it.
  for (const [name, def] of Object.entries(artifactDef.attributes)) {
    if (def.type === 'date' && def.required && applies(def, item.kind)) {
      item.attributes[name] = new Date().toISOString().slice(0, 10);
    }
  }
  // Made under something: it says what it is part of, and goes in after the
  // last of what is already in there, so the file reads in the shape it
  // describes.
  const tree = artifactDef.tree;
  let after = afterId;
  if (parentId && tree) {
    if (!entry.parsed.items.some((i) => i.id === parentId)) {
      throw new Error(`No ${artifactKey} called "${parentId}".`);
    }
    if (!canHold(parentId, entry.parsed.items, tree)) {
      throw new Error(`"${parentId}" is on the last of ${tree.depth} levels, so nothing goes inside it.`);
    }
    item.links.push({ role: tree.role, to: parentId, where: 'yaml' });
    const under = branchOf(parentId, entry.parsed.items, tree);
    after = under[under.length - 1]?.id ?? parentId;
  }
  const at = after ? entry.parsed.items.findIndex((i) => i.id === after) + 1 : entry.parsed.items.length;
  entry.parsed.items.splice(at, 0, item);

  await write(files, loaded, artifactKey);
  return id;
}

/** Everything removing an item took away, enough to put it all back. */
export interface DeletedItem {
  artifactKey: string;
  index: number;
  item: Item;
  /** Yaml links from other items that pointed at it, and so went with it —
   *  whole, and with where each sat among its source's links, so undoing puts
   *  back the same link in the same place rather than a bare copy at the end. */
  inbound: { from: string; at: number; link: Link }[];
}

/** Delete an item, and with it every yaml link pointing at it.
 *
 *  Leaving those links behind would turn one deletion into a pile of "points at
 *  something that does not exist" errors. Inline links in prose are left alone:
 *  they live inside a sentence, and rewriting someone's paragraph is not this
 *  operation's business — the checker reports them instead. */
export async function deleteItem(files: Files, id: string): Promise<DeletedItem> {
  const loaded = await loadAll(files);
  const { artifactKey, index } = find(loaded, id);
  const item = loaded.modules.get(artifactKey)!.parsed.items[index];

  const inbound: DeletedItem['inbound'] = [];
  const touched = new Set<string>([artifactKey]);
  for (const [key, { parsed }] of loaded.modules) {
    for (const other of parsed.items) {
      if (other.id === id) continue;
      const keep = other.links.filter((l) => !(l.where === 'yaml' && l.to === id));
      if (keep.length === other.links.length) continue;
      other.links.forEach((gone, at) => {
        if (gone.where === 'yaml' && gone.to === id) inbound.push({ from: other.id, at, link: structuredClone(gone) });
      });
      other.links = keep;
      touched.add(key);
    }
  }

  const snapshot: DeletedItem = { artifactKey, index, item: structuredClone(item), inbound };
  loaded.modules.get(artifactKey)!.parsed.items.splice(index, 1);
  for (const key of touched) await write(files, loaded, key);
  return snapshot;
}

/** Take several items away at once.
 *
 *  Not a loop over `deleteItem`: that reads and writes every module once per
 *  item, and the links it strips are the links of items that may themselves
 *  be on the way out. One pass instead — gather them, strip every yaml link
 *  pointing at any of them, take them all out, write each module once.
 *
 *  Nothing is handed back to restore from. One of these is taken back the way
 *  any other edit is, by putting the files back as they were, which is what
 *  the undo already does for every operation.
 *
 *  Where items nest, a child of one that goes loses the line saying what it
 *  was part of and is read at the top level — the same as deleting its parent
 *  on its own. Deleting a parent is not deleting what was in it. */
export async function deleteItems(files: Files, ids: string[]): Promise<number> {
  const loaded = await loadAll(files);
  const going = new Set(ids);
  if (going.size === 0) return 0;
  // Every one must exist before any is taken, so a bad id is a refusal rather
  // than a partial delete.
  for (const id of going) find(loaded, id);

  const touched = new Set<string>();
  for (const [key, { parsed }] of loaded.modules) {
    const kept = parsed.items.filter((i) => !going.has(i.id));
    if (kept.length !== parsed.items.length) { parsed.items = kept; touched.add(key); }
    for (const item of parsed.items) {
      const left = item.links.filter((l) => !(l.where === 'yaml' && going.has(l.to)));
      if (left.length !== item.links.length) { item.links = left; touched.add(key); }
    }
  }
  for (const key of touched) await write(files, loaded, key);
  return going.size;
}

/** Put back what `deleteItem` took, in the place it came from. */
export async function restoreItem(files: Files, snapshot: DeletedItem): Promise<void> {
  const loaded = await loadAll(files);
  const entry = loaded.modules.get(snapshot.artifactKey);
  if (!entry) throw new Error(`Unknown artifact "${snapshot.artifactKey}".`);
  if (entry.parsed.items.some((i) => i.id === snapshot.item.id)) return;

  const at = Math.min(Math.max(0, snapshot.index), entry.parsed.items.length);
  entry.parsed.items.splice(at, 0, structuredClone(snapshot.item));

  const touched = new Set<string>([snapshot.artifactKey]);
  // Back in ascending order of where they sat, so each splice lands where it
  // was taken from even when one source lost several.
  const inbound = [...snapshot.inbound].sort((a, b) => a.at - b.at);
  for (const { from, at, link } of inbound) {
    for (const [key, { parsed }] of loaded.modules) {
      const source = parsed.items.find((i) => i.id === from);
      if (!source) continue;
      if (source.links.some((l) => l.role === link.role && l.to === link.to)) continue;
      source.links.splice(Math.min(at, source.links.length), 0, structuredClone(link));
      touched.add(key);
    }
  }

  for (const key of touched) await write(files, loaded, key);
}
