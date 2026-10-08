import { useCallback, useEffect, useRef, useState } from 'react';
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
  /** The item's own size as a share of the plane, measured when it was picked
   *  up. What it may not cross follows from this and from which way its name
   *  runs, which can change mid-drag. */
  size: Size;
}

/** An item's measurements in the plane's own numbers: how wide it is, how far
 *  in its pin sits, half its height, and how far off the border to stay. */
interface Size { w: number; pin: number; half: number; margin: { x: number; y: number } }

/** Clear of the edge, in pixels, so nothing ever touches the border. */
const MARGIN = 7;
/** Where the pin sits in from the item's leading edge: its padding and half
 *  its icon, and the same the other way round when the name runs left. Matches
 *  the offset `.map-dot` is translated by. */
const PIN = 11;

/** Keep a number between two others — and, where there is no room between
 *  them, halfway, which is the best an oversized item can do. */
const between = (n: number, [low, high]: [number, number]) =>
  (low > high ? (low + high) / 2 : Math.min(high, Math.max(low, n)));

/** Which way a name runs off its pin at a given place: inwards, so it is the
 *  plane it stays on rather than the pin it hangs from. */
const runsLeft = (x: number) => x > 62;

/** How far an item may go each way with its name running that way, so all of
 *  it stays on the plane and clear of the border. Which way it runs matters:
 *  a name running right cannot reach the right-hand border, and the same item
 *  with its name running left can. */
function within(size: Size, leftward: boolean): { x: [number, number]; y: [number, number] } {
  const lead = leftward ? size.w - size.pin : size.pin;
  const trail = leftward ? size.pin : size.w - size.pin;
  return {
    x: [size.margin.x + lead, 100 - size.margin.x - trail],
    y: [size.margin.y + size.half, 100 - size.margin.y - size.half],
  };
}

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
  /** What the window is listening to on behalf of the gesture, so it can be
   *  taken off again exactly once. */
  const bound = useRef<{ move: (e: PointerEvent) => void; up: (e: PointerEvent) => void } | null>(null);
  const listen = useCallback((to: { move: (e: PointerEvent) => void; up: (e: PointerEvent) => void } | null) => {
    const was = bound.current;
    if (was) {
      window.removeEventListener('pointermove', was.move);
      window.removeEventListener('pointerup', was.up);
      window.removeEventListener('pointercancel', was.up);
    }
    bound.current = to;
    if (to) {
      window.addEventListener('pointermove', to.move);
      window.addEventListener('pointerup', to.up);
      window.addEventListener('pointercancel', to.up);
    }
  }, []);
  // Nothing of a gesture outlives the view it was made in.
  useEffect(() => () => listen(null), [listen]);
  /** The drag in progress. In a ref, as on the canvas: a move must know where
   *  the gesture started without waiting for a render, and the handlers never
   *  have to be rebuilt. */
  const gesture = useRef<Hold | null>(null);
  /** Where one item is on its own account: under the hand while it is being
   *  dragged, and then where it was put until the file says the same. Letting
   *  go of it at the drop would snap the dot back to where it came from for
   *  the few frames the write takes. */
  const [live, setLive] = useState<{ id: string; x: number; y: number; leftward: boolean } | null>(null);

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
    // Whatever was going on before this is over, whether or not its release
    // was ever heard.
    listen(null);
    const p = pointIn(e);
    const leftward = runsLeft(spot.x);
    // How big the item is, as a share of the plane, so the whole of it can be
    // kept inside however long its name is. The pointer may leave the plane —
    // capture keeps the gesture — and the item does not follow it out.
    const box = e.currentTarget.getBoundingClientRect();
    const plan = plane.current?.getBoundingClientRect();
    const asX = (px: number) => (plan ? (px / plan.width) * 100 : 0);
    const asY = (px: number) => (plan ? (px / plan.height) * 100 : 0);
    gesture.current = {
      id: item.id,
      size: {
        w: asX(box.width), pin: asX(PIN), half: asY(box.height / 2),
        margin: { x: asX(MARGIN), y: asY(MARGIN) },
      },
      // What the pointer holds, so the dot moves with it rather than jumping
      // its pin under it.
      hold: { x: p.x - spot.x, y: p.y - spot.y },
      from: { x: e.clientX, y: e.clientY },
      at: spot,
      moved: false,
      leftward,
    };
    setLive({ id: item.id, ...spot, leftward });
    // The window hears the rest of it, not the item. Bound to the item, a
    // release anywhere else never arrives — and then the gesture never ends,
    // so the item follows the pointer about and cannot be caught. Nothing is
    // asked of pointer capture, which can be lost without saying so.
    listen({
      move: (ev: PointerEvent) => drag(ev),
      up: (ev: PointerEvent) => drop(ev),
    });
  };

  /** End the gesture where the item has got to: put it down, or, where it
   *  never moved, leave it be. The map is for placing, and the list is where
   *  an item is opened. */
  const settle = useCallback((g: Hold) => {
    gesture.current = null;
    listen(null);
    if (!g.moved) { setLive(null); return; }
    // Rounded only now: the drag itself is smooth, the file keeps whole numbers.
    const at = { x: Math.round(g.at.x), y: Math.round(g.at.y) };
    setLive({ id: g.id, ...at, leftward: runsLeft(at.x) });
    onPlace(g.id, at.x, at.y);
  }, [onPlace]);

  const drop = useCallback((_e: PointerEvent) => {
    const g = gesture.current;
    if (g) settle(g);
  }, [settle]);

  const drag = useCallback((e: PointerEvent) => {
    const g = gesture.current;
    if (!g) return;
    // A move with nothing held down means the release went astray — a button
    // let go over another window, a gesture the system took for itself. End
    // it here rather than carry the item around after the hand has gone.
    if (e.buttons === 0) { settle(g); return; }
    // Past a couple of pixels it is a drag. Below that it is a press, and a
    // press opens what was pressed.
    if (Math.abs(e.clientX - g.from.x) > 2 || Math.abs(e.clientY - g.from.y) > 2) g.moved = true;
    const p = pointIn(e);
    // Which way the name runs follows the place the pointer is asking for, and
    // the bounds follow from that — otherwise an item picked up on the left
    // keeps its name running right and stops short of the right-hand border,
    // by the width of its own name.
    const wants = p.x - g.hold.x;
    g.leftward = runsLeft(between(wants, within(g.size, runsLeft(wants)).x));
    const edge = within(g.size, g.leftward);
    g.at = { x: between(wants, edge.x), y: between(p.y - g.hold.y, edge.y) };
    setLive({ id: g.id, ...g.at, leftward: g.leftward });
  }, []);


  // Hand the dot back to the item once the item has caught up — or once it has
  // no place of its own at all, which is as much of an answer.
  useEffect(() => {
    if (!live || gesture.current) return;
    const item = items.find((i) => i.id === live.id);
    const now = item && spotOf(item, map);
    if (!now || (Math.round(now.x) === live.x && Math.round(now.y) === live.y)) setLive(null);
  }, [items, live, map]);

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
            const leftward = held ? live.leftward : runsLeft(where.x);
            return (
              <button key={item.id}
                className={`map-dot${leftward ? ' leftward' : ''}${held ? ' held' : ''}`}
                style={{ left: `${where.x}%`, bottom: `${where.y}%` }}
                title={`${item.id} — ${item.title}\n${quadrantOf(where, map)}`}
                // Only the press is the item's. Everything after it belongs
                // to the window, which hears the release wherever it happens.
                onPointerDown={(e) => grab(e, item, spot)}>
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
