import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse as parseYaml } from 'yaml';
import { SCHEMA_PATH } from './schema.ts';
import { APP_DIR } from './app.ts';

const PRESET_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../../presets');

export function listPresets(): string[] {
  return ['starter'];
}

/** Create a project in `path`: copy a preset schema in and scaffold an empty
 *  module per artifact it declares.
 *
 *  A preset is an app asset; the copy is project data the project then owns.
 *  Nothing reaches back into the preset at runtime, so editing a project's
 *  schema never affects the app or any other project. */
export function initProject(path: string, name: string, preset = 'starter'): string {
  const root = resolve(path);
  if (!existsSync(root)) mkdirSync(root, { recursive: true });
  if (existsSync(join(root, SCHEMA_PATH))) {
    throw new Error(`${root} is already a project.`);
  }

  const source = join(PRESET_DIR, `${preset}.yaml`);
  if (!existsSync(source)) throw new Error(`No such preset: ${preset}`);

  const schemaText = readFileSync(source, 'utf8').replace('PROJECT_NAME', name || 'Untitled project');
  mkdirSync(join(root, APP_DIR), { recursive: true });
  writeFileSync(join(root, SCHEMA_PATH), schemaText, 'utf8');

  const schema = parseYaml(schemaText) as { 'artifacts': Record<string, any> };
  for (const def of Object.values(schema['artifacts'] ?? {})) {
    const file = join(root, def.module);
    if (existsSync(file)) continue;
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, `---\nartifact: ${keyOf(schema, def)}\nmodule: ${def.plural ?? def.name}\n---\n`, 'utf8');
  }

  return root;
}

function keyOf(schema: { 'artifacts': Record<string, any> }, def: unknown): string {
  return Object.entries(schema['artifacts']).find(([, d]) => d === def)?.[0] ?? '';
}
