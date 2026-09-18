import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { loadSchema } from './schema.ts';
import { parseModule, type ParsedModule } from './parse.ts';
import { serializeModule, slugify } from './serialize.ts';
import type { Item, Schema, TraceLink } from './types.ts';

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
  for (const typeDef of Object.values(schema.itemTypes)) {
    const path = join(root, typeDef.module);
    modules.set(typeDef.key, { path, parsed: parseModule(readFileSync(path, 'utf8'), typeDef.module, typeDef) });
  }
  return { schema, modules };
}

function write(root: string, loaded: Loaded, typeKey: string): void {
  const entry = loaded.modules.get(typeKey);
  if (!entry) throw new Error(`No module for item type "${typeKey}".`);
  const typeDef = loaded.schema.itemTypes[typeKey];
  writeFileSync(
    entry.path,
    serializeModule({
      itemType: typeKey,
      name: entry.parsed.name ?? typeDef.plural,
      preamble: entry.parsed.preamble,
      items: entry.parsed.items,
      schema: loaded.schema,
    }),
    'utf8',
  );
}

function find(loaded: Loaded, id: string): { typeKey: string; index: number } {
  for (const [typeKey, { parsed }] of loaded.modules) {
    const index = parsed.items.findIndex((i) => i.id === id);
    if (index >= 0) return { typeKey, index };
  }
  throw new Error(`No item with id "${id}".`);
}

/** Re-read inline links out of a description, so editing prose keeps the graph
 *  in step with what the prose actually says. */
function inlineLinks(description: string): TraceLink[] {
  return [...description.matchAll(INLINE_LINK)].map((m) => ({ role: m[1], to: m[2], where: 'inline' as const }));
}

export function updateItem(rootPath: string, id: string, patch: ItemPatch): void {
  const root = resolve(rootPath);
  const loaded = loadAll(root);
  const { typeKey, index } = find(loaded, id);
  const item = loaded.modules.get(typeKey)!.parsed.items[index];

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

  write(root, loaded, typeKey);
}

export function createItem(rootPath: string, typeKey: string, afterId?: string): string {
  const root = resolve(rootPath);
  const loaded = loadAll(root);
  const entry = loaded.modules.get(typeKey);
  if (!entry) throw new Error(`Unknown item type "${typeKey}".`);

  const taken = new Set<string>();
  for (const { parsed } of loaded.modules.values()) for (const i of parsed.items) taken.add(i.id);

  let id = 'new-item';
  for (let n = 2; taken.has(id); n++) id = `new-item-${n}`;

  // Continue above the highest ref in the module, never reusing a number that
  // a deleted item once had.
  const ref = entry.parsed.items.reduce((max, i) => Math.max(max, i.ref), 0) + 1;

  const item: Item = {
    id, type: typeKey, title: 'New item', description: '',
    attributes: {}, links: [], ref, number: '', position: 0, line: 0,
  };
  const at = afterId ? entry.parsed.items.findIndex((i) => i.id === afterId) + 1 : entry.parsed.items.length;
  entry.parsed.items.splice(at, 0, item);

  write(root, loaded, typeKey);
  return id;
}

export function deleteItem(rootPath: string, id: string): void {
  const root = resolve(rootPath);
  const loaded = loadAll(root);
  const { typeKey, index } = find(loaded, id);
  loaded.modules.get(typeKey)!.parsed.items.splice(index, 1);
  write(root, loaded, typeKey);
}

/** Move an item within its module. This is the whole reason order is document
 *  order: reordering rewrites no ids and breaks no links, and the numbers
 *  recompute on the next load. */
export function moveItem(rootPath: string, id: string, delta: number): void {
  const root = resolve(rootPath);
  const loaded = loadAll(root);
  const { typeKey, index } = find(loaded, id);
  const items = loaded.modules.get(typeKey)!.parsed.items;
  const to = index + delta;
  if (to < 0 || to >= items.length) return;
  const [item] = items.splice(index, 1);
  items.splice(to, 0, item);
  write(root, loaded, typeKey);
}

/** Move an item to sit immediately before `beforeId`, or to the end when that
 *  is null, optionally setting one trace link at the same time. Dragging a row
 *  into another group is exactly this: a reorder plus a reassignment, applied
 *  as one write so the file is never briefly inconsistent. */
export interface ReorderTarget {
  /** Insert immediately before this item. */
  beforeId?: string | null;
  /** Insert immediately after this item. Used for dropping at the end of a
   *  group, where there is no following row to sit before. */
  afterId?: string | null;
}

export function reorderItem(
  rootPath: string,
  id: string,
  target: ReorderTarget,
  setLink?: { role: string; to: string },
): void {
  const root = resolve(rootPath);
  const loaded = loadAll(root);
  const { typeKey, index } = find(loaded, id);
  const items = loaded.modules.get(typeKey)!.parsed.items;

  const [item] = items.splice(index, 1);
  if (setLink) {
    item.links = item.links.filter((l) => !(l.where === 'yaml' && l.role === setLink.role));
    if (setLink.to) item.links.push({ role: setLink.role, to: setLink.to, where: 'yaml' });
  }

  let at = items.length;
  if (target.beforeId) {
    const found = items.findIndex((i) => i.id === target.beforeId);
    if (found >= 0) at = found;
  } else if (target.afterId) {
    const found = items.findIndex((i) => i.id === target.afterId);
    if (found >= 0) at = found + 1;
  }
  items.splice(at, 0, item);
  write(root, loaded, typeKey);
}

/** Change an item's id, rewriting every reference to it — yaml links and
 *  inline `[[role:id]]` alike — across every module. */
export function renameItem(rootPath: string, oldId: string, requested: string): string {
  const root = resolve(rootPath);
  const loaded = loadAll(root);
  const { typeKey, index } = find(loaded, oldId);

  const newId = slugify(requested);
  if (!newId || newId === oldId) return oldId;
  for (const { parsed } of loaded.modules.values()) {
    if (parsed.items.some((i) => i.id === newId)) throw new Error(`Id "${newId}" is already in use.`);
  }

  loaded.modules.get(typeKey)!.parsed.items[index].id = newId;

  const touched = new Set<string>([typeKey]);
  for (const [key, { parsed }] of loaded.modules) {
    for (const item of parsed.items) {
      for (const link of item.links) {
        if (link.to === oldId) { link.to = newId; touched.add(key); }
      }
      const rewritten = item.description.replace(INLINE_LINK, (whole, role: string, target: string) =>
        target === oldId ? `[[${role}:${newId}]]` : whole,
      );
      if (rewritten !== item.description) { item.description = rewritten; touched.add(key); }
    }
  }

  for (const key of touched) write(root, loaded, key);
  return newId;
}
