import { useRef, useState } from 'react';
import type { ArtifactDef, Item, MapDef } from '../src/core/types.ts';
import { Icon } from './icons.tsx';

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
export function MapView({ type, items, map, onOpen, onPlace }: {
  type: ArtifactDef;
  items: Item[];
  map: MapDef;
  onOpen: (id: string) => void;
  onPlace: (id: string, x: number, y: number) => void;
}) {
  const plane = useRef<HTMLDivElement>(null);
  /** The item being dragged and where it is now, so the dot follows the
   *  pointer without a write per pixel. Written once, on release. */
  const [dragging, setDragging] = useState<{ id: string; x: number; y: number; moved: boolean } | null>(null);

  const placed = items.map((item) => ({ item, spot: spotOf(item, map) }));
  const on = placed.filter((p) => p.spot) as { item: Item; spot: { x: number; y: number } }[];
  const off = placed.filter((p) => !p.spot).map((p) => p.item);

  /** Where in the plane a pointer is, as the two numbers it stands for. */
  const at = (e: { clientX: number; clientY: number }) => {
    const box = plane.current?.getBoundingClientRect();
    if (!box) return { x: 50, y: 50 };
    const x = ((e.clientX - box.left) / box.width) * 100;
    // Up the screen is up the axis, which is the other way from a pixel.
    const y = ((box.bottom - e.clientY) / box.height) * 100;
    return { x: Math.round(Math.min(100, Math.max(0, x))), y: Math.round(Math.min(100, Math.max(0, y))) };
  };

  const grab = (e: React.PointerEvent, item: Item, spot: { x: number; y: number }) => {
    e.preventDefault();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    setDragging({ id: item.id, ...spot, moved: false });
  };
  const drag = (e: React.PointerEvent) => {
    if (!dragging) return;
    const spot = at(e);
    setDragging((was) => (was ? { ...was, ...spot, moved: true } : was));
  };
  const drop = (e: React.PointerEvent, item: Item) => {
    if (!dragging || dragging.id !== item.id) return;
    (e.target as HTMLElement).releasePointerCapture(e.pointerId);
    // A press that never moved is a press: open what was pressed.
    if (dragging.moved) onPlace(item.id, dragging.x, dragging.y); else onOpen(item.id);
    setDragging(null);
  };

  const corner = (key: keyof MapDef['quadrants'], where: string) => (
    <span className={`map-quad ${where}`}>{map.quadrants[key]}</span>
  );

  return (
    <div className="mapview">
      <p className="map-lead">{map.lead}</p>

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
            const live = dragging?.id === item.id ? dragging : spot;
            return (
              <button key={item.id}
                // The pin marks the spot and the name flows off it, inwards:
                // a party out at the right edge would otherwise push its name
                // off the plane.
                className={`map-dot${live.x > 62 ? ' leftward' : ''}${dragging?.id === item.id ? ' held' : ''}`}
                style={{ left: `${live.x}%`, bottom: `${live.y}%` }}
                title={`${item.id} — ${item.title}\n${quadrantOf(live, map)}`}
                onPointerDown={(e) => grab(e, item, spot)}
                onPointerMove={drag}
                onPointerUp={(e) => drop(e, item)}>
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
