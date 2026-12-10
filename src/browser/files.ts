import type { Files } from '../core/files.ts';

/** The engine's files, in a folder a person handed the page.
 *
 *  Nothing here is a path on a disk: a directory handle is a capability, and
 *  the page can reach exactly what was granted and nothing above it. Walking
 *  `.pma/layouts/concept.yaml` means asking the folder for `.pma`, then for
 *  `layouts`, then for the file — which is why the engine's paths are
 *  `/`-separated names rather than anything the host has to parse.
 *
 *  Absence arrives as an exception rather than as a null, so every read turns
 *  NotFoundError back into the null the interface promises. */

/** The directory holding a path, and the name within it. Creating the
 *  directories on the way where the caller is about to write. */
async function walk(root: FileSystemDirectoryHandle, path: string, create: boolean) {
  const parts = path.split('/').filter(Boolean);
  const name = parts.pop();
  if (!name) throw new Error(`"${path}" names no file.`);
  let dir = root;
  for (const part of parts) dir = await dir.getDirectoryHandle(part, { create });
  return { dir, name };
}

const missing = (err: unknown) => (err as { name?: string })?.name === 'NotFoundError';

/** The file moved under the snapshot the browser handed out: written between
 *  being looked up and being read. Asking again gets the file as it is now. */
const stale = (err: unknown) => ['NotReadableError', 'InvalidStateError'].includes((err as { name?: string })?.name ?? '');

export function filesIn(root: FileSystemDirectoryHandle, label = root.name): Files {
  return {
    root: label,
    async read(path) {
      try {
        const { dir, name } = await walk(root, path, false);
        const handle = await dir.getFileHandle(name);
        for (let tries = 0; ; tries++) {
          try {
            return await (await handle.getFile()).text();
          } catch (err) {
            if (!stale(err) || tries >= 2) throw err;
          }
        }
      } catch (err) {
        if (missing(err)) return null;
        throw err;
      }
    },
    async write(path, text) {
      const { dir, name } = await walk(root, path, true);
      const file = await dir.getFileHandle(name, { create: true });
      const out = await file.createWritable();
      await out.write(text);
      await out.close();
    },
    async remove(path) {
      try {
        const { dir, name } = await walk(root, path, false);
        await dir.removeEntry(name);
      } catch (err) {
        if (!missing(err)) throw err;
      }
    },
  };
}

/** Every file a workspace is made of: its modules, and everything under
 *  `.pma`. The engine never asks for this — it knows the name of every path it
 *  touches — but undo does, because taking an edit back means putting back
 *  whatever it changed, and only the host can enumerate a folder. */
export async function workspaceFiles(root: FileSystemDirectoryHandle, appDir: string): Promise<string[]> {
  const out: string[] = [];
  const walkDir = async (dir: FileSystemDirectoryHandle, prefix: string) => {
    for await (const [name, handle] of dir.entries()) {
      const rel = prefix ? `${prefix}/${name}` : name;
      if (handle.kind === 'directory') {
        if (rel === appDir || prefix.startsWith(appDir)) await walkDir(handle as FileSystemDirectoryHandle, rel);
      } else if (name.endsWith('.md') || name.endsWith('.yaml')) out.push(rel);
    }
  };
  await walkDir(root, '');
  return out;
}
