import type { Files } from './files.ts';

/** What a workspace held, and putting it back.
 *
 *  An edit is taken back by writing the files it changed back as they were,
 *  whatever the edit was — which is why undo needs no knowledge of any
 *  operation, and why a new operation gets undo for free. Taking the snapshot
 *  needs to know which files a workspace is made of, so that stays with the
 *  host; putting one back is reading and writing, so it lives here. */
export type Snapshot = Record<string, string | null>;

/** The paths that differ between two snapshots, either way round. */
export function changed(before: Snapshot, after: Snapshot): string[] {
  const paths = new Set([...Object.keys(before), ...Object.keys(after)]);
  return [...paths].filter((rel) => (before[rel] ?? null) !== (after[rel] ?? null));
}

/** Put files back as they were, refusing when one has moved on since — an
 *  undo that overwrote someone else's edit would be worse than no undo.
 *
 *  Every path is checked before anything is written: half an undo is worse
 *  than none. A path that climbs out of the workspace is refused outright,
 *  since nothing in here has any business above its own root. */
export async function restoreFiles(files: Files, was: Snapshot, expected: Snapshot): Promise<void> {
  for (const rel of Object.keys(was)) {
    if (rel.split('/').includes('..')) throw new Error(`"${rel}" is outside the workspace.`);
    const now = await files.read(rel);
    if (rel in expected && now !== (expected[rel] ?? null)) {
      throw new Error(`${rel} has changed since; undoing would overwrite it.`);
    }
  }
  for (const [rel, text] of Object.entries(was)) {
    if (text === null) await files.remove(rel);
    else await files.write(rel, text);
  }
}
