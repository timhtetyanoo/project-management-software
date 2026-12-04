import { useEffect, useRef, useState } from 'react';
import type { AttributeDef } from '../src/core/types.ts';
import { Icon } from './icons.tsx';

/** A number that runs between two ends: a slider, with the figure beside it,
 *  and where the scale says so the two ends named either side of it.
 *
 *  It writes when the slider is let go, not while it moves. A write is a write
 *  to the file, and dragging from nought to a hundred would otherwise rewrite
 *  the module a hundred times and fill the undo stack with the journey.
 *
 *  A slider has no way to sit at nothing — every position on it is a value —
 *  so where the field may be empty it says so beside the handle rather than
 *  by where the handle is, and `onClear` is how it goes back to empty. A
 *  party with no interest and no power is not a party at the bottom left; it
 *  is a party nobody has placed.
 *
 *  Wherever the same number is shown without being settable — a summary's
 *  progress, which is its parts' answer — it is the figure alone, which is
 *  what `readOnly` draws. */
export function Slider({ scale, value, onCommit, onClear, readOnly, bare, title, compact }: {
  scale: NonNullable<AttributeDef['scale']>;
  /** Null where nothing is set, which no position on the slider can mean. */
  value: number | null;
  onCommit: (value: number) => void;
  /** Back to nothing set, where the field is allowed to be empty. */
  onClear?: () => void;
  readOnly?: boolean;
  /** The bar alone, without the figure beside it. For a scale whose number is
   *  not an answer to anything on its own — where a party sits among the
   *  others is the answer, and 71 out of 100 only looks like one. */
  bare?: boolean;
  title?: string;
  /** In a table column rather than a field: tighter, and no room to spare. */
  compact?: boolean;
}) {
  const [at, setAt] = useState(value ?? scale.min);
  const live = useRef(false);
  // What the file says, unless the slider is in hand: a value set from
  // somewhere else — another window, the map the field is also drawn on —
  // shows up here as it lands.
  useEffect(() => { if (!live.current) setAt(value ?? scale.min); }, [value, scale.min]);

  /** The figure beside the handle. Nothing set reads as nothing until the
   *  handle is actually taken hold of — the handle has to rest somewhere, and
   *  where it rests is not an answer. */
  const shown = readOnly || (value === null && !live.current) ? value : at;
  const commit = (next: number) => { live.current = false; if (next !== value) onCommit(next); };
  return (
    <div className={`slider${compact ? ' compact' : ''}${readOnly ? ' derived' : ''}${bare ? ' bare' : ''}${value === null ? ' unset' : ''}`}
      title={title}>
      {scale.ends && !compact && <span className="slider-end">{scale.ends[0]}</span>}
      {readOnly ? <span className="slider-rule" style={{ ['--at' as string]: `${shown ?? 0}%` }} /> : (
        <input type="range" min={scale.min} max={scale.max} step={scale.step ?? 1} value={at}
          onChange={(e) => { live.current = true; setAt(Number(e.target.value)); }}
          onPointerUp={(e) => commit(Number((e.target as HTMLInputElement).value))}
          onKeyUp={(e) => commit(Number((e.target as HTMLInputElement).value))}
          onBlur={(e) => commit(Number(e.target.value))} />
      )}
      {scale.ends && !compact && <span className="slider-end">{scale.ends[1]}</span>}
      {!bare && (
        <span className="slider-value">{shown === null ? '—' : `${shown}${scale.unit ?? ''}`}</span>
      )}
      {onClear && value !== null && !readOnly && (
        <button className="iconbtn slider-clear" title="Leave it unanswered" onClick={onClear}>
          <Icon name="close" size={13} />
        </button>
      )}
    </div>
  );
}
