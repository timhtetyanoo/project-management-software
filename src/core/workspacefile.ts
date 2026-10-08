import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse as parseYaml, stringify } from 'yaml';
import { APP_DIR } from './app.ts';

/** What a workspace says about itself: its name, and the numbers it has given
 *  out. What it holds is the tool's to define, so this file is all a folder
 *  needs to be a workspace. `format` names the version of the tool's format the
 *  workspace was written in, so a later change to that format can tell which
 *  workspaces to bring forward. */
export const WORKSPACE_FILE = join(APP_DIR, 'workspace.yaml');
/** Format 1 called it `project.yaml`, when a workspace was called a project.
 *  Still read, so an older folder opens; rewritten under the current name the
 *  next time the file is written. Droppable once nothing is left on format 1. */
export const LEGACY_FILE = join(APP_DIR, 'project.yaml');
export const FORMAT = 2;

export interface WorkspaceInfo {
  name: string;
  /** How long the project runs, as two dates. What a chart of the work draws
   *  as its window — the work itself decides it where this says nothing. */
  span?: { from?: string; to?: string };
  /** The highest number ever given out under each id label — `N: 8`, `FR: 5`.
   *  Numbering continues from here rather than from what is in the files, so
   *  deleting the last item does not hand its number to the next one. An id
   *  written down anywhere, in a commit message or a spreadsheet, keeps
   *  meaning the item it meant. */
  numbers?: Record<string, number>;
}

export class WorkspaceError extends Error {}

/** Which of the two names this folder's file is under, or null for neither. */
export function workspaceFileOf(root: string): string | null {
  for (const name of [WORKSPACE_FILE, LEGACY_FILE]) {
    if (existsSync(join(root, name))) return name;
  }
  return null;
}

export function readWorkspaceFile(root: string): WorkspaceInfo {
  const name = workspaceFileOf(root);
  if (!name) throw new WorkspaceError(`${root} is not a workspace — it has no ${WORKSPACE_FILE}.`);
  let raw: Record<string, unknown>;
  try {
    raw = (parseYaml(readFileSync(join(root, name), 'utf8')) ?? {}) as Record<string, unknown>;
  } catch (err) {
    throw new WorkspaceError(`Could not read ${name}: ${(err as Error).message}`);
  }
  const format = Number(raw.format ?? FORMAT);
  if (format > FORMAT) {
    throw new WorkspaceError(`${name} is in format ${format}, newer than this tool reads (${FORMAT}).`);
  }
  const numbers: Record<string, number> = {};
  const held = raw.numbers;
  if (held && typeof held === 'object' && !Array.isArray(held)) {
    for (const [label, n] of Object.entries(held as Record<string, unknown>)) {
      if (Number.isInteger(n) && (n as number) > 0) numbers[label] = n as number;
    }
  }
  const written = raw.span;
  const span: { from?: string; to?: string } = {};
  if (written && typeof written === 'object' && !Array.isArray(written)) {
    for (const end of ['from', 'to'] as const) {
      const value = (written as Record<string, unknown>)[end];
      if (typeof value === 'string' && value.trim()) span[end] = value.trim();
    }
  }
  return {
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : 'Untitled workspace',
    ...(Object.keys(span).length > 0 ? { span } : {}),
    ...(Object.keys(numbers).length > 0 ? { numbers } : {}),
  };
}

/** Say how long the project runs. Either end may be left empty, and then the
 *  work itself decides that end. */
export function setSpan(root: string, span: { from?: string; to?: string }): void {
  const held = readWorkspaceFile(root);
  writeWorkspaceFile(root, { ...held, span: { from: span.from || undefined, to: span.to || undefined } });
}

/** Give the workspace another name, keeping everything else it says about
 *  itself. Nothing inside it is named after it — an id, a module and a link
 *  all stand on their own — so this is only ever the label on the folder. */
export function renameWorkspace(root: string, name: string): void {
  const held = readWorkspaceFile(root);
  const next = name.trim();
  if (!next) throw new WorkspaceError('A workspace needs a name.');
  if (next !== held.name) writeWorkspaceFile(root, { ...held, name: next });
}

export function writeWorkspaceFile(root: string, info: WorkspaceInfo): void {
  const out: Record<string, unknown> = { format: FORMAT, name: info.name };
  const span = Object.fromEntries(Object.entries(info.span ?? {}).filter(([, v]) => v));
  if (Object.keys(span).length > 0) out.span = span;
  // Sorted, so the file reads the same however the numbers were handed out.
  const numbers = Object.entries(info.numbers ?? {}).filter(([, n]) => n > 0).sort(([a], [b]) => a.localeCompare(b));
  if (numbers.length > 0) out.numbers = Object.fromEntries(numbers);
  writeFileSync(join(root, WORKSPACE_FILE), stringify(out, { lineWidth: 0 }), 'utf8');
  // One file, under one name: a folder carried forward from format 1 does not
  // keep a stale copy of what it used to say.
  rmSync(join(root, LEGACY_FILE), { force: true });
}
