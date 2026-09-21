import { useRef, useState } from 'react';

/** A small (i) that explains the thing beside it, on hover or on click.
 *
 *  The note is placed against the window, not inside its container — the
 *  palette scrolls and hugs the right edge, and a note hung inside it would be
 *  clipped. It opens below and to the left of the icon, moving to fit.
 *
 *  Clicking it never reaches whatever it sits in, so an (i) on a palette tool
 *  explains the tool without picking it. */
export function Info({ text }: { text: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  const [pinned, setPinned] = useState(false);

  const show = () => {
    const r = ref.current!.getBoundingClientRect();
    const width = 240;
    const left = Math.max(8, Math.min(r.right - width, window.innerWidth - width - 8));
    const below = r.bottom + 6;
    // Rough height allowance: flip above if a short note would not fit below.
    const top = below + 90 > window.innerHeight ? Math.max(8, r.top - 96) : below;
    setAt({ left, top });
  };
  const hide = () => { if (!pinned) setAt(null); };

  return (
    <span ref={ref} className="info" tabIndex={0} role="button" aria-label="What this means"
      onMouseEnter={show} onMouseLeave={hide}
      onFocus={show} onBlur={() => { setPinned(false); setAt(null); }}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation(); e.preventDefault();
        if (pinned) { setPinned(false); setAt(null); } else { show(); setPinned(true); }
      }}>
      i
      {at && <span className="info-note" role="tooltip" style={at}>{text}</span>}
    </span>
  );
}
