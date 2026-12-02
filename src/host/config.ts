import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { APP_KEY } from '../core/app.ts';

/** App configuration, kept in the user's config directory and never inside a
 *  workspace. A workspace folder stays portable: nothing about which workspaces this
 *  machine has opened belongs in it. */
const CONFIG_DIR = join(process.env.XDG_CONFIG_HOME ?? join(homedir(), '.config'), APP_KEY);
const CONFIG_FILE = join(CONFIG_DIR, 'config.json');

export interface AppConfig {
  current?: string;
  recent: string[];
}

export function readConfig(): AppConfig {
  try {
    const raw = JSON.parse(readFileSync(CONFIG_FILE, 'utf8')) as Partial<AppConfig>;
    return { current: raw.current, recent: Array.isArray(raw.recent) ? raw.recent : [] };
  } catch {
    return { recent: [] };
  }
}

export function writeConfig(config: AppConfig): void {
  mkdirSync(dirname(CONFIG_FILE), { recursive: true });
  writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2), 'utf8');
}

/** Record a workspace as current, keeping the most recent ten that still exist. */
export function rememberWorkspace(path: string): AppConfig {
  const config = readConfig();
  const recent = [path, ...config.recent.filter((p) => p !== path)]
    .filter((p) => existsSync(p))
    .slice(0, 10);
  const next = { current: path, recent };
  writeConfig(next);
  return next;
}
