import { existsSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { APP_DIR } from './app.ts';
import { PROJECT_FILE, writeProjectFile } from './projectfile.ts';

/** Make a folder a project: write what it says about itself, and nothing
 *  else. What a project can hold is the tool's to define, and each artifact's
 *  module is written the first time it has something in it. */
export function initProject(path: string, name: string): string {
  const root = resolve(path);
  if (!existsSync(root)) mkdirSync(root, { recursive: true });
  if (existsSync(join(root, PROJECT_FILE))) throw new Error(`${root} is already a project.`);
  mkdirSync(join(root, APP_DIR), { recursive: true });
  writeProjectFile(root, { name: name.trim() || 'Untitled project' });
  return root;
}
