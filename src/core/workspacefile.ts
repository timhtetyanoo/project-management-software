import { parse as parseYaml, stringify } from 'yaml';
import { APP_DIR } from './app.ts';
import type { Files } from './files.ts';

/** What a workspace says about itself: its name, and the numbers it has given
 *  out. What it holds is the tool's to define, so this file is all a folder
 *  needs to be a workspace. `format` names the version of the tool's format the
 *  workspace was written in, so a later change to that format can tell which
 *  workspaces to bring forward. */
export const WORKSPACE_FILE = `${APP_DIR}/workspace.yaml`;
/** Format 1 called it `project.yaml`, when a workspace was called a project.
 *  Still read, so an older folder opens; rewritten under the current name the
 *  next time the file is written. Droppable once nothing is left on format 1. */
export const LEGACY_FILE = `${APP_DIR}/project.yaml`;
export const FORMAT = 6;

export interface WorkspaceInfo {
  name: string;
  /** How long the project runs, as two dates. What a chart of the work draws
   *  as its window — the work itself decides it where this says nothing. */
  span?: { from?: string; to?: string };
  /** Notable dates — the fixed days the project is read against, a hearing,
   *  a season's
   *  end. Not work and not milestones: nothing is owed on them and nothing
   *  is done on them. They are the fixed points the rest is judged by, which
   *  is why they belong to the workspace rather than to any one artifact, and
   *  why a chart draws them as a line across everything rather than as
   *  another item among the items.
   *
   *  Kept in the order given: a list somebody wrote is a list somebody meant,
   *  and sorting it by date would shuffle it under them as they typed. */
  dates?: { on: string; name: string; hidden?: boolean }[];
  /** The highest number ever given out under each id label — `N: 8`, `FR: 5`.
   *  Numbering continues from here rather than from what is in the files, so
   *  deleting the last item does not hand its number to the next one. An id
   *  written down anywhere, in a commit message or a spreadsheet, keeps
   *  meaning the item it meant. */
  numbers?: Record<string, number>;
}

export class WorkspaceError extends Error {}

/** Which of the two names this workspace's file is under, with what it says,
 *  or null for neither. Read once: asking whether a file is there and then
 *  reading it is two answers to one question, and over a slow file layer it
 *  is two round trips as well. */
async function stored(files: Files): Promise<{ name: string; text: string } | null> {
  for (const name of [WORKSPACE_FILE, LEGACY_FILE]) {
    const text = await files.read(name);
    if (text !== null) return { name, text };
  }
  return null;
}

/** Which of the two names this folder's file is under, or null for neither. */
export async function workspaceFileOf(files: Files): Promise<string | null> {
  return (await stored(files))?.name ?? null;
}

/** What format a workspace says it is in, without judging it. Asked before a
 *  workspace is read properly, because whether this tool can read it at all is
 *  the first question — and a workspace from a newer tool must be refused
 *  rather than parsed by rules it was not written under.
 *
 *  Null where the folder is not a workspace. A file with no `format` is from
 *  before the number existed, which is format 1. */
export async function formatOf(files: Files): Promise<number | null> {
  const file = await stored(files);
  if (!file) return null;
  try {
    const raw = (parseYaml(file.text) ?? {}) as Record<string, unknown>;
    const said = Number(raw.format);
    return Number.isInteger(said) && said > 0 ? said : 1;
  } catch {
    // Unreadable is not the same as absent, and is the reader's to report.
    return FORMAT;
  }
}

export async function readWorkspaceFile(files: Files): Promise<WorkspaceInfo> {
  const file = await stored(files);
  if (!file) throw new WorkspaceError(`${files.root} is not a workspace — it has no ${WORKSPACE_FILE}.`);
  const { name } = file;
  let raw: Record<string, unknown>;
  try {
    raw = (parseYaml(file.text) ?? {}) as Record<string, unknown>;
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
  /** A day and what it is. Both are needed: a date with no name is a line
   *  nobody can read, and a name with no date has nowhere to go. */
  const dates: { on: string; name: string; hidden?: boolean }[] = [];
  if (Array.isArray(raw.dates)) {
    for (const entry of raw.dates as unknown[]) {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
      const row = entry as Record<string, unknown>;
      const on = typeof row.on === 'string' ? row.on.trim() : '';
      const named = typeof row.name === 'string' ? row.name.trim() : '';
      // Kept but not drawn. Absent is drawn, so a file says nothing in the
      // ordinary case and the key only appears where somebody turned one off.
      const hidden = row.hidden === true;
      if (/^\d{4}-\d{2}-\d{2}$/.test(on) && named) dates.push({ on, name: named, ...(hidden ? { hidden: true } : {}) });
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
    ...(dates.length > 0 ? { dates } : {}),
    ...(Object.keys(numbers).length > 0 ? { numbers } : {}),
  };
}

/** Say how long the project runs. Either end may be left empty, and then the
 *  work itself decides that end. */
export async function setSpan(files: Files, span: { from?: string; to?: string }): Promise<void> {
  const was = await readWorkspaceFile(files);
  await writeWorkspaceFile(files, { ...was, span: { from: span.from || undefined, to: span.to || undefined } });
}

/** Say which days are notable. The whole list at once: a row
 *  has no identity of its own — two of them may fall on the same day — so
 *  there is nothing to address a single edit to. */
export async function setDates(files: Files, dates: { on: string; name: string; hidden?: boolean }[]): Promise<void> {
  const was = await readWorkspaceFile(files);
  const kept = dates
    .map((d) => ({
      on: String(d.on ?? '').trim(),
      name: String(d.name ?? '').trim(),
      ...(d.hidden ? { hidden: true } : {}),
    }))
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d.on) && d.name);
  await writeWorkspaceFile(files, { ...was, dates: kept });
}

/** Give the workspace another name, keeping everything else it says about
 *  itself. Nothing inside it is named after it — an id, a module and a link
 *  all stand on their own — so this is only ever the label on the folder. */
export async function renameWorkspace(files: Files, name: string): Promise<void> {
  const was = await readWorkspaceFile(files);
  const next = name.trim();
  if (!next) throw new WorkspaceError('A workspace needs a name.');
  if (next !== was.name) await writeWorkspaceFile(files, { ...was, name: next });
}

export async function writeWorkspaceFile(files: Files, info: WorkspaceInfo): Promise<void> {
  const out: Record<string, unknown> = { format: FORMAT, name: info.name };
  const span = Object.fromEntries(Object.entries(info.span ?? {}).filter(([, v]) => v));
  if (Object.keys(span).length > 0) out.span = span;
  const dates = (info.dates ?? []).filter((d) => d.on && d.name);
  if (dates.length > 0) {
    out.dates = dates.map((d) => ({ on: d.on, name: d.name, ...(d.hidden ? { hidden: true } : {}) }));
  }
  // Sorted, so the file reads the same however the numbers were handed out.
  const numbers = Object.entries(info.numbers ?? {}).filter(([, n]) => n > 0).sort(([a], [b]) => a.localeCompare(b));
  if (numbers.length > 0) out.numbers = Object.fromEntries(numbers);
  await files.write(WORKSPACE_FILE, stringify(out, { lineWidth: 0 }));
  // One file, under one name: a folder carried forward from format 1 does not
  // keep a stale copy of what it used to say.
  await files.remove(LEGACY_FILE);
}
