/** Badge colours say what a value means — good, firm, stale, cool, warn, bad —
 *  so a project can add enum values without the UI needing to know them, and
 *  both themes light them the same way.
 */
const TONE: Record<string, string> = {
  approved: 'good', pass: 'good', accepted: 'good', low: 'good',
  reviewed: 'firm', proposed: 'firm',
  deprecated: 'stale', superseded: 'stale',
  primary: 'cool',
  medium: 'warn',
  fail: 'bad', rejected: 'bad', high: 'bad',
};

/** Values shown as a coloured dot plus a word rather than a filled chip — the
 *  MoSCoW scale, where the ordering matters more than the label. */
const DOTTED = new Set(['must', 'should', 'could', 'wont']);

const LABEL: Record<string, string> = { wont: "Won't" };

function label(value: string) {
  return LABEL[value] ?? value.charAt(0).toUpperCase() + value.slice(1);
}

export function Badge({ value }: { value: string }) {
  if (DOTTED.has(value)) {
    return (
      <span className="dotted">
        <span className={`dot ${value}`} />
        {label(value)}
      </span>
    );
  }
  return <span className={`badge ${TONE[value] ?? 'flat'}`}>{label(value)}</span>;
}
