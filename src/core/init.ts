import { existsSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { APP_DIR } from './app.ts';
import { workspaceFileOf, writeWorkspaceFile } from './workspacefile.ts';

/** Make a folder a workspace: write what it says about itself, and nothing
 *  else. What a workspace can hold is the tool's to define, and each artifact's
 *  module is written the first time it has something in it. */
export function initWorkspace(path: string, name: string): string {
  const root = resolve(path);
  if (!existsSync(root)) mkdirSync(root, { recursive: true });
  if (workspaceFileOf(root)) throw new Error(`${root} is already a workspace.`);
  mkdirSync(join(root, APP_DIR), { recursive: true });
  writeWorkspaceFile(root, { name: name.trim() || 'Untitled workspace' });
  return root;
}
