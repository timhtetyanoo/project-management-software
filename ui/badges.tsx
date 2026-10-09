/** Badge colours say what a value means — good, firm, stale, cool, warn, bad —
 *  so a workspace can add enum values without the UI needing to know them, and
 *  both themes light them the same way.
 */
/** Tones are prefixed, so a badge's colour never picks up the styling of a
 *  flag or anything else that happens to share the word. */
const TONE: Record<string, string> = {
  approved: 'tone-good', pass: 'tone-good', accepted: 'tone-good', low: 'tone-good',
  reviewed: 'tone-firm', proposed: 'tone-firm',
  deprecated: 'tone-stale', superseded: 'tone-stale',
  primary: 'tone-cool',
  medium: 'tone-warn',
  fail: 'tone-bad', rejected: 'tone-bad', high: 'tone-bad',
  // The register's two five-point scales, each climbing the whole range so
  // one step is one colour, and the level above high, which earns a filled
  // chip of its own: four bands drawn in three tones would hide the one that
  // matters.
  improbable: 'tone-good', remote: 'tone-cool', occasional: 'tone-warn', probable: 'tone-stale', frequent: 'tone-bad',
  negligible: 'tone-good', marginal: 'tone-cool', serious: 'tone-warn', critical: 'tone-stale', catastrophic: 'tone-bad',
  extreme: 'tone-grave',
};

/** Values shown as a plain coloured word rather than a filled chip — the
 *  MoSCoW scale, where the word says it and the colour only ranks it. */
const LEVELS = new Set(['must', 'should', 'could', 'wont']);

const LABEL: Record<string, string> = { wont: "Won't" };

function label(value: string) {
  return LABEL[value] ?? value.charAt(0).toUpperCase() + value.slice(1);
}

export function Badge({ value }: { value: string }) {
  if (LEVELS.has(value)) return <span className={`level ${value}`}>{label(value)}</span>;
  return <span className={`badge ${TONE[value] ?? 'tone-flat'}`}>{label(value)}</span>;
}
