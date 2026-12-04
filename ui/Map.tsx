import { useEffect, useRef, useState } from 'react';
import type { ArtifactDef, Item, MapDef } from '../src/core/types.ts';
import { Icon } from './icons.tsx';
import { useDrag } from './drag.ts';

/** A drag in progress: which item, what the pointer holds of it, where it
 *  started on screen, where it is now, and whether it has moved enough to be a
 *  drag at all. */
interface Hold {
  id: string;
  hold: { x: number; y: number };
  at: { x: number; y: number };
  leftward: boolean;
  /** The item's own size as a share of the plane, measured when it was picked
   *  up. What it may not cross follows from this and from which way its name
   *  runs, which can change mid-drag. */
  size: Size;
  /** Carried off the strip of unplaced ones rather than moved about the
   *  plane: dropping it back there leaves it where it started. */
  fromTray: boolean;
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
export function MapView({ type, items, map, onPlace, onUnplace, onOpen }: {
  type: ArtifactDef;
  items: Item[];
  map: MapDef;
  onPlace: (id: string, x: number, y: number) => void;
  /** Take one off the map again, which is what dropping it on the tray means.
   *  The two numbers are the whole of being placed, so losing them is the
   *  whole of coming off. */
  onUnplace: (id: string) => void;
  /** Open one, which is what its pin is for. */
  onOpen: (id: string) => void;
}) {
  const plane = useRef<HTMLDivElement>(null);
  const tray = useRef<HTMLDivElement>(null);
  /** Whether the pointer is over the strip of unplaced ones, so a dot dropped
   *  there comes off the map and a chip dropped anywhere else goes back. */
  const [overTray, setOverTray] = useState(false);
  const inTray = (e: { clientX: number; clientY: number }) => {
    const box = tray.current?.getBoundingClientRect();
    return !!box && e.clientX >= box.left && e.clientX <= box.right
      && e.clientY >= box.top && e.clientY <= box.bottom;
  };
  /** Where one item is on its own account: under the hand while it is being
   *  dragged, and then where it was put until the file says the same. Letting
   *  go of it at the drop would snap the dot back to where it came from for
   *  the few frames the write takes. */
  const [live, setLive] = useState<{ id: string; x: number; y: number; leftward: boolean } | null>(null);

  const placed = items.map((item) => ({ item, spot: spotOf(item, map) }));
  /** On the plane: those with both numbers, and the one being carried there
   *  from the tray, which is on it from the moment it is picked up. */
  const on = placed
    .filter((p) => p.spot || p.item.id === live?.id)
    .map((p) => ({ item: p.item, spot: p.spot ?? { x: live!.x, y: live!.y } }));
  const off = placed.filter((p) => !p.spot && p.item.id !== live?.id).map((p) => p.item);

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

  const drag = useDrag<Hold>({
    move: (e, g) => {
      setOverTray(inTray(e));
      const p = pointIn(e);
      // Which way the name runs follows the place the pointer is asking for,
      // and the bounds follow from that — otherwise an item picked up on the
      // left keeps its name running right and stops short of the right-hand
      // border, by the width of its own name.
      const wants = p.x - g.hold.x;
      g.leftward = runsLeft(between(wants, within(g.size, runsLeft(wants)).x));
      const edge = within(g.size, g.leftward);
      g.at = { x: between(wants, edge.x), y: between(p.y - g.hold.y, edge.y) };
      setLive({ id: g.id, ...g.at, leftward: g.leftward });
    },
    // A press that went nowhere moved nothing, and does nothing: the map is
    // for placing, and the list is where an item is opened.
    end: (g, moved) => {
      const onTray = overTray;
      setOverTray(false);
      if (!moved) { setLive(null); return; }
      // Let go over the strip of unplaced ones: off the map. One that was
      // never on it stays off, and one that was comes off.
      if (onTray) {
        setLive(null);
        if (!g.fromTray) onUnplace(g.id);
        return;
      }
      // Rounded only now: the drag is smooth, the file keeps whole numbers.
      const at = { x: Math.round(g.at.x), y: Math.round(g.at.y) };
      setLive({ id: g.id, ...at, leftward: runsLeft(at.x) });
      onPlace(g.id, at.x, at.y);
    },
  });

  const grab = (e: React.PointerEvent, item: Item, spot: { x: number; y: number }, fromTray = false) => {
    const p = pointIn(e);
    const leftward = runsLeft(spot.x);
    // How big the item is, as a share of the plane, so the whole of it can be
    // kept inside however long its name is. The pointer may leave the plane
    // and the item does not follow it out.
    const box = e.currentTarget.getBoundingClientRect();
    const plan = plane.current?.getBoundingClientRect();
    const asX = (px: number) => (plan ? (px / plan.width) * 100 : 0);
    const asY = (px: number) => (plan ? (px / plan.height) * 100 : 0);
    const held: Hold = {
      id: item.id,
      size: {
        w: asX(box.width), pin: asX(PIN), half: asY(box.height / 2),
        margin: { x: asX(MARGIN), y: asY(MARGIN) },
      },
      // What the pointer holds, so the dot moves with it rather than jumping
      // its pin under it.
      // What the pointer holds, so the dot moves with it rather than jumping
      // its pin under it — except one coming off the tray, which has no place
      // of its own yet and so arrives under the pointer.
      hold: fromTray ? { x: 0, y: 0 } : { x: p.x - spot.x, y: p.y - spot.y },
      at: spot,
      leftward,
      fromTray,
    };
    setLive({ id: item.id, ...spot, leftward });
    drag.start(e, held);
  };

  // Hand the dot back to the item once the item has caught up — or once it has
  // no place of its own at all, which is as much of an answer.
  useEffect(() => {
    if (!live || drag.current()) return;
    const item = items.find((i) => i.id === live.id);
    const now = item && spotOf(item, map);
    if (!now || (Math.round(now.x) === live.x && Math.round(now.y) === live.y)) setLive(null);
  }, [items, live, map, drag]);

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
              // Not a button: pressing it does nothing, and a press that
              // went nowhere moved nothing. What it is is a thing to carry —
              // with one button inside it, which is the pin.
              <div key={item.id}
                className={`map-dot${leftward ? ' leftward' : ''}${held ? ' held' : ''}`}
                style={{ left: `${where.x}%`, bottom: `${where.y}%` }}
                title={`${item.id} — ${item.title}\n${quadrantOf(where, map)}`}
                // Only the press is the item's. Everything after it belongs
                // to the window, which hears the release wherever it happens.
                onPointerDown={(e) => grab(e, item, spot)}>
                {/* The pin opens it. It is also the only way in from the
                    keyboard, since carrying something is a thing hands do. */}
                <button className="map-pin" title={`Open ${item.id}`}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => onOpen(item.id)}>
                  <Icon name={type.icon} size={12} />
                </button>
                <span className="map-name">{item.title}</span>
              </div>
            );
          })}
        </div>
        <div className="map-xlab">{map.x}</div>
      </div>

      {/* Always here once there is anything at all, because it is a place to
          drop as much as a place to look: this is where one comes from and
          where one goes back to. */}
      {items.length > 0 && (
        <div className={`map-tray${overTray ? ' taking' : ''}`} ref={tray}>
          <span className="map-tray-head">Not placed</span>
          {off.map((item) => (
            <button key={item.id} className="map-chip"
              title={`Drag ${item.id} onto the map`}
              onPointerDown={(e) => grab(e, item, pointIn(e), true)}>
              <Icon name={type.icon} size={12} />
              {item.title}
            </button>
          ))}
          {off.length === 0 && (
            <span className="map-tray-hint">Drag one here to take it off the map.</span>
          )}
        </div>
      )}
      {items.length === 0 && <div className="emptystate">Nothing to place yet.</div>}
    </div>
  );
}
