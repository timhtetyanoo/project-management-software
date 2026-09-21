import { existsSync, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { PROJECT_FILE } from './projectfile.ts';

export interface DirEntry {
  name: string;
  path: string;
  isProject: boolean;
}

export interface Listing {
  path: string;
  parent: string | null;
  /** Whether the folder being listed is itself a project. */
  isProject: boolean;
  entries: DirEntry[];
}

export function isProject(path: string): boolean {
  return existsSync(join(path, PROJECT_FILE));
}

/** List the directories under `path`, marking which are already projects.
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
    entries.push({ name, path: full, isProject: isProject(full) });
  }
  entries.sort((a, b) =>
    a.isProject === b.isProject ? a.name.localeCompare(b.name) : a.isProject ? -1 : 1);

  const up = dirname(here);
  return { path: here, parent: up === here ? null : up, isProject: isProject(here), entries };
}

export { basename };
