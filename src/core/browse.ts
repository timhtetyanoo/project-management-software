import { existsSync, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { workspaceFileOf } from './workspacefile.ts';

export interface DirEntry {
  name: string;
  path: string;
  isWorkspace: boolean;
}

export interface Listing {
  path: string;
  parent: string | null;
  /** Whether the folder being listed is itself a workspace. */
  isWorkspace: boolean;
  entries: DirEntry[];
}

export function isWorkspace(path: string): boolean {
  return workspaceFileOf(path) !== null;
}

/** List the directories under `path`, marking which are already workspaces.
 *  Hidden directories are skipped — the folder you are looking for is not
 *  called `.cache`. */
export function browse(path?: string): Listing {
  const here = resolve(path && path.trim() ? path : homedir());
  if (!existsSync(here) || !statSync(here).isDirectory()) {
    throw new Error(`Not a folder: ${here}`);
  }

  const entries: DirEntry[] = [];
  for (const name of readdirSync(here)) {
    if (name.startsWith('.')) continue;
    const full = join(here, name);
    try {
      if (!statSync(full).isDirectory()) continue;
    } catch { continue; }
    entries.push({ name, path: full, isWorkspace: isWorkspace(full) });
  }
  entries.sort((a, b) =>
    a.isWorkspace === b.isWorkspace ? a.name.localeCompare(b.name) : a.isWorkspace ? -1 : 1);

  const up = dirname(here);
  return { path: here, parent: up === here ? null : up, isWorkspace: isWorkspace(here), entries };
}

export { basename };
