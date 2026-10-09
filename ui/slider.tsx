import { useEffect, useRef, useState } from 'react';
import type { AttributeDef } from '../src/core/types.ts';

/** A number that runs between two ends: a slider, with the figure beside it.
 *
 *  It writes when the slider is let go, not while it moves. A write is a write
 *  to the file, and dragging from nought to a hundred would otherwise rewrite
 *  the module a hundred times and fill the undo stack with the journey.
 *
 *  Wherever the same number is shown without being settable — a summary's
 *  progress, which is its parts' answer — it is the figure alone, which is
 *  what `readOnly` draws. */
export function Slider({ scale, value, onCommit, readOnly, title, compact }: {
  scale: NonNullable<AttributeDef['scale']>;
  value: number;
  onCommit: (value: number) => void;
  readOnly?: boolean;
  title?: string;
  /** In a table column rather than a field: tighter, and no room to spare. */
  compact?: boolean;
}) {
  const [at, setAt] = useState(value);
  const live = useRef(false);
  // What the file says, unless the slider is in hand: a value set from
  // somewhere else — another window, the item's own page — shows up here as
  // it lands.
  useEffect(() => { if (!live.current) setAt(value); }, [value]);

  const shown = readOnly ? value : at;
  const commit = (next: number) => { live.current = false; if (next !== value) onCommit(next); };
  return (
    <div className={`slider${compact ? ' compact' : ''}${readOnly ? ' derived' : ''}`} title={title}>
      {readOnly ? <span className="slider-rule" style={{ ['--at' as string]: `${shown}%` }} /> : (
        <input type="range" min={scale.min} max={scale.max} step={scale.step ?? 1} value={at}
          onChange={(e) => { live.current = true; setAt(Number(e.target.value)); }}
          onPointerUp={(e) => commit(Number((e.target as HTMLInputElement).value))}
          onKeyUp={(e) => commit(Number((e.target as HTMLInputElement).value))}
          onBlur={(e) => commit(Number(e.target.value))} />
      )}
      <span className="slider-value">{shown}{scale.unit}</span>
    </div>
  );
}
