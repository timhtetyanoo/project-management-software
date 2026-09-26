/** A Gherkin scenario kept in an item's description, as a fenced block any
 *  Gherkin tool reads — so it can be copied into a `.feature` file as it is:
 *
 *      ```gherkin
 *      Scenario: Gate stays shut across a level difference
 *        Given 100 mm between the chamber and the upper reach
 *        When the operator commands the upper gate open
 *        Then the gate stays shut
 *        And the panel shows the level difference
 *      ```
 *
 *  The scenario's name is the item's title, written in on every save, so the
 *  two never disagree. Steps are grouped by the keyword they fall under: an
 *  And or But continues the one before. Prose outside the block is kept as
 *  notes. */

export interface Scenario {
  given: string[];
  when: string[];
  then: string[];
}

export const STEP_KEYWORDS = { given: 'Given', when: 'When', then: 'Then' } as const;

const BLOCK = /```gherkin[^\n]*\n([\s\S]*?)```/i;
const STEP = /^\s*(Given|When|Then|And|But|\*)\s+(.*)$/i;

/** The scenario in a description, if it has one, and the notes around it. */
/** Notes keep a heading of their own, so how a thing is checked can change
 *  shape — prose today, a scenario tomorrow — without disturbing them. */
const NOTES_TITLE = 'Notes';
const NOTES_HEADING = /^###[ \t]+notes[ \t]*#*[ \t]*$/i;

export function readScenario(description: string): { scenario: Scenario | null; prose: string; notes: string } {
  const lines = description.split('\n');
  const at = lines.findIndex((line) => NOTES_HEADING.test(line));
  const head = at < 0 ? description : lines.slice(0, at).join('\n');
  let notes = at < 0 ? '' : lines.slice(at + 1).join('\n').trim();

  const m = BLOCK.exec(head);
  if (!m) return { scenario: null, prose: head.trim(), notes };

  const scenario: Scenario = { given: [], when: [], then: [] };
  let into: keyof Scenario = 'given';
  for (const line of m[1].split('\n')) {
    const step = STEP.exec(line);
    if (!step) continue;
    const word = step[1].toLowerCase();
    if (word === 'given' || word === 'when' || word === 'then') into = word;
    scenario[into].push(step[2].trim());
  }
  let prose = (head.slice(0, m.index) + head.slice(m.index + m[0].length)).replace(/\n{3,}/g, '\n\n').trim();
  // Written before notes had a heading: prose beside a scenario was the notes.
  if (prose && !notes) { notes = prose; prose = ''; }
  return { scenario, prose, notes };
}

/** The scenario as a Gherkin block, named for the item. */
export function scenarioBlock(title: string, s: Scenario): string {
  const lines = [`Scenario: ${title}`];
  for (const key of ['given', 'when', 'then'] as const) {
    s[key].map((t) => t.trim()).filter(Boolean)
      .forEach((text, i) => lines.push(`  ${i === 0 ? STEP_KEYWORDS[key] : 'And'} ${text}`));
  }
  return '```gherkin\n' + lines.join('\n') + '\n```';
}

export function isEmpty(s: Scenario): boolean {
  return !s.given.some(Boolean) && !s.when.some(Boolean) && !s.then.some(Boolean);
}

/** A description: how the thing is checked — a scenario, or prose in its
 *  place — and then the notes under their own heading. */
export function writeScenario(title: string, scenario: Scenario | null, prose: string, notes: string): string {
  const body = scenario && !isEmpty(scenario) ? scenarioBlock(title, scenario) : prose.trim();
  return [body, notes.trim() ? `### ${NOTES_TITLE}\n\n${notes.trim()}` : ''].filter(Boolean).join('\n\n');
}

/** The description with its scenario renamed to the title, as it is written. */
export function withScenarioName(description: string, title: string): string {
  const { scenario, prose, notes } = readScenario(description);
  return scenario ? writeScenario(title, scenario, prose, notes) : description;
}

/** Steps written as plain lines rather than in a block — what a scenario
 *  turned into text leaves behind. Reads the lines at the top that start with
 *  a keyword, and gives back the rest of the prose untouched, so turning text
 *  back into a scenario finds its steps again. */
export function readSteps(text: string): { scenario: Scenario | null; rest: string } {
  const lines = text.split('\n');
  const scenario: Scenario = { given: [], when: [], then: [] };
  let into: keyof Scenario | null = null;
  let at = 0;
  for (; at < lines.length; at++) {
    const line = lines[at];
    if (!line.trim()) { if (into) continue; break; }
    const step = STEP.exec(line);
    if (!step) break;
    const word = step[1].toLowerCase();
    if (word === 'given' || word === 'when' || word === 'then') into = word;
    if (!into) break;
    scenario[into].push(step[2].trim());
  }
  const rest = lines.slice(at).join('\n').trim();
  return { scenario: into ? scenario : null, rest };
}

/** The scenario as one line — "Given …, when …, then …" — for a table cell. */
export function scenarioLine(s: Scenario): string {
  return (['given', 'when', 'then'] as const)
    .filter((k) => s[k].some(Boolean))
    .map((k, i) => `${i === 0 ? STEP_KEYWORDS[k] : STEP_KEYWORDS[k].toLowerCase()} ${s[k].filter(Boolean).join(' and ')}`)
    .join(', ');
}
