import { marked, type Token, type Tokens } from 'marked';
import { parse as parseYaml } from 'yaml';
import type { Diagnostic, Item, ArtifactDef, Link, PlanRow } from './types.ts';
import { kindOfLabel, labelFor, labelsOf } from './types.ts';
import { RELATIONS_TITLE, readRelationsSection } from './relations.ts';
import { readPlanSection } from './plan.ts';

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;
/** An item's id: its artifact's label, a dash, a number — `C-3`, `SH-12`. */
export const ID_PATTERN = /^([A-Za-z]+)-([1-9]\d*)$/;

const INLINE_LINK = /\[\[([A-Za-z][\w-]*):([\w-]+)\]\]/g;

export interface ParsedModule {
  /** Prose before the first `##`. Kept so writing the module back does not
   *  silently delete it. */
  preamble: string;
  items: Item[];
  /** Prose written under the Relations heading, beside the list. Kept for the
   *  same reason as the preamble: writing the module back must not delete what
   *  someone wrote. */
  relationsNote: string;
  /** The artifact's plan, where it declares one, and any prose beside it. */
  plan: PlanRow[];
  planNote: string;
  diagnostics: Diagnostic[];
}

/** Parse one module file. Which artifact it holds is the tool's to say — the
 *  file is named for it — so the file itself is only items. Knows the file's
 *  shape, not the rules: unknown attributes and unresolved links are checked
 *  later, against the definitions. */
export function parseModule(source: string, artifactDef: ArtifactDef): ParsedModule {
  const diagnostics: Diagnostic[] = [];
  const moduleFile = artifactDef.module;
  const text = source.replace(/\r\n/g, '\n');

  // A header from before the format was the tool's said which artifact the
  // file held. The filename says that now; skip it, and the next save drops it.
  const fm = text.match(FRONTMATTER);
  const bodyStart = fm ? fm[0].length : 0;
  const lineOffset = countLines(text.slice(0, bodyStart));
  const body = text.slice(bodyStart);

  const { preamble, sections, relations, plan } = readBlocks(body, lineOffset, artifactDef.plan?.title);

  const items: Item[] = [];
  for (const section of sections) {
    const item = readItem(section, artifactDef.key, artifactDef, moduleFile, items.length, diagnostics);
    if (item) items.push(item);
  }

  assignRefs(items, artifactDef);
  if (relations) diagnostics.push(...readRelationsSection(relations.yaml, relations.line, artifactDef, items));

  let rows: PlanRow[] = [];
  if (artifactDef.plan && plan) {
    const read = readPlanSection(plan.yaml, plan.line, artifactDef, artifactDef.plan);
    rows = read.rows;
    diagnostics.push(...read.diagnostics);
  }
  return {
    preamble, items, relationsNote: relations?.note ?? '',
    plan: rows, planNote: plan?.note ?? '', diagnostics,
  };
}

/** A module-level section: its yaml block, and whatever prose sits beside it. */
interface Block { yaml: string | null; note: string; line: number }

/** One item as found in the file, before its fields are read. */
interface Section {
  title: string;
  line: number;
  /** The yaml block directly under the heading, if there is one. */
  fields: string | null;
  description: string;
}

/** Read the module as markdown blocks, not as lines.
 *
 *  A markdown parser already knows what is a heading and what only looks like
 *  one — inside a fenced or indented code block, a quote, a list — so the
 *  structure is read the way any markdown reader would show it:
 *
 *  - a level-2 heading starts an item;
 *  - a yaml code block straight after it is the item's fields;
 *  - everything else until the next level-2 heading is its description, so
 *    a description can have `###` headings of its own;
 *  - a level-1 "Relations" heading starts the relations list;
 *  - anything before the first of these is the module's preamble.
 *
 *  Each block keeps its exact source, and prose is rebuilt from that rather
 *  than re-rendered, so a file reads back byte for byte. */
function readBlocks(body: string, lineOffset: number, planTitle?: string): {
  preamble: string;
  sections: Section[];
  relations: Block | null;
  plan: Block | null;
} {
  const tokens = marked.lexer(body);
  const preamble: string[] = [];
  const sections: Section[] = [];
  let relations: Block | null = null;
  let plan: Block | null = null;

  let into: 'preamble' | 'item' | 'block' = 'preamble';
  /** The module-level block being read, where one is. */
  let block: Block | null = null;
  let item: { title: string; line: number; fields: string | null; parts: string[]; open: boolean } | null = null;
  const close = () => {
    if (item) sections.push({ title: item.title, line: item.line, fields: item.fields, description: item.parts.join('').trim() });
    item = null;
  };

  let line = lineOffset + 1;
  for (const token of tokens as Token[]) {
    const at = line;
    line += countLines(token.raw);

    if (token.type === 'heading') {
      const heading = token as Tokens.Heading;
      if (heading.depth === 2) {
        close();
        item = { title: heading.text.trim(), line: at, fields: null, parts: [], open: true };
        into = 'item';
        continue;
      }
      if (heading.depth === 1 && heading.text.trim() === RELATIONS_TITLE) {
        close();
        relations = { yaml: null, note: '', line: at };
        block = relations;
        into = 'block';
        continue;
      }
      if (heading.depth === 1 && planTitle && heading.text.trim() === planTitle) {
        close();
        plan = { yaml: null, note: '', line: at };
        block = plan;
        into = 'block';
        continue;
      }
    }

    if (into === 'item' && item) {
      const current: { fields: string | null; parts: string[]; open: boolean } = item;
      // The fields are the block right under the heading; blank lines between
      // are allowed, anything else closes the chance.
      if (current.open) {
        if (token.type === 'space') continue;
        const code = token as Tokens.Code;
        if (token.type === 'code' && /^ya?ml$/i.test(code.lang ?? '')) {
          current.fields = code.text;
          current.open = false;
          continue;
        }
        current.open = false;
      }
      current.parts.push(token.raw);
    } else if (into === 'block' && block) {
      // The list is the section's yaml block; the first one is taken, and
      // anything else written there is kept as it was.
      const code = token as Tokens.Code;
      if (block.yaml === null && token.type === 'code' && /^ya?ml$/i.test(code.lang ?? '')) block.yaml = code.text;
      else block.note += token.raw;
    } else {
      preamble.push(token.raw);
    }
  }
  close();
  if (relations) relations.note = relations.note.trim();
  if (plan) plan.note = plan.note.trim();
  return { preamble: preamble.join('').trim(), sections, relations, plan };
}

function readItem(
  section: Section,
  artifact: string,
  artifactDef: ArtifactDef | undefined,
  moduleFile: string,
  position: number,
  diagnostics: Diagnostic[],
): Item | null {
  let fields: Record<string, any> = {};
  if (section.fields !== null) {
    try {
      fields = (parseYaml(section.fields) ?? {}) as Record<string, any>;
    } catch (err) {
      diagnostics.push({
        severity: 'error', module: moduleFile, line: section.line,
        message: `"${section.title}" has a yaml block that does not parse: ${(err as Error).message}`,
      });
    }
  }
  // No yaml block is fine: a heading alone is an item, numbered on load.

  // The id is the item's number as the tool shows it — `C-3` — and the only
  // identity an item has: links, relations, layouts and views all point at it.
  // The number is read back out of it for allocation and sorting. An item
  // with no id yet gets the next free number on load and keeps it from its
  // first save, so a hand-written section needs nothing but a heading.
  const raw = fields.id == null ? '' : String(fields.id).trim();
  let ref = 0; // 0 means unallocated; assignRefs gives it one.
  let kind: string | undefined;
  if (raw) {
    const m = ID_PATTERN.exec(raw);
    const labels = artifactDef ? labelsOf(artifactDef) : [];
    if (!m || (labels.length > 0 && !labels.includes(m[1]))) {
      diagnostics.push({
        severity: 'error', module: moduleFile, line: section.line,
        message: labels.length > 0
          ? `"${section.title}" has id "${raw}"; ids in this module look like ${labels.map((l) => `${l}-1`).join(' or ')}.`
          : `"${section.title}" has id "${raw}", which is not a label and a number.`,
      });
      return null;
    }
    ref = Number(m[2]);
    kind = artifactDef ? kindOfLabel(artifactDef, m[1]) : undefined;
  }

  const description = section.description;

  const links: Link[] = [];
  const attributes: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(fields)) {
    if (key === 'id') continue;
    if (key === 'tag') continue;
    if (artifactDef && key in artifactDef.attributes) {
      attributes[key] = value;
    } else {
      // Not a declared attribute, so read it as a trace link. Whether the role
      // actually exists is the schema check's business, not the parser's.
      for (const target of Array.isArray(value) ? value : [value]) {
        if (target == null) continue;
        // A link is written as a bare id until it needs to say more, and then
        // as a map with `to` and whatever else. Both shapes mean one link.
        if (typeof target === 'object') {
          const entry = target as Record<string, unknown>;
          if (entry.to == null) continue;
          const link: Link = { role: key, to: String(entry.to), where: 'yaml' };
          const m = entry.multiplicity as Record<string, unknown> | undefined;
          if (m && typeof m === 'object') {
            const source = m.source == null ? undefined : String(m.source);
            const target_ = m.target == null ? undefined : String(m.target);
            if (source || target_) link.multiplicity = { source, target: target_ };
          }
          links.push(link);
        } else {
          links.push({ role: key, to: String(target), where: 'yaml' });
        }
      }
    }
  }

  for (const match of description.matchAll(INLINE_LINK)) {
    links.push({ role: match[1], to: match[2], where: 'inline' });
  }

  return {
    id: raw,
    ...(kind ? { kind } : {}),
    tag: fields.tag == null ? '' : String(fields.tag).trim(),
    artifact,
    title: section.title,
    description,
    attributes,
    links,
    ref,
    position,
    line: section.line,
  };
}

/** Number any item that lacks one, continuing above the highest already in the
 *  module so an existing number is never reused. Hand-written items keep the
 *  number from their first save, since the serializer always writes `id`. */
function assignRefs(items: Item[], artifactDef: ArtifactDef | undefined): void {
  // Each label counts on its own: FR-3 and QR-3 are different items. One with
  // no id takes the first kind.
  const label = artifactDef ? labelFor(artifactDef) : '';
  const kind = artifactDef?.kinds?.[0]?.key;
  let next = items.filter((i) => i.id.startsWith(`${label}-`)).reduce((max, i) => Math.max(max, i.ref), 0) + 1;
  for (const item of items) {
    if (item.ref === 0) {
      item.ref = next++;
      item.id = artifactDef ? `${label}-${item.ref}` : String(item.ref);
      if (kind) item.kind = kind;
    }
  }
}

function countLines(s: string): number {
  return s === '' ? 0 : s.split('\n').length - 1;
}
