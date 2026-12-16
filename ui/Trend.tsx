import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ArtifactDef, Item, TrendDef } from '../src/core/types.ts';
import { dateOf, dayOf, MONTHS, partsOf, today } from '../src/core/days.ts';
import { slipOf, tracksOf, trendWindow, type Track } from '../src/core/trend.ts';

/** The milestone trend: the day a thing was expected, told against the day it
 *  was told on.
 *
 *  Both axes are the same calendar at the same scale, which is the whole
 *  trick — the diagonal is then where the two agree, and a line that is flat
 *  is a promise being kept while one climbing at the diagonal's own angle is
 *  losing a week every week. Lines meet the diagonal on the day the thing
 *  lands and never cross it, since nothing is expected in the past. */

const PAD = { left: 62, right: 16, top: 12, bottom: 34 };
const MIN_HEIGHT = 300;

/** A hue per line, spaced by the golden angle so neighbours never collide and
 *  the twentieth is as distinct as the second. Lightness and chroma come from
 *  the stylesheet, so both themes light them their own way. */
const hueOf = (at: number) => Math.round((at * 137.508 + 25) % 360);

/** Where a calendar is divided, at the room there is for labels. */
function ticksFor(from: number, to: number, room: number): { at: number; label: string }[] {
  const months: number[] = [];
  const first = partsOf(from);
  for (let y = first.y, m = first.m; ; m += 1) {
    if (m > 11) { m = 0; y += 1; }
    const at = Math.round(Date.UTC(y, m, 1) / 86_400_000);
    if (at > to) break;
    if (at >= from) months.push(at);
  }
  // One label per month while they fit, then one per quarter, then per year.
  const every = room / Math.max(1, months.length) >= 44 ? 1
    : room / Math.max(1, months.length) >= 15 ? 3 : 12;
  return months
    .filter((at) => (every === 1 ? true : partsOf(at).m % every === 0))
    .map((at) => {
      const p = partsOf(at);
      return { at, label: every === 12 ? String(p.y) : p.m === 0 ? `${MONTHS[p.m]} ${p.y}` : MONTHS[p.m] };
    });
}

export function TrendView({ type, items, trend, span, dates, hidden, onOpen }: {
  type: ArtifactDef;
  items: Item[];
  trend: TrendDef;
  span: { from?: string; to?: string } | undefined;
  /** The days the project is read against, drawn across the chart. */
  dates: { on: string; name: string; hidden?: boolean }[] | undefined;
  /** Items the list has taken off the chart. They are still items, and the
   *  list still shows them: this is about how many lines can be read at once,
   *  which is the chart's problem and nobody else's. */
  hidden: ReadonlySet<string>;
  onOpen: (id: string) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(0);
  const [lit, setLit] = useState<string | null>(null);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const watch = new ResizeObserver(() => setRoom(el.clientWidth));
    watch.observe(el);
    setRoom(el.clientWidth);
    return () => watch.disconnect();
  }, []);

  const now = today();
  // Every line the items could draw, then the ones left on. A hue is taken
  // from where a line sits among them all, so hiding one never re-colours the
  // rest: the line you were following is the colour it was.
  const every = useMemo(() => tracksOf(items, type, trend), [items, type, trend]);
  const hueFor = useMemo(() => {
    const at = new Map(every.map((t, i) => [t.item.id, hueOf(i)]));
    return (id: string) => at.get(id) ?? 0;
  }, [every]);
  const tracks = useMemo(() => every.filter((t) => !hidden.has(t.item.id)), [every, hidden]);
  // The marks are days with names, in the order the workspace gave them, and
  // only the ones a date could be read from.
  // Kept but unticked means kept and not drawn: it is out of the window too,
  // so turning one off does not leave the chart stretched to reach a line
  // that is no longer on it.
  const marks = useMemo(() => (dates ?? [])
    .filter((d) => d.hidden !== true)
    .map((d) => ({ at: dayOf(d.on), name: d.name }))
    .filter((d): d is { at: number; name: string } => d.at !== null), [dates]);
  const view = useMemo(
    () => trendWindow(tracks, span, now, marks.map((m) => m.at)),
    [tracks, span, now, marks],
  );

  const width = Math.max(320, room);
  // Square-ish, so the diagonal reads as the forty-five degrees it is.
  const height = Math.max(MIN_HEIGHT, Math.min(560, width * 0.62));
  const plot = { w: width - PAD.left - PAD.right, h: height - PAD.top - PAD.bottom };
  const days = Math.max(1, view.to - view.from);
  const x = (day: number) => PAD.left + ((day - view.from) / days) * plot.w;
  const y = (day: number) => PAD.top + plot.h - ((day - view.from) / days) * plot.h;

  const down = ticksFor(view.from, view.to, plot.w);
  const up = ticksFor(view.from, view.to, plot.h);

  if (every.length === 0) {
    return <div className="emptystate">No {type.plural.toLowerCase()} have been forecast yet.</div>;
  }
  if (tracks.length === 0) {
    return <div className="emptystate">Every forecast {type.name.toLowerCase()} is hidden. Show one in the list above.</div>;
  }

  return (
    <div className="trend" ref={box}>
      <svg width={width} height={height} role="img" aria-label={trend.title}>
        {/* The ruling, one line per division on each axis. */}
        {down.map((t) => (
          <g key={`d${t.at}`}>
            <line className="trend-rule" x1={x(t.at)} y1={PAD.top} x2={x(t.at)} y2={PAD.top + plot.h} />
            <text className="trend-tick" x={x(t.at)} y={height - 14} textAnchor="middle">{t.label}</text>
          </g>
        ))}
        {up.map((t) => (
          <g key={`u${t.at}`}>
            <line className="trend-rule" x1={PAD.left} y1={y(t.at)} x2={PAD.left + plot.w} y2={y(t.at)} />
            <text className="trend-tick" x={PAD.left - 8} y={y(t.at) + 4} textAnchor="end">{t.label}</text>
          </g>
        ))}

        {/* The three lines that are not anybody's: where told and expected
            agree, where today is, and the days the project is read against.
            All drawn in the ink the words are, so the only colour on the
            chart belongs to a milestone — and told apart by how they are
            drawn rather than by what colour they are: the diagonal solid,
            today dotted, a date to read against dashed. */}
        <line className="trend-diagonal" x1={x(view.from)} y1={y(view.from)} x2={x(view.to)} y2={y(view.to)} />
        {now >= view.from && now <= view.to && (
          <>
            <line className="trend-now" x1={x(now)} y1={PAD.top} x2={x(now)} y2={PAD.top + plot.h} />
            <text className="trend-nowlabel" x={x(now) + 4} y={PAD.top + 10}>Today</text>
          </>
        )}
        {marks.map((m, i) => (m.at >= view.from && m.at <= view.to ? (
          <g key={`m${i}`} className="trend-mark">
            <line x1={PAD.left} y1={y(m.at)} x2={PAD.left + plot.w} y2={y(m.at)} />
            {/* Named at the right-hand end, where a line has already been
                read across, and sitting above its own line so it never lands
                on the dashes. */}
            <text x={PAD.left + plot.w - 2} y={y(m.at) - 5} textAnchor="end">
              {m.name} · {dateOf(m.at)}
            </text>
          </g>
        ) : null))}

        {tracks.map((track) => {
          const hue = hueFor(track.item.id);
          const points = [
            ...track.forecasts.map((f) => ({ on: f.on, expected: f.expected })),
            // Delivered sits on the diagonal, by definition: on the day it
            // landed, it was expected that day.
            ...(track.delivered !== null ? [{ on: track.delivered, expected: track.delivered }] : []),
          ];
          const faded = lit !== null && lit !== track.item.id;
          return (
            <g key={track.item.id} className={`trend-track${faded ? ' faded' : ''}${lit === track.item.id ? ' lit' : ''}`}
              style={{ ['--h' as string]: hue }}
              onPointerEnter={() => setLit(track.item.id)} onPointerLeave={() => setLit(null)}
              onClick={() => onOpen(track.item.id)}>
              <title>{titleOf(track)}</title>
              <polyline className="trend-line"
                points={points.map((p) => `${x(p.on)},${y(p.expected)}`).join(' ')} />
              {points.map((p, i) => (
                <circle key={i} className={`trend-dot${track.delivered !== null && i === points.length - 1 ? ' landed' : ''}`}
                  cx={x(p.on)} cy={y(p.expected)} r={track.delivered !== null && i === points.length - 1 ? 5 : 3.2} />
              ))}
            </g>
          );
        })}
      </svg>

      <div className="trend-key">
        {tracks.map((track) => (
          <button key={track.item.id} style={{ ['--h' as string]: hueFor(track.item.id) }}
            className={`trend-key-item${lit !== null && lit !== track.item.id ? ' faded' : ''}`}
            onPointerEnter={() => setLit(track.item.id)} onPointerLeave={() => setLit(null)}
            onClick={() => onOpen(track.item.id)}>
            <span className="trend-swatch" />
            <span className="trend-name">{track.item.title}</span>
            <span className="trend-slip">{slipText(track)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** What a line says in one sentence, for the pointer. */
function titleOf(track: Track): string {
  const last = track.delivered ?? track.forecasts[track.forecasts.length - 1]?.expected;
  const when = track.delivered !== null ? 'Delivered' : 'Expected';
  return `${track.item.title}\n${when} ${last === undefined ? '—' : dateOf(last)}${slipText(track) ? ` · ${slipText(track)}` : ''}`;
}

/** How far it has moved from what was first said, in weeks where that reads
 *  better than days. Empty where it has not moved, which needs no words. */
function slipText(track: Track): string {
  const slip = slipOf(track);
  if (slip === null || slip === 0) return track.delivered !== null ? 'on the day' : '';
  const weeks = Math.round(Math.abs(slip) / 7);
  const size = Math.abs(slip) >= 14 ? `${weeks} weeks` : `${Math.abs(slip)} days`;
  return slip > 0 ? `${size} later` : `${size} earlier`;
}
