import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { loadSchema } from './schema.ts';
import { parseModule, type ParsedModule } from './parse.ts';
import { serializeModule } from './serialize.ts';
import { readRelations, writeRelations } from './relations.ts';
import { moveRelationInViews } from './views.ts';
import { hasMultiplicity } from './types.ts';
import type { Item, Multiplicity, Schema, Link } from './types.ts';

const INLINE_LINK = /\[\[([A-Za-z][\w-]*):([\w-]+)\]\]/g;

export interface ItemPatch {
  title?: string;
  description?: string;
  attributes?: Record<string, unknown>;
  /** Replaces every yaml-block link. Inline links come from the description. */
  links?: { role: string; to: string }[];
}

interface Loaded {
  schema: Schema;
  modules: Map<string, { path: string; parsed: ParsedModule }>;
}

function loadAll(root: string): Loaded {
  const schema = loadSchema(root);
  const modules = new Map<string, { path: string; parsed: ParsedModule }>();
  for (const artifactDef of Object.values(schema.artifacts)) {
    const path = join(root, artifactDef.module);
    const parsed = parseModule(readFileSync(path, 'utf8'), artifactDef.module, artifactDef);
    readRelations(root, schema, artifactDef, parsed.items);
    modules.set(artifactDef.key, { path, parsed });
  }
  return { schema, modules };
}

function write(root: string, loaded: Loaded, artifactKey: string): void {
  const entry = loaded.modules.get(artifactKey);
  if (!entry) throw new Error(`No module for artifact "${artifactKey}".`);
  const artifactDef = loaded.schema.artifacts[artifactKey];
  writeFileSync(
    entry.path,
    serializeModule({
      artifact: artifactKey,
      name: entry.parsed.name ?? artifactDef.plural,
      preamble: entry.parsed.preamble,
      items: entry.parsed.items,
      schema: loaded.schema,
    }),
    'utf8',
  );
  // The module and its relations are one save: an item deleted from one must
  // not leave its relations behind in the other.
  writeRelations(root, loaded.schema, artifactDef, entry.parsed.items);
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

export function updateItem(rootPath: string, id: string, patch: ItemPatch): void {
  const root = resolve(rootPath);
  const loaded = loadAll(root);
  const { artifactKey, index } = find(loaded, id);
  const item = loaded.modules.get(artifactKey)!.parsed.items[index];

  if (patch.title !== undefined) item.title = patch.title.trim() || item.title;

  if (patch.description !== undefined) item.description = patch.description;
  if (patch.attributes) item.attributes = { ...item.attributes, ...patch.attributes };
  if (patch.links) {
    item.links = patch.links
      .filter((l) => l.to)
      .map((l) => ({ role: l.role, to: l.to, where: 'yaml' as const }));
  } else {
    item.links = item.links.filter((l) => l.where === 'yaml');
  }
  item.links.push(...inlineLinks(item.description));

  write(root, loaded, artifactKey);
}

/** Add one trace link. Appending rather than replacing the whole set, because
 *  the caller drawing a line on a canvas knows about one edge, not all of them. */
export function addLink(rootPath: string, fromId: string, role: string, toId: string): void {
  const root = resolve(rootPath);
  const loaded = loadAll(root);
  const { artifactKey, index } = find(loaded, fromId);
  const item = loaded.modules.get(artifactKey)!.parsed.items[index];

  const already = item.links.some((l) => l.role === role && l.to === toId);
  if (already || fromId === toId) return;

  item.links.push({ role, to: toId, where: 'yaml' });
  write(root, loaded, artifactKey);
}

/** Remove one trace link. Only links written in the yaml block can be removed
 *  this way — an inline one lives inside a sentence, and deleting it silently
 *  would edit the user's prose. */
export function removeLink(rootPath: string, fromId: string, role: string, toId: string): void {
  const root = resolve(rootPath);
  const loaded = loadAll(root);
  const { artifactKey, index } = find(loaded, fromId);
  const item = loaded.modules.get(artifactKey)!.parsed.items[index];

  const before = item.links.length;
  item.links = item.links.filter((l) => !(l.where === 'yaml' && l.role === role && l.to === toId));
  if (item.links.length === before) return;
  write(root, loaded, artifactKey);
}

/** Set or clear the multiplicity at one end of an existing link. An empty
 *  value clears that end, and a link with neither end set goes back to being
 *  written as a bare id. */
export function setMultiplicity(
  rootPath: string, fromId: string, role: string, toId: string,
  end: 'source' | 'target', value: string,
): void {
  const root = resolve(rootPath);
  const loaded = loadAll(root);
  const { artifactKey, index } = find(loaded, fromId);
  const item = loaded.modules.get(artifactKey)!.parsed.items[index];

  const link = item.links.find((l) => l.where === 'yaml' && l.role === role && l.to === toId);
  if (!link) throw new Error(`No "${role}" link from "${fromId}" to "${toId}".`);

  const next: Multiplicity = { ...link.multiplicity, [end]: value.trim() || undefined };
  link.multiplicity = next.source || next.target ? next : undefined;
  write(root, loaded, artifactKey);
}

/** Change a relation's kind or either of its ends, as one edit.
 *
 *  Its multiplicity comes with it where the new kind can hold one, and every
 *  saved view that showed it shows the new one — otherwise retyping a line
 *  would quietly drop it from each view it was in. */
export function moveRelation(
  rootPath: string,
  was: { from: string; role: string; to: string },
  now: { from: string; role: string; to: string },
): void {
  const root = resolve(rootPath);
  const loaded = loadAll(root);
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
  write(root, loaded, src.artifactKey);
  if (dst.artifactKey !== src.artifactKey) write(root, loaded, dst.artifactKey);

  moveRelationInViews(root, def.on,
    { from: was.from, relation: was.role, to: was.to },
    { from: now.from, relation: now.role, to: now.to });
}

export function createItem(rootPath: string, artifactKey: string, afterId?: string): string {
  const root = resolve(rootPath);
  const loaded = loadAll(root);
  const entry = loaded.modules.get(artifactKey);
  if (!entry) throw new Error(`Unknown artifact "${artifactKey}".`);

  // The next number above the highest in the module, never one a deleted
  // item once had. It is the item's id from the start: there is no
  // placeholder to replace once it has a title.
  const ref = entry.parsed.items.reduce((max, i) => Math.max(max, i.ref), 0) + 1;
  const id = `${loaded.schema.artifacts[artifactKey].label}-${ref}`;

  const item: Item = {
    id, artifact: artifactKey, title: 'New item', description: '',
    attributes: {}, links: [], ref, position: 0, line: 0,
  };
  const at = afterId ? entry.parsed.items.findIndex((i) => i.id === afterId) + 1 : entry.parsed.items.length;
  entry.parsed.items.splice(at, 0, item);

  write(root, loaded, artifactKey);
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
export function deleteItem(rootPath: string, id: string): DeletedItem {
  const root = resolve(rootPath);
  const loaded = loadAll(root);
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
  for (const key of touched) write(root, loaded, key);
  return snapshot;
}

/** Put back what `deleteItem` took, in the place it came from. */
export function restoreItem(rootPath: string, snapshot: DeletedItem): void {
  const root = resolve(rootPath);
  const loaded = loadAll(root);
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

  for (const key of touched) write(root, loaded, key);
}
