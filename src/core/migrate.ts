import type { Files } from './files.ts';
import { APP_DIR } from './app.ts';
import {
  FORMAT, LEGACY_FILE, WORKSPACE_FILE, formatOf, readWorkspaceFile, writeWorkspaceFile,
} from './workspacefile.ts';

/** Bringing a workspace forward when the tool has moved on.
 *
 *  The tool is deployed, not installed: everyone is on the newest version the
 *  moment they load the page, while their files are whatever they last were.
 *  So the files have to be met where they are, every time one is opened.
 *
 *  A step is one change to what the format means, and says which of two kinds
 *  it is. Most are mechanical — a key renamed, a scalar that became a list, a
 *  file under a new name — and those run on their own, because asking somebody
 *  to approve a rename is asking them to approve something they cannot check.
 *  The rest need a person, because the tool would have to decide what someone
 *  meant, and a tool that guesses at that quietly is worse than one that
 *  stops.
 *
 *  Steps work on the text of the files, never on parsed items. Parsing applies
 *  the schema as it is *now*, which is exactly what the old file does not
 *  match — read an old module through the new definitions and a renamed
 *  attribute has already become a phantom link before the step ever sees it. */
export interface Step {
  /** The format a workspace is in once this step has been applied. */
  to: number;
  /** What changed, said to the person whose files these are. */
  what: string;
  /** Bring the files forward. Absent where that cannot be done without
   *  deciding something only a person can. What it touched does not have to
   *  be reported: it is writing through something that is listening. */
  run?: (files: Files) => Promise<void>;
  /** What that person has to do, where `run` is absent. */
  byHand?: string;
}

/** Every change to the format, in order. Nothing is ever removed from here: a
 *  workspace that has not been opened in a year starts wherever it left off
 *  and walks the whole way. */
export const STEPS: Step[] = [
  {
    to: 2,
    what: 'The workspace file is called workspace.yaml, where it used to be project.yaml.',
    async run(files) {
      const held = await files.read(LEGACY_FILE);
      if (held === null) return;
      await files.write(WORKSPACE_FILE, held);
      await files.remove(LEGACY_FILE);
    },
  },
  {
    to: 3,
    what: 'A work breakdown now goes two levels deep — a work package and the work in it. '
      + 'Anything that sat deeper than that is a work package of its own now, and still says '
      + 'everything it said before, so put each one back wherever it belongs.',
    async run(files) {
      // Named here rather than read from the schema, and read with a regular
      // expression rather than the loader, because a step is a record of one
      // change at the time it was made: "activities.md", and a parent written
      // under `parent`, are what the format said then. The schema is free to
      // move on without reaching back and rewriting history.
      await flatten(files, 'activities.md', 'parent', 2);
    },
  },
  {
    to: 4,
    what: 'The ways of reaching a party are now Teams, email, phone, WhatsApp and a meeting. '
      + 'Chat and video call have become Teams. Letter has gone, so a party reached only by post '
      + 'now says nothing about how it is reached, and a line of the communication plan that went '
      + 'by post now says nothing under How — set them to whichever of the five is true.',
    async run(files) {
      // Named here rather than read from the schema: a step is a record of
      // one change at the time it was made, and these are the words the
      // format used then.
      await rename(files, 'parties.md', ['channel', 'how'], {
        chat: 'teams', 'video call': 'teams', letter: '',
      });
    },
  },
  {
    to: 5,
    what: 'The work in a work package now has to run inside it: a part may not begin before '
      + 'its whole or end after it. A package that said a span of its own and did not cover '
      + 'everything in it has been widened to cover it, which is the span its bar was already '
      + 'drawn at — so nothing has moved on the chart. A package that said no span of its own '
      + 'says none still, and goes on taking its bar from what is in it.',
    async run(files) {
      // Named here rather than read from the schema: a step is a record of
      // one change at the time it was made, and "activities.md", `parent`,
      // `start` and `finish` are what the format said then.
      await widen(files, 'activities.md', 'parent', 'start', 'finish');
    },
  },
  {
    to: 6,
    what: 'Deliverables are called milestones. deliverables.md is milestones.md, and every '
      + 'D-\u2026 in it is now M-\u2026 \u2014 the same item, with the same number, under the letter the '
      + 'thing is now called. Links to them and references in prose have been moved with them, '
      + 'and so have saved views and diagram layouts. An id in a yaml block is a link and has '
      + 'been changed; an id typed into a sentence is prose and has been left alone, so check '
      + 'anywhere you wrote one out by hand. A D-\u2026 written down outside the workspace \u2014 in a '
      + 'commit message, a spreadsheet, an email \u2014 no longer finds anything.',
    async run(files) {
      // Named here rather than read from the schema: a step is a record of
      // one change at the time it was made. These eleven are the modules the
      // format had then, "deliverables.md" is what the module was called, and
      // D and M are the labels on either side of the change.
      const MODULES = [
        'parties.md', 'risks.md', 'activities.md', 'deliverables.md', 'stakeholders.md',
        'needs.md', 'concepts.md', 'requirements.md', 'concerns.md', 'decisions.md', 'tests.md',
      ];
      await relabel(files, MODULES, 'deliverables.md', 'milestones.md', 'deliverable', 'milestone', 'D', 'M');
    },
  },
];

/** Put new words in place of old ones, under the given keys, in a module.
 *
 *  Only those keys, and only whole values: a key written `how: letter` and a
 *  description that happens to mention a letter are not the same thing, and a
 *  step that cannot tell them apart will eventually prove it on somebody's
 *  prose. A value mapped to the empty string is dropped — it goes from a list
 *  and leaves a lone value blank, which reads as "not recorded" rather than
 *  as a word the tool no longer knows. */
async function rename(
  files: Files,
  module: string,
  keys: string[],
  words: Record<string, string>,
): Promise<void> {
  const text = await files.read(module);
  if (text === null) return;

  /** The new words for a value, which may be one or a list of them. A word
   *  with no successor drops out; the rest keep the order they were in. */
  const put = (held: string): string[] => {
    const now: string[] = [];
    for (const one of held.split(',').map((w) => w.trim()).filter(Boolean)) {
      const to = one in words ? words[one] : one;
      if (to && !now.includes(to)) now.push(to);
    }
    return now;
  };

  const out: string[] = [];
  for (const line of text.split('\n')) {
    // A key on a line of its own, in an item's own block. Where nothing is
    // left to say, the line goes: an absent key reads as "not recorded",
    // while `channel: []` reads as somebody having answered "none".
    const own = /^(\s*)([A-Za-z_]\w*):[ \t]*(.*)$/.exec(line);
    if (own && keys.includes(own[2])) {
      const list = own[3].trim().startsWith('[');
      const now = put(list ? own[3].trim().slice(1, -1) : own[3]);
      if (now.length > 0) out.push(`${own[1]}${own[2]}: ${list ? `[${now.join(', ')}]` : now[0]}`);
      continue;
    }
    // The same keys inside a flow row — `{ with: P-1, how: meeting, … }`.
    // Here the key stays and its value empties, because taking the key out
    // would take a comma or a brace with it.
    out.push(keys.reduce((held, key) => held.replace(
      new RegExp(`([{,][ \\t]*)${key}:[ \\t]*([^,}\\n]*)`, 'g'),
      (_all, lead: string, value: string) => `${lead}${key}: ${put(value)[0] ?? ''}`,
    ), line));
  }

  const held = out.join('\n');
  if (held !== text) await files.write(module, held);
}

/** Bring a module's breakdown within `depth` levels by cutting the parent off
 *  anything sitting deeper, which lifts it — and everything under it — to the
 *  top level. Nothing is deleted and nothing is moved: an item that was too
 *  deep to draw is still every word it was, standing on its own.
 *
 *  The shallowest offenders go first, and then it looks again, so a chain of
 *  any length comes down one level at a time and keeps the pairs it had rather
 *  than breaking into strangers.
 *
 *  Only the one line goes. Rewriting the block through a yaml library would
 *  reflow every other key in it, and a migration that reformats what it did
 *  not come for is a migration nobody can read the diff of. */
async function flatten(files: Files, module: string, role: string, depth: number): Promise<void> {
  const text = await files.read(module);
  if (text === null) return;
  const lines = text.split('\n');

  /** Which line of the file says what each item is part of. An item is a
   *  `## heading` and the fence under it; the id is whichever `id:` that fence
   *  carries, and both keys are read as plain lines because that is all they
   *  are at this format. */
  const said = new Map<string, number>();
  const ids = new Set<string>();
  let id = '';
  lines.forEach((line, at) => {
    const key = /^(\w+):\s*(.*?)\s*$/.exec(line);
    if (!key) return;
    if (key[1] === 'id') { id = key[2]; ids.add(id); } else if (key[1] === role && id) said.set(id, at);
  });

  const parentOf = (of: string): string | undefined => {
    const at = said.get(of);
    return at === undefined ? undefined : /^\w+:\s*(.*?)\s*$/.exec(lines[at])![1];
  };
  /** How many levels sit above an item, counting itself. An item whose parent
   *  is not in the file, or is part of a loop, is on the top level — read the
   *  same way as levelOf in tree.ts, so the step and the views agree about
   *  what is too deep. */
  const levelOf = (of: string): number => {
    const seen = new Set([of]);
    let level = 1;
    let at = of;
    for (;;) {
      const up = parentOf(at);
      if (!up || !ids.has(up) || seen.has(up)) return level;
      seen.add(up);
      level += 1;
      at = up;
    }
  };

  const cut = new Set<number>();
  for (;;) {
    const over = [...said.keys()].filter((of) => levelOf(of) > depth);
    if (over.length === 0) break;
    const highest = Math.min(...over.map(levelOf));
    const going = over.filter((of) => levelOf(of) === highest);
    for (const of of going) {
      cut.add(said.get(of)!);
      // Taken out of the reading as well as the file, so the next pass sees
      // the shape the file will have rather than the one it had.
      said.delete(of);
    }
  }
  if (cut.size === 0) return;
  await files.write(module, lines.filter((_, at) => !cut.has(at)).join('\n'));
}

/** Widen anything that holds others until it covers them, where it says a span
 *  of its own at all. One that says none is left alone: it is not claiming a
 *  window its parts have to sit in, and its bar goes on being read off them.
 *
 *  The span each one ends up with is the span its bar was already drawn at —
 *  the earliest thing in it to the latest — so a chart looks the same after
 *  this step as before it. What changes is that the file now says what the
 *  chart was showing, which is what the rule is read against.
 *
 *  Repeated until nothing moves, so a widening that is itself inside
 *  something carries on up rather than stopping one level short.
 *
 *  Only the two values go. Rewriting the block through a yaml library would
 *  reflow every other key in it, and a migration that reformats what it did
 *  not come for is a migration nobody can read the diff of. */
async function widen(
  files: Files,
  module: string,
  role: string,
  from: string,
  to: string,
): Promise<void> {
  const text = await files.read(module);
  if (text === null) return;
  const lines = text.split('\n');

  /** Which line of the file carries each of an item's keys. Read as plain
   *  lines, because at this format that is all they are. */
  const at = new Map<string, Map<string, number>>();
  let id = '';
  lines.forEach((line, n) => {
    const key = /^(\w+):\s*(.*?)\s*$/.exec(line);
    if (!key) return;
    if (key[1] === 'id') { id = key[2]; at.set(id, new Map([['id', n]])); } else if (id) {
      at.get(id)?.set(key[1], n);
    }
  });

  /** A key's value as the lines now stand, which is how a second pass reads
   *  what the first one wrote. */
  const value = (of: string, key: string): string | null => {
    const n = at.get(of)?.get(key);
    return n === undefined ? null : /^\w+:\s*(.*?)\s*$/.exec(lines[n])![1];
  };
  const put = (of: string, key: string, held: string) => {
    const n = at.get(of)!.get(key)!;
    lines[n] = `${key}: ${held}`;
  };
  /** A plain YYYY-MM-DD compares as a string exactly as it does as a date,
   *  so nothing here has to become a number and come back. */
  const dated = (held: string | null) => (held && /^\d{4}-\d{2}-\d{2}$/.test(held) ? held : null);

  let moved = false;
  for (;;) {
    let again = false;
    for (const of of at.keys()) {
      const own = { from: dated(value(of, from)), to: dated(value(of, to)) };
      if (!own.from || !own.to) continue;
      let { from: lo, to: hi } = own;
      for (const other of at.keys()) {
        if (value(other, role) !== of) continue;
        const childFrom = dated(value(other, from));
        const childTo = dated(value(other, to));
        if (childFrom && childFrom < lo) lo = childFrom;
        if (childTo && childTo > hi) hi = childTo;
      }
      if (lo !== own.from) { put(of, from, lo); again = true; }
      if (hi !== own.to) { put(of, to, hi); again = true; }
    }
    if (!again) break;
    moved = true;
  }

  if (moved) await files.write(module, lines.join('\n'));
}

/** An artifact renamed: its module, the word its references are written with,
 *  and the letter its ids carry.
 *
 *  An id is the one thing this tool otherwise promises never changes, so when
 *  it does change it has to change *everywhere at once*, and the places it
 *  can be hiding are worth naming: the module's own `id:`, a link to it from
 *  another module's yaml, a saved view's list of items, a diagram layout's
 *  keys, and the workspace's count of how many have been handed out.
 *
 *  Ids are moved inside fenced yaml only. There an id is a link and nothing
 *  else, so changing it is safe. In prose it is a letter and a number someone
 *  typed, which might be this tool's id and might be a drawing number, and a
 *  migration that guesses at that quietly is the kind this file exists to
 *  avoid. References written the tool's own way — `@deliverable.gates` — are
 *  unambiguous wherever they sit, so those move everywhere. */
async function relabel(
  files: Files, modules: string[],
  module: string, renamed: string,
  word: string, became: string,
  label: string, letter: string,
): Promise<void> {
  const ids = new RegExp(`\\b${label}-(\\d+)\\b`, 'g');
  const refs = new RegExp(`@${word}\\.(?=[A-Za-z0-9])`, 'g');
  const inYaml = (text: string) => text
    .split(/(```[\s\S]*?```)/g)
    .map((piece) => (piece.startsWith('```') ? piece.replace(ids, `${letter}-$1`) : piece))
    .join('');
  const wholly = (text: string) => text.replace(ids, `${letter}-$1`).replace(refs, `@${became}.`);

  for (const path of modules) {
    const held = await files.read(path);
    if (held === null) continue;
    const next = inYaml(held).replace(refs, `@${became}.`);
    if (path === module) {
      await files.write(renamed, next);
      await files.remove(module);
    } else if (next !== held) {
      await files.write(path, next);
    }
  }

  // A saved view and a diagram layout are yaml through and through, and are
  // kept under the artifact's own key, so both the name and the contents move.
  for (const dir of ['layouts', 'views']) {
    const at = `${APP_DIR}/${dir}/${word}.yaml`;
    const held = await files.read(at);
    if (held === null) continue;
    await files.write(`${APP_DIR}/${dir}/${became}.yaml`, wholly(held));
    await files.remove(at);
  }

  // The count of ids handed out is kept against the letter, so it moves too —
  // otherwise the next one made would be M-1 over the top of an M-1 that is
  // already there.
  const info = await readWorkspaceFile(files);
  const numbers = info.numbers;
  if (numbers && label in numbers) {
    const { [label]: held, ...rest } = numbers;
    await writeWorkspaceFile(files, { ...info, numbers: { ...rest, [letter]: held } });
  }
}

/** Where a workspace stands against the tool reading it. */
export interface Compatibility {
  /** The format the files are in, and the one the tool writes. */
  from: number;
  to: number;
  /** Written by a newer tool than this one, which is not something to fix
   *  here: the files know more than the code does. */
  ahead: boolean;
  /** What it still needs, in order. */
  pending: Step[];
  /** Of those, the ones a person has to do. Nothing is applied while any of
   *  these are outstanding: half a migration is worse than none. */
  byHand: Step[];
}

export async function inspect(files: Files): Promise<Compatibility> {
  const from = (await formatOf(files)) ?? FORMAT;
  const pending = STEPS.filter((s) => s.to > from && s.to <= FORMAT).sort((a, b) => a.to - b.to);
  return {
    from,
    to: FORMAT,
    ahead: from > FORMAT,
    pending,
    byHand: pending.filter((s) => !s.run),
  };
}

/** What a workspace held before it was brought forward, kept beside it.
 *
 *  One file rather than a folder of copies: it is not markdown and not yaml,
 *  so nothing that walks a workspace mistakes it for part of one, and putting
 *  it back is reading one thing. */
export function backupPath(from: number): string {
  return `${APP_DIR}/before-format-${from}.json`;
}

export interface Brought {
  from: number;
  to: number;
  /** The steps that ran, for telling someone what happened to their files. */
  applied: Step[];
  touched: string[];
  /** Where what they held before was put, or null where nothing was touched. */
  backup: string | null;
}

/** Bring a workspace up to the format this tool writes.
 *
 *  Refuses outright rather than doing the part it can, where any step needs a
 *  person: a workspace halfway between two formats is in neither, and the file
 *  would then claim a format its contents do not match. */
export async function bringForward(files: Files): Promise<Brought> {
  const standing = await inspect(files);
  if (standing.ahead) {
    throw new Error(`This workspace is in format ${standing.from}, newer than this tool reads (${FORMAT}).`);
  }
  if (standing.byHand.length > 0) {
    throw new Error(`This workspace needs ${standing.byHand.length === 1 ? 'a change' : 'changes'} only you can make.`);
  }
  if (standing.pending.length === 0) {
    return { from: standing.from, to: standing.to, applied: [], touched: [], backup: null };
  }

  const before: Record<string, string | null> = {};
  const watched = recording(files, before);

  const applied: Step[] = [];
  for (const step of standing.pending) {
    await step.run!(watched);
    applied.push(step);
  }

  // Said last, so a workspace only claims the new format once it is in it.
  const info = await readWorkspaceFile(watched);
  await writeWorkspaceFile(watched, info);

  const backup = backupPath(standing.from);
  await files.write(backup, JSON.stringify({ format: standing.from, files: before }, null, 2));
  return { from: standing.from, to: standing.to, applied, touched: Object.keys(before), backup };
}

/** The same files, keeping what each one held the first time it was written
 *  to or taken away. A step cannot forget to report what it touched, because
 *  it is not asked to: what it touched is whatever it wrote. */
function recording(files: Files, before: Record<string, string | null>): Files {
  const keep = async (path: string) => {
    if (!(path in before)) before[path] = await files.read(path);
  };
  return {
    root: files.root,
    read: (path) => files.read(path),
    async write(path, text) { await keep(path); await files.write(path, text); },
    async remove(path) { await keep(path); await files.remove(path); },
  };
}

/** Put a workspace back as it was before it was brought forward. The backup
 *  holds what every file it touched held, including the ones it made — those
 *  are recorded as having held nothing, so putting it back takes them away. */
export async function putBack(files: Files, backup: string): Promise<string[]> {
  const text = await files.read(backup);
  if (text === null) throw new Error(`No ${backup} to put back.`);
  const held = (JSON.parse(text) as { files?: Record<string, string | null> }).files ?? {};
  for (const [path, was] of Object.entries(held)) {
    if (was === null) await files.remove(path); else await files.write(path, was);
  }
  await files.remove(backup);
  return Object.keys(held);
}
