/** What the engine needs from the machine it is running on, as against what it
 *  needs from a workspace. Browsing for a folder and remembering which folders
 *  have been opened are both about this computer and neither is about the
 *  model, so they sit outside `src/core/` — which is also what lets the core be
 *  bundled for somewhere with no filesystem of that kind at all. */
export { filesAt } from './files.ts';
export { browse, isWorkspace } from './browse.ts';
export { readConfig, writeConfig, rememberWorkspace } from './config.ts';
export type { AppConfig } from './config.ts';
export type { DirEntry, Listing } from './browse.ts';
