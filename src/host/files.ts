import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import type { Files } from '../core/files.ts';

/** The engine's files, on this machine.
 *
 *  Synchronous underneath, since node's own calls are, and promised on the
 *  outside because the interface has to suit an implementation that cannot be
 *  synchronous. Nothing is gained by making the node side pretend to wait, and
 *  nothing is lost by its promises resolving at once. */
export function filesAt(path: string): Files {
  const root = resolve(path);
  const at = (rel: string) => join(root, rel);
  return {
    root,
    async read(rel) {
      const file = at(rel);
      return existsSync(file) ? readFileSync(file, 'utf8') : null;
    },
    async write(rel, text) {
      const file = at(rel);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, text, 'utf8');
    },
    async remove(rel) {
      rmSync(at(rel), { force: true });
    },
  };
}
