import { parse as parseYaml } from 'yaml';
import type { Diagnostic, Item, ArtifactDef, Link } from './types.ts';

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;
const YAML_BLOCK = /^```ya?ml\r?\n([\s\S]*?)\r?\n```[ \t]*$/m;
/** An item's id: its artifact's label, a dash, a number — `C-3`, `SH-12`. */
export const ID_PATTERN = /^([A-Za-z]+)-([1-9]\d*)$/;

const INLINE_LINK = /\[\[([A-Za-z][\w-]*):([\w-]+)\]\]/g;

export interface ParsedModule {
  artifact: string;
  /** The module's display name from frontmatter. */
  name?: string;
  /** Prose between the frontmatter and the first `##`. Kept so writing the
   *  module back does not silently delete it. */
  preamble: string;
  items: Item[];
  diagnostics: Diagnostic[];
}

/** Parse one module file. Knows the file shape, not the schema — unknown
 *  attributes and unresolved links are checked later, against the schema. */
export function parseModule(
  source: string,
  moduleFile: string,
  artifactDef: ArtifactDef | undefined,
): ParsedModule {
  const diagnostics: Diagnostic[] = [];
  const text = source.replace(/\r\n/g, '\n');

  const fm = text.match(FRONTMATTER);
  let artifact = artifactDef?.key ?? '';
  let name: string | undefined;
  if (fm) {
    const front = (parseYaml(fm[1]) ?? {}) as Record<string, any>;
    if (front['artifact']) artifact = String(front['artifact']);
    if (front.module) name = String(front.module);
  } else {
    diagnostics.push({ severity: 'error', module: moduleFile, line: 1, message: 'Module has no frontmatter, so its artifact is unknown.' });
  }

  const bodyStart = fm ? fm[0].length : 0;
  const lineOffset = countLines(text.slice(0, bodyStart));
  const body = text.slice(bodyStart);

  const items: Item[] = [];
  const { preamble, sections } = splitSections(body, lineOffset);
  for (const section of sections) {
    const item = readItem(section, artifact, artifactDef, moduleFile, items.length, diagnostics);
    if (item) items.push(item);
  }

  assignRefs(items, artifactDef);
  return { artifact, name, preamble, items, diagnostics };
}

interface Section {
  title: string;
  content: string;
  line: number;
}

/** Split a module body on `##` headings. Anything before the first heading is
 *  module-level prose, returned separately so it survives a write-back. */
function splitSections(body: string, lineOffset: number): { preamble: string; sections: Section[] } {
  const lines = body.split('\n');
  const sections: Section[] = [];
  let current: Section | null = null;
  let preamble = '';
  let inFence = false;

  lines.forEach((line, i) => {
    if (/^\s*```/.test(line)) inFence = !inFence;
    const heading = !inFence && /^##\s+(.*\S)\s*$/.exec(line);
    if (heading) {
      if (current) sections.push(current);
      current = { title: heading[1], content: '', line: lineOffset + i + 1 };
    } else if (current) {
      current.content += line + '\n';
    } else {
      preamble += line + '\n';
    }
  });
  if (current) sections.push(current);
  return { preamble: preamble.trim(), sections };
}

function readItem(
  section: Section,
  artifact: string,
  artifactDef: ArtifactDef | undefined,
  moduleFile: string,
  position: number,
  diagnostics: Diagnostic[],
): Item | null {
  const block = section.content.match(YAML_BLOCK);
  let fields: Record<string, any> = {};
  if (block) {
    try {
      fields = (parseYaml(block[1]) ?? {}) as Record<string, any>;
    } catch (err) {
      diagnostics.push({
        severity: 'error', module: moduleFile, line: section.line,
        message: `"${section.title}" has a yaml block that does not parse: ${(err as Error).message}`,
      });
    }
  } else {
    diagnostics.push({
      severity: 'error', module: moduleFile, line: section.line,
      message: `"${section.title}" has no yaml block, so it has no id.`,
    });
  }

  // The id is the item's number as the tool shows it — `C-3` — and the only
  // identity an item has: links, relations, layouts and views all point at it.
  // The number is read back out of it for allocation and sorting. An item
  // with no id yet gets the next free number on load and keeps it from its
  // first save, so a hand-written section needs nothing but a heading.
  const raw = fields.id == null ? '' : String(fields.id).trim();
  let ref = 0; // 0 means unallocated; assignRefs gives it one.
  if (raw) {
    const m = ID_PATTERN.exec(raw);
    const label = artifactDef?.label;
    if (!m || (label && m[1] !== label)) {
      diagnostics.push({
        severity: 'error', module: moduleFile, line: section.line,
        message: label
          ? `"${section.title}" has id "${raw}"; ids in this module look like ${label}-1.`
          : `"${section.title}" has id "${raw}", which is not a label and a number.`,
      });
      return null;
    }
    ref = Number(m[2]);
  }

  const description = (block ? section.content.replace(block[0], '') : section.content).trim();

  const links: Link[] = [];
  const attributes: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(fields)) {
    if (key === 'id') continue;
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
  let next = items.reduce((max, i) => Math.max(max, i.ref), 0) + 1;
  for (const item of items) {
    if (item.ref === 0) {
      item.ref = next++;
      item.id = artifactDef ? `${artifactDef.label}-${item.ref}` : String(item.ref);
    }
  }
}

function countLines(s: string): number {
  return s === '' ? 0 : s.split('\n').length - 1;
}
