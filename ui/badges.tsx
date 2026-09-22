/** Badge colours are keyed by attribute value, with a neutral fallback, so a
 *  project can add enum values without the UI needing to know them. */
const SWATCH: Record<string, { bg: string; color: string }> = {
  approved:  { bg: 'oklch(0.94 0.045 150)', color: 'oklch(0.42 0.09 150)' },
  reviewed:  { bg: 'var(--accent-bg)',      color: 'var(--accent-ink)' },
  deprecated:{ bg: 'oklch(0.94 0.04 40)',   color: 'oklch(0.48 0.11 40)' },
  primary:   { bg: 'oklch(0.95 0.03 258)',  color: 'oklch(0.48 0.12 258)' },
  pass:      { bg: 'oklch(0.94 0.045 150)', color: 'oklch(0.42 0.09 150)' },
  fail:      { bg: 'var(--bad-bg)',         color: 'var(--bad)' },
  accepted:  { bg: 'oklch(0.94 0.045 150)', color: 'oklch(0.42 0.09 150)' },
  proposed:  { bg: 'var(--accent-bg)',      color: 'var(--accent-ink)' },
  rejected:  { bg: 'var(--bad-bg)',         color: 'var(--bad)' },
  superseded:{ bg: 'oklch(0.94 0.04 40)',   color: 'oklch(0.48 0.11 40)' },
};
// Levels, as for a concern's cost, risk and priority: more is warmer.
SWATCH.low = { bg: 'oklch(0.94 0.045 150)', color: 'oklch(0.42 0.09 150)' };
SWATCH.medium = { bg: 'var(--warn-bg)', color: 'var(--warn-ink)' };
SWATCH.high = { bg: 'var(--bad-bg)', color: 'var(--bad)' };
const NEUTRAL = { bg: 'rgba(var(--line),.06)', color: '#6b6c70' };

/** Values shown as a coloured dot plus a word rather than a filled chip — the
 *  MoSCoW scale, where the ordering matters more than the label. */
const DOTTED: Record<string, string> = {
  must:   'oklch(0.55 0.17 25)',
  should: 'oklch(0.58 0.13 65)',
  could:  'oklch(0.55 0.12 245)',
  wont:   'oklch(0.58 0.015 280)',
};

const LABEL: Record<string, string> = { wont: "Won't" };

function label(value: string) {
  return LABEL[value] ?? value.charAt(0).toUpperCase() + value.slice(1);
}

export function Badge({ value }: { value: string }) {
  if (DOTTED[value]) {
    return (
      <span className="dotted">
        <span className="dot" style={{ background: DOTTED[value] }} />
        {label(value)}
      </span>
    );
  }
  const s = SWATCH[value] ?? NEUTRAL;
  return <span className="badge" style={{ background: s.bg, color: s.color }}>{label(value)}</span>;
}
