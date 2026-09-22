import type { ArtifactDef } from './types.ts';

/** An artifact with sections keeps them as `###` headings in the item's
 *  description, in the order the definitions give:
 *
 *      ### Decision
 *
 *      We will …
 *
 *  Only the declared titles split the text. Any other heading stays inside the
 *  section it falls in, and text before the first heading belongs to the first
 *  section, so nothing written by hand is lost on the way through. */

const HEADING = /^###[ \t]+(.+?)[ \t]*#*[ \t]*$/;

/** The description cut into its sections' texts, one per declared section. */
export function splitSections(description: string, artifactDef: ArtifactDef): string[] {
  // A link section holds no text; its title never splits, so it stays empty.
  const titles = (artifactDef.sections ?? []).map((s) => (s.kind === 'link' ? '\0' : s.title.toLowerCase()));
  const out = titles.map(() => [] as string[]);
  if (titles.length === 0) return [];
  let at = 0;
  let fence: string | null = null;
  for (const line of description.split('\n')) {
    // A heading inside a code block is not one.
    const f = /^\s*(```|~~~)/.exec(line);
    if (f) fence = fence === null ? f[1] : fence === f[1] ? null : fence;
    const m = fence === null ? HEADING.exec(line) : null;
    const index = m ? titles.indexOf(m[1].toLowerCase()) : -1;
    if (index >= 0) { at = index; continue; }
    out[at].push(line);
  }
  return out.map((lines) => lines.join('\n').trim());
}

/** The sections written back as one description. An empty section is left out. */
export function joinSections(texts: string[], artifactDef: ArtifactDef): string {
  return (artifactDef.sections ?? [])
    .map((s, i) => (s.kind !== 'link' && texts[i]?.trim() ? `### ${s.title}\n\n${texts[i].trim()}` : ''))
    .filter(Boolean)
    .join('\n\n');
}

/** A description with one section replaced. */
export function setSection(description: string, artifactDef: ArtifactDef, index: number, text: string): string {
  const texts = splitSections(description, artifactDef);
  texts[index] = text;
  return joinSections(texts, artifactDef);
}

/** A line or two to show where an item is summarised — a card, a table cell:
 *  its prose sections run together, each after its lead, or the description
 *  as it is. */
export function summaryOf(description: string, artifactDef: ArtifactDef | undefined): string {
  if (!artifactDef?.sections?.length) return description;
  const texts = splitSections(description, artifactDef);
  return (artifactDef.sections ?? [])
    .map((s, i) => ((s.kind ?? 'text') === 'text' && texts[i] ? `${s.lead ? `${s.lead} ` : ''}${texts[i]}` : ''))
    .filter(Boolean)
    .join(' ');
}
