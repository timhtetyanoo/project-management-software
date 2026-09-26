import type { ArtifactDef } from './types.ts';
import { readScenario, scenarioLine } from './gherkin.ts';

/** An artifact with sections keeps them as `###` headings in the item's
 *  description, in the order the definitions give:
 *
 *      ### Decision
 *
 *      We will …
 *
 *  Only the declared titles split the text. Any other heading stays inside the
 *  section it falls in, and text written above the first heading stays above
 *  it, so nothing written by hand moves or is lost on the way through. */

const HEADING = /^###[ \t]+(.+?)[ \t]*#*[ \t]*$/;

/** Whatever was written above the first section's heading. It belongs to no
 *  section, so it is kept where it is rather than adopted by the first one. */
export function introOf(description: string, artifactDef: ArtifactDef): string {
  const titles = (artifactDef.sections ?? []).map((s) => s.title.toLowerCase());
  if (titles.length === 0) return '';
  const lines: string[] = [];
  let fence: string | null = null;
  for (const line of description.split('\n')) {
    const f = /^\s*(```|~~~)/.exec(line);
    if (f) fence = fence === null ? f[1] : fence === f[1] ? null : fence;
    const m = fence === null ? HEADING.exec(line) : null;
    if (m && titles.includes(m[1].toLowerCase())) break;
    lines.push(line);
  }
  return lines.join('\n').trim();
}

/** The description cut into its sections' texts, one per declared section. */
export function splitSections(description: string, artifactDef: ArtifactDef): string[] {
  const titles = (artifactDef.sections ?? []).map((s) => s.title.toLowerCase());
  const out = titles.map(() => [] as string[]);
  if (titles.length === 0) return [];
  let at = -1;
  let fence: string | null = null;
  for (const line of description.split('\n')) {
    // A heading inside a code block is not one.
    const f = /^\s*(```|~~~)/.exec(line);
    if (f) fence = fence === null ? f[1] : fence === f[1] ? null : fence;
    const m = fence === null ? HEADING.exec(line) : null;
    const index = m ? titles.indexOf(m[1].toLowerCase()) : -1;
    if (index >= 0) { at = index; continue; }
    // Anything above the first heading is the intro's, not a section's.
    if (at >= 0) out[at].push(line);
  }
  return out.map((lines) => lines.join('\n').trim());
}

/** The sections written back as one description. An empty section is left out. */
export function joinSections(texts: string[], artifactDef: ArtifactDef, intro = ''): string {
  const parts = (artifactDef.sections ?? [])
    .map((s, i) => (texts[i]?.trim() ? `### ${s.title}\n\n${texts[i].trim()}` : ''))
    .filter(Boolean);
  return [intro.trim(), ...parts].filter(Boolean).join('\n\n');
}

/** A description with one section replaced. */
export function setSection(description: string, artifactDef: ArtifactDef, index: number, text: string): string {
  const texts = splitSections(description, artifactDef);
  texts[index] = text;
  return joinSections(texts, artifactDef, introOf(description, artifactDef));
}

/** A part's sections read as one sentence, each after the words that lead
 *  into it; an empty section is skipped. */
export function storyOf(description: string, artifactDef: ArtifactDef, part: string): string {
  const texts = splitSections(description, artifactDef);
  return (artifactDef.sections ?? [])
    .map((s, i) => (s.part === part && texts[i] ? `${s.lead ? `${s.lead} ` : ''}${texts[i]}` : ''))
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ');
}

/** A line or two to show where an item is summarised — a card, a table cell:
 *  its first part read as a sentence, or the description as it is. */
export function summaryOf(description: string, artifactDef: ArtifactDef | undefined): string {
  if (artifactDef?.scenario) {
    const { scenario, prose, notes } = readScenario(description);
    return scenario ? scenarioLine(scenario) : prose || notes;
  }
  const part = artifactDef?.sections?.[0]?.part;
  if (!artifactDef || !part) return description;
  return storyOf(description, artifactDef, part);
}
