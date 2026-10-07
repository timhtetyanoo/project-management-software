import { useCallback, useRef, useState } from 'react';
import type { ArtifactDef, Item, MapDef } from '../src/core/types.ts';
import { Icon } from './icons.tsx';

/** A drag in progress: which item, what the pointer holds of it, where it
 *  started on screen, where it is now, and whether it has moved enough to be a
 *  drag at all. */
interface Hold {
  id: string;
  hold: { x: number; y: number };
  from: { x: number; y: number };
  at: { x: number; y: number };
  moved: boolean;
  leftward: boolean;
}

/** Pointer capture throws once the pointer is gone, and it is a convenience
 *  rather than a precondition — the gesture runs either way. */
function capture(el: Element, pointerId: number): void {
  try { (el as HTMLElement).setPointerCapture(pointerId); } catch { /* not essential */ }
}
function release(el: Element, pointerId: number): void {
  try { (el as HTMLElement).releasePointerCapture(pointerId); } catch { /* not essential */ }
}

/** Nothing leaves the plane. */
const hold = (n: number) => Math.min(100, Math.max(0, n));

/** An item's place on the plane, or null where it has not been put on it. */
function spotOf(item: Item, map: MapDef): { x: number; y: number } | null {
  const read = (name: string) => {
    const raw = item.attributes[name];
    if (raw === undefined || raw === null || raw === '') return null;
    const n = Number(raw);
    return Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : null;
  };
  const x = read(map.x);
  const y = read(map.y);
  return x === null || y === null ? null : { x, y };
}

/** Which quarter a spot is in, and so what it is called. The halves divide at
 *  the middle, and the middle itself counts as the low side — a party nobody
 *  has moved off the centre has not been decided about. */
export function quadrantOf(spot: { x: number; y: number }, map: MapDef): string {
  const half = (n: number) => (n > 50 ? 'high' : 'low');
  return map.quadrants[`${half(spot.x)}-${half(spot.y)}` as keyof MapDef['quadrants']];
}

/** A plane with an item's own two numbers as its axes: interest against power,
 *  for the parties to a project. Dragging an item writes those two numbers, so
 *  the picture and the fields are one thing seen two ways.
 *
 *  Not the concept canvas. There a box is placed by hand and its position says
 *  nothing, so it lives in a layout file; here position is the whole point, so
 *  it lives on the item. Nothing is drawn between items, nothing is zoomed or
 *  panned, and the plane is bounded — which leaves little of that machinery to
 *  reuse and no reason to carry it. */
export function MapView({ type, items, map, onPlace }: {
  type: ArtifactDef;
  items: Item[];
  map: MapDef;
  onPlace: (id: string, x: number, y: number) => void;
}) {
  const plane = useRef<HTMLDivElement>(null);
  /** The drag in progress. In a ref, as on the canvas: a move must know where
   *  the gesture started without waiting for a render, and the handlers never
   *  have to be rebuilt. */
  const gesture = useRef<Hold | null>(null);
  /** Only where the dragged item is, so a move repaints one dot. */
  const [live, setLive] = useState<{ id: string; x: number; y: number } | null>(null);

  const placed = items.map((item) => ({ item, spot: spotOf(item, map) }));
  const on = placed.filter((p) => p.spot) as { item: Item; spot: { x: number; y: number } }[];
  const off = placed.filter((p) => !p.spot).map((p) => p.item);

  /** Where in the plane a pointer is, as the two numbers it stands for. Up the
   *  screen is up the axis, which is the other way from a pixel. */
  const pointIn = (e: { clientX: number; clientY: number }) => {
    const box = plane.current?.getBoundingClientRect();
    if (!box) return { x: 50, y: 50 };
    return {
      x: ((e.clientX - box.left) / box.width) * 100,
      y: ((box.bottom - e.clientY) / box.height) * 100,
    };
  };

  const grab = (e: React.PointerEvent, item: Item, spot: { x: number; y: number }) => {
    e.preventDefault();
    capture(e.currentTarget, e.pointerId);
    const p = pointIn(e);
    gesture.current = {
      id: item.id,
      // What the pointer holds, so the dot moves with it rather than jumping
      // its pin under it.
      hold: { x: p.x - spot.x, y: p.y - spot.y },
      from: { x: e.clientX, y: e.clientY },
      at: spot,
      moved: false,
      // Frozen for the gesture: a name that flipped sides halfway across
      // would jump out from under the pointer.
      leftward: spot.x > 62,
    };
    setLive({ id: item.id, ...spot });
  };

  const drag = useCallback((e: React.PointerEvent) => {
    const g = gesture.current;
    if (!g) return;
    // Past a couple of pixels it is a drag. Below that it is a press, and a
    // press opens what was pressed.
    if (Math.abs(e.clientX - g.from.x) > 2 || Math.abs(e.clientY - g.from.y) > 2) g.moved = true;
    const p = pointIn(e);
    g.at = { x: hold(p.x - g.hold.x), y: hold(p.y - g.hold.y) };
    setLive({ id: g.id, ...g.at });
  }, []);

  const drop = useCallback((e: React.PointerEvent) => {
    const g = gesture.current;
    if (!g) return;
    gesture.current = null;
    setLive(null);
    release(e.currentTarget, e.pointerId);
    // Rounded only now: the drag itself is smooth, the file keeps whole
    // numbers. A press that went nowhere moved nothing, and does nothing: the
    // map is for placing, and the list is where an item is opened.
    if (g.moved) onPlace(g.id, Math.round(g.at.x), Math.round(g.at.y));
  }, [onPlace]);

  const corner = (key: keyof MapDef['quadrants'], where: string) => (
    <span className={`map-quad ${where}`}>{map.quadrants[key]}</span>
  );

  return (
    <div className="mapview">
      <div className="map-frame">
        <div className="map-ylab"><span>{map.y}</span></div>
        <div className="map-plane" ref={plane}>
          {corner('low-high', 'tl')}
          {corner('high-high', 'tr')}
          {corner('low-low', 'bl')}
          {corner('high-low', 'br')}
          <span className="map-split v" />
          <span className="map-split h" />

          {on.map(({ item, spot }) => {
            const held = live?.id === item.id;
            const where = held ? live : spot;
            // The pin marks the spot and the name flows off it, inwards: a
            // party out at the right edge would otherwise push its name off
            // the plane.
            const leftward = held ? gesture.current?.leftward : where.x > 62;
            return (
              <button key={item.id}
                className={`map-dot${leftward ? ' leftward' : ''}${held ? ' held' : ''}`}
                style={{ left: `${where.x}%`, bottom: `${where.y}%` }}
                title={`${item.id} — ${item.title}\n${quadrantOf(where, map)}`}
                onPointerDown={(e) => grab(e, item, spot)}
                onPointerMove={drag}
                onPointerUp={drop}
                onPointerCancel={drop}>
                <span className="map-pin"><Icon name={type.icon} size={12} /></span>
                <span className="map-name">{item.title}</span>
              </button>
            );
          })}
        </div>
        <div className="map-xlab">{map.x}</div>
      </div>

      {off.length > 0 && (
        <div className="map-tray">
          <span className="map-tray-head">Not placed</span>
          {off.map((item) => (
            <button key={item.id} className="map-chip" title={`Put ${item.id} on the map`}
              onClick={() => onPlace(item.id, 50, 50)}>
              <Icon name={type.icon} size={12} />
              {item.title}
            </button>
          ))}
        </div>
      )}
      {items.length === 0 && <div className="emptystate">Nothing to place yet.</div>}
    </div>
  );
}
