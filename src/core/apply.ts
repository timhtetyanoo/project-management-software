import type { Files } from './files.ts';
import { restoreFiles, type Snapshot } from './snapshot.ts';
import { loadWorkspace } from './workspace.ts';
import {
  addLink, createItem, deleteItem, deleteItems, duplicateItem, moveRelation, placeItem, removeLink,
  restoreItem, setMultiplicity, setParent, setPlan, updateItem, updateItems,
} from './edit.ts';
import { forgetNode, readLayout, setNode, setNodes, writeLayout } from './layout.ts';
import { deleteView, renameView, saveView } from './views.ts';
import { renameWorkspace, setDates, setSpan } from './workspacefile.ts';

/** One edit, named and applied. The engine's whole vocabulary of changes in
 *  one place, so every host speaks the same one — a local server and a page
 *  holding a folder are two ways in to the same tool, not two tools.
 *
 *  Everything here is a change to a workspace. Which workspace is open, and
 *  what was on the disk before an edit, are the host's questions and are
 *  answered where the host lives. */
export interface EditResult { id?: string; removed?: unknown; box?: unknown }

/** A layout file is per artifact, so a position edit has to know which type an
 *  item belongs to. The id alone does not say. */
async function artifactOf(files: Files, id: string): Promise<string | undefined> {
  try {
    return (await loadWorkspace(files)).items.find((i) => i.id === id)?.artifact;
  } catch {
    return undefined;
  }
}

export async function applyOp(at: Files, body: any): Promise<EditResult> {
  switch (body.op) {

    case 'undo': {
      await restoreFiles(at, (body.was ?? {}) as Snapshot, (body.expected ?? {}) as Snapshot);
      return {};
    }
    case 'update': await updateItem(at, body.id, body.patch ?? {}); return { id: body.id };
    case 'create': {
      const id = await createItem(at, body.artifact, body.afterId, body.kind, body.parent);
      if (typeof body.x === 'number' && typeof body.y === 'number') {
        await setNode(at, String(body.artifact), id, { x: body.x, y: body.y });
      }
      return { id };
    }
    case 'delete': {
      const type = await artifactOf(at, body.id);
      const box = type ? (await readLayout(at, type))[body.id] : undefined;
      const removed = await deleteItem(at, body.id);
      if (type) await forgetNode(at, type, body.id);
      // Handed back so the caller can offer an undo without having had to
      // snapshot the item itself beforehand.
      return { removed, box };
    }
    case 'delete-many': {
      const ids: string[] = Array.isArray(body.ids) ? body.ids.map(String) : [];
      // All of one table, so all of one artifact: its layout is read and
      // written once rather than once for each item leaving it.
      const type = ids.length > 0 ? await artifactOf(at, ids[0]) : undefined;
      const gone = await deleteItems(at, ids);
      if (type && gone > 0) {
        const layout = await readLayout(at, type);
        let moved = false;
        for (const id of ids) if (id in layout) { delete layout[id]; moved = true; }
        if (moved) await writeLayout(at, type, layout);
      }
      return {};
    }
    case 'restore': {
      await restoreItem(at, body.removed);
      if (body.box) {
        await setNode(at, body.removed.artifactKey, body.removed.item.id, body.box);
      }
      return { id: body.removed?.item?.id };
    }
    case 'link': await addLink(at, body.from, body.role, body.to); return { id: body.from };
    case 'unlink': await removeLink(at, body.from, body.role, body.to); return { id: body.from };
    case 'move-relation': {
      await moveRelation(at, body.was, body.now);
      return { id: body.now?.from };
    }
    case 'multiplicity': {
      const end = body.end === 'source' ? 'source' : 'target';
      await setMultiplicity(at, body.from, body.role, body.to, end, String(body.value ?? ''));
      return { id: body.from };
    }
    case 'node': {
      const type = await artifactOf(at, body.id);
      if (!type) throw new Error(`No item with id "${body.id}".`);
      await setNode(at, type, body.id, {
        x: body.x, y: body.y, w: body.w, h: body.h,
      });
      return { id: body.id };
    }
    case 'arrange': {
      await setNodes(at, String(body.artifact), body.nodes ?? {});
      return {};
    }
    case 'save-view': {
      await saveView(at, String(body.artifact), {
        name: String(body.name ?? ''),
        items: Array.isArray(body.items) ? body.items.map(String) : [],
      });
      return {};
    }
    case 'rename-view': {
      await renameView(at, String(body.artifact), String(body.from ?? ''), String(body.to ?? ''));
      return {};
    }
    case 'delete-view': {
      await deleteView(at, String(body.artifact), String(body.name ?? ''));
      return {};
    }
    case 'nest': {
      await setParent(at, String(body.id), String(body.parent ?? ''));
      return { id: body.id };
    }
    case 'update-many': {
      await updateItems(at, Array.isArray(body.ids) ? body.ids.map(String) : [], body.attributes ?? {});
      return {};
    }
    case 'duplicate': {
      return { id: await duplicateItem(at, String(body.id)) };
    }
    case 'place': {
      await placeItem(at, String(body.id), String(body.parent ?? ''), String(body.after ?? ''));
      return { id: body.id };
    }
    case 'plan': {
      await setPlan(at, String(body.artifact), Array.isArray(body.rows) ? body.rows : []);
      return {};
    }
    case 'span': {
      await setSpan(at, { from: body.from || undefined, to: body.to || undefined });
      return {};
    }
    case 'dates': {
      await setDates(at, Array.isArray(body.dates) ? body.dates as { on: string; name: string }[] : []);
      return {};
    }
    case 'rename': {
      await renameWorkspace(at, String(body.name ?? ''));
      return {};
    }
    default: throw new Error(`Unknown edit "${body.op}".`);
  }
}
