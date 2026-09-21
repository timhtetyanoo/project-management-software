import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { loadSchema } from './schema.ts';
import { parseModule, type ParsedModule } from './parse.ts';
import { serializeModule, slugify } from './serialize.ts';
import { readRelations, writeRelations } from './relations.ts';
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

/** Ids created by the app start as a placeholder, because a new item has no
 *  title to derive one from yet. */
const PLACEHOLDER_ID = /^new-item(-\d+)?$/;

/** Point every reference at a new id: yaml links and inline `[[role:id]]`
 *  alike. Returns the artifacts whose modules need rewriting. */
function rewriteReferences(loaded: Loaded, oldId: string, newId: string): Set<string> {
  const touched = new Set<string>();
  for (const [key, { parsed }] of loaded.modules) {
    for (const item of parsed.items) {
      for (const link of item.links) {
        if (link.to === oldId) { link.to = newId; touched.add(key); }
      }
      const rewritten = item.description.replace(INLINE_LINK, (whole, role: string, target: string) =>
        target === oldId ? `[[${role}:${newId}]]` : whole);
      if (rewritten !== item.description) { item.description = rewritten; touched.add(key); }
    }
  }
  return touched;
}

export function updateItem(rootPath: string, id: string, patch: ItemPatch): void {
  const root = resolve(rootPath);
  const loaded = loadAll(root);
  const { artifactKey, index } = find(loaded, id);
  const item = loaded.modules.get(artifactKey)!.parsed.items[index];

  const extraWrites = new Set<string>();
  if (patch.title !== undefined) item.title = patch.title.trim() || item.title;

  // An id is never shown or typed: it is derived from the title while it is
  // still a placeholder, so the files read well, then frozen so links hold.
  if (patch.title !== undefined && PLACEHOLDER_ID.test(item.id)) {
    const taken = new Set<string>();
    for (const { parsed } of loaded.modules.values()) {
      for (const other of parsed.items) if (other.id !== item.id) taken.add(other.id);
    }
    let candidate = slugify(item.title);
    for (let n = 2; taken.has(candidate); n++) candidate = `${slugify(item.title)}-${n}`;
    if (candidate !== item.id) {
      for (const key of rewriteReferences(loaded, item.id, candidate)) extraWrites.add(key);
      item.id = candidate;
    }
  }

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

  extraWrites.add(artifactKey);
  for (const key of extraWrites) write(root, loaded, key);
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

export function createItem(rootPath: string, artifactKey: string, afterId?: string): string {
  const root = resolve(rootPath);
  const loaded = loadAll(root);
  const entry = loaded.modules.get(artifactKey);
  if (!entry) throw new Error(`Unknown artifact "${artifactKey}".`);

  const taken = new Set<string>();
  for (const { parsed } of loaded.modules.values()) for (const i of parsed.items) taken.add(i.id);

  let id = 'new-item';
  for (let n = 2; taken.has(id); n++) id = `new-item-${n}`;

  // Continue above the highest ref in the module, never reusing a number that
  // a deleted item once had.
  const ref = entry.parsed.items.reduce((max, i) => Math.max(max, i.ref), 0) + 1;

  const item: Item = {
    id, artifact: artifactKey, title: 'New item', description: '',
    attributes: {}, links: [], ref, number: '', position: 0, line: 0,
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
