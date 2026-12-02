import type { Files } from './files.ts';
import { workspaceFileOf, writeWorkspaceFile } from './workspacefile.ts';

/** Make a folder a workspace: write what it says about itself, and nothing
 *  else. What a workspace can hold is the tool's to define, and each artifact's
 *  module is written the first time it has something in it.
 *
 *  The folder itself, and the `.pma` directory inside it, are made by the act
 *  of writing the first file into them — which is all `write` promises. */
export async function initWorkspace(files: Files, name: string): Promise<string> {
  if (await workspaceFileOf(files)) throw new Error(`${files.root} is already a workspace.`);
  await writeWorkspaceFile(files, { name: name.trim() || 'Untitled workspace' });
  return files.root;
}

