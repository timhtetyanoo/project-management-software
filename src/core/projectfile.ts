import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse as parseYaml, stringify } from 'yaml';
import { APP_DIR } from './app.ts';

/** What a project says about itself: its name and a line on what it is. What
 *  it holds is the tool's to define, so this file is all a folder needs to be
 *  a project. `format` names the version of the tool's format the project was
 *  written in, so a later change to that format can tell which projects to
 *  bring forward. */
export const PROJECT_FILE = join(APP_DIR, 'project.yaml');
export const FORMAT = 1;

export interface ProjectInfo {
  name: string;
  description?: string;
}

export class ProjectError extends Error {}

export function readProjectFile(root: string): ProjectInfo {
  const file = join(root, PROJECT_FILE);
  if (!existsSync(file)) throw new ProjectError(`${root} is not a project — it has no ${PROJECT_FILE}.`);
  let raw: Record<string, unknown>;
  try {
    raw = (parseYaml(readFileSync(file, 'utf8')) ?? {}) as Record<string, unknown>;
  } catch (err) {
    throw new ProjectError(`Could not read ${PROJECT_FILE}: ${(err as Error).message}`);
  }
  const format = Number(raw.format ?? FORMAT);
  if (format > FORMAT) {
    throw new ProjectError(`${PROJECT_FILE} is in format ${format}, newer than this tool reads (${FORMAT}).`);
  }
  return {
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : 'Untitled project',
    description: typeof raw.description === 'string' ? raw.description : undefined,
  };
}

export function writeProjectFile(root: string, info: ProjectInfo): void {
  const out: Record<string, unknown> = { format: FORMAT, name: info.name };
  if (info.description) out.description = info.description;
  writeFileSync(join(root, PROJECT_FILE), stringify(out, { lineWidth: 0 }), 'utf8');
}
