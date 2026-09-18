import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Item, ItemTypeDef, Project } from '../src/core/types.ts';
import { Icon } from './icons.tsx';

export interface NodeBox { x: number; y: number; w?: number; h?: number }

export type DiagramEdit = (op:
  | { op: 'node'; id: string; x?: number; y?: number; w?: number; h?: number }
  | { op: 'create'; itemType: string; x: number; y: number }
) => Promise<void>;

const NODE_W = 210;
const MIN_W = 130;
const MIN_H = 64;
const GRID = 20;
const MARGIN = 60;

/** Snap to the grid the canvas draws, the way a UML tool does — applied on
 *  release, so the box follows the pointer exactly while it is moving. */
const snap = (n: number) => Math.round(n / GRID) * GRID;

/** Pointer capture throws if the pointer is already gone, and it is a
 *  convenience rather than a precondition — the gesture must start either way. */
function capture(el: Element, pointerId: number): void {
  try { (el as HTMLElement).setPointerCapture(pointerId); } catch { /* not essential */ }
}
function release(el: Element, pointerId: number): void {
  try { (el as HTMLElement).releasePointerCapture(pointerId); } catch { /* not essential */ }
}

/** Which edges a handle moves. A corner moves two. */
const HANDLES = [
  ['nw', -1, -1], ['n', 0, -1], ['ne', 1, -1],
  ['w', -1, 0], ['e', 1, 0],
  ['sw', -1, 1], ['s', 0, 1], ['se', 1, 1],
] as const;

type Gesture =
  | { kind: 'move'; id: string; grab: { x: number; y: number }; from: NodeBox; at: NodeBox }
  | { kind: 'resize'; id: string; dx: number; dy: number; from: NodeBox; at: NodeBox };

/** A box for every item: stored where one exists, otherwise a tidy grid so a
 *  project that has never been arranged still opens as a readable diagram
 *  rather than a pile at the origin. */
function placeAll(items: Item[], stored: Record<string, NodeBox>): Record<string, NodeBox> {
  const out: Record<string, NodeBox> = {};
  let n = 0;
  for (const item of items) {
    if (stored[item.id]) { out[item.id] = stored[item.id]; continue; }
    const col = n % 4;
    const row = Math.floor(n / 4);
    out[item.id] = { x: MARGIN + col * (NODE_W + 60), y: MARGIN + row * 190 };
    n++;
  }
  return out;
}

export function Diagram({ project, type, items, selectedId, onSelect, onOpen, edit }: {
  project: Project;
  type: ItemTypeDef;
  items: Item[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onOpen: (id: string) => void;
  edit: DiagramEdit;
}) {
  const surfaceRef = useRef<HTMLDivElement>(null);
  const stored = useMemo(() => project.layouts[type.key] ?? {}, [project.layouts, type.key]);
  const placed = useMemo(() => placeAll(items, stored), [items, stored]);

  // The gesture in progress. Driven by pointer capture on the element itself
  // rather than window listeners re-registered as the box moves — that churn
  // drops events mid-drag and is what made dragging stutter.
  const gestureRef = useRef<Gesture | null>(null);
  const [live, setLive] = useState<{ id: string; at: NodeBox; kind: Gesture['kind'] } | null>(null);

  // Where a box was just released, held until the saved layout catches up.
  // Without this it renders from the server's copy the instant the gesture ends
  // and snaps back to where it started for one round trip.
  const [settled, setSettled] = useState<Record<string, NodeBox>>({});

  useEffect(() => {
    setSettled((prev) => {
      const next: Record<string, NodeBox> = {};
      let stale = false;
      for (const [id, box] of Object.entries(prev)) {
        const saved = stored[id];
        if (saved && saved.x === box.x && saved.y === box.y && saved.w === box.w && saved.h === box.h) stale = true;
        else next[id] = box;
      }
      return stale ? next : prev;
    });
  }, [stored]);

  const boxOf = (item: Item): NodeBox =>
    live && live.id === item.id ? live.at : settled[item.id] ?? placed[item.id];

  const pointIn = (e: React.PointerEvent) => {
    const surface = surfaceRef.current!;
    const r = surface.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const beginMove = (e: React.PointerEvent, item: Item) => {
    if (e.button !== 0) return;
    e.preventDefault();
    if (!surfaceRef.current) return;
    capture(e.currentTarget, e.pointerId);
    const from = boxOf(item);
    const p = pointIn(e);
    gestureRef.current = { kind: 'move', id: item.id, from, at: from, grab: { x: p.x - from.x, y: p.y - from.y } };
    setLive({ id: item.id, at: from, kind: 'move' });
    onSelect(item.id);
  };

  const beginResize = (e: React.PointerEvent, item: Item, dx: number, dy: number) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const node = (e.currentTarget as HTMLElement).parentElement!;
    capture(e.currentTarget, e.pointerId);
    // A box with no stored size is drawn at its natural height, so read the
    // rendered size to resize from where the user actually sees the edges.
    const rect = node.getBoundingClientRect();
    const base = boxOf(item);
    const from: NodeBox = { x: base.x, y: base.y, w: base.w ?? rect.width, h: base.h ?? rect.height };
    gestureRef.current = { kind: 'resize', id: item.id, dx, dy, from, at: from };
    setLive({ id: item.id, at: from, kind: 'resize' });
    onSelect(item.id);
  };

  const onPointerMove = useCallback((e: React.PointerEvent) => {
    const g = gestureRef.current;
    if (!g || !surfaceRef.current) return;
    const p = pointIn(e);

    if (g.kind === 'move') {
      g.at = { ...g.from, x: Math.max(0, p.x - g.grab.x), y: Math.max(0, p.y - g.grab.y) };
    } else {
      const { from, dx, dy } = g;
      const right = from.x + from.w!;
      const bottom = from.y + from.h!;
      let { x, y } = from;
      let w = from.w!;
      let h = from.h!;
      if (dx === 1) w = Math.max(MIN_W, p.x - from.x);
      if (dx === -1) { x = Math.min(right - MIN_W, Math.max(0, p.x)); w = right - x; }
      if (dy === 1) h = Math.max(MIN_H, p.y - from.y);
      if (dy === -1) { y = Math.min(bottom - MIN_H, Math.max(0, p.y)); h = bottom - y; }
      g.at = { x, y, w, h };
    }
    setLive({ id: g.id, at: g.at, kind: g.kind });
  }, []);

  const onPointerUp = useCallback((e: React.PointerEvent) => {
    const g = gestureRef.current;
    gestureRef.current = null;
    setLive(null);
    if (!g) return;
    release(e.currentTarget, e.pointerId);

    const at: NodeBox = { x: Math.max(0, snap(g.at.x)), y: Math.max(0, snap(g.at.y)) };
    if (g.kind === 'resize') {
      at.w = Math.max(MIN_W, snap(g.at.w!));
      at.h = Math.max(MIN_H, snap(g.at.h!));
    } else if (g.from.w !== undefined) {
      at.w = g.from.w;
      at.h = g.from.h;
    }

    const same = at.x === g.from.x && at.y === g.from.y && at.w === g.from.w && at.h === g.from.h;
    if (same) return;
    setSettled((prev) => ({ ...prev, [g.id]: at }));
    void edit({ op: 'node', id: g.id, ...at });
  }, [edit]);

  /** Double-clicking empty canvas creates a concept where you clicked — the
   *  usual way of drawing on a UML canvas. */
  const onSurfaceDoubleClick = (e: React.MouseEvent) => {
    if (e.target !== e.currentTarget) return;
    const box = e.currentTarget.getBoundingClientRect();
    void edit({
      op: 'create',
      itemType: type.key,
      x: Math.max(0, snap(e.clientX - box.left - NODE_W / 2)),
      y: Math.max(0, snap(e.clientY - box.top - 24)),
    });
  };

  const extent = useMemo(() => {
    let right = 900;
    let bottom = 600;
    for (const item of items) {
      const b = settled[item.id] ?? placed[item.id];
      right = Math.max(right, b.x + (b.w ?? NODE_W) + 160);
      bottom = Math.max(bottom, b.y + (b.h ?? 160) + 160);
    }
    return { width: right, height: bottom };
  }, [items, placed, settled]);

  return (
    <div className="canvas" onMouseDown={(e) => { if (e.target === e.currentTarget) onSelect(null); }}>
      <div
        ref={surfaceRef}
        className="surface"
        style={{ width: extent.width, height: extent.height }}
        onMouseDown={(e) => { if (e.target === e.currentTarget) onSelect(null); }}
        onDoubleClick={onSurfaceDoubleClick}
      >
        {items.map((item) => {
          const b = boxOf(item);
          const selected = selectedId === item.id;
          return (
            <div
              key={item.id}
              className={`node${selected ? ' selected' : ''}${live?.id === item.id ? ' moving' : ''}${b.h ? ' sized' : ''}`}
              style={{ left: b.x, top: b.y, width: b.w ?? NODE_W, height: b.h }}
              onPointerDown={(e) => beginMove(e, item)}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              onDoubleClick={(e) => { e.stopPropagation(); onOpen(item.id); }}
            >
              <div className="node-name">
                {item.title}
                <span className="node-ref">{item.number}</span>
              </div>
              {item.description && <div className="node-body">{item.description}</div>}

              {selected && HANDLES.map(([name, dx, dy]) => (
                <span
                  key={name}
                  className={`handle ${name}`}
                  onPointerDown={(e) => beginResize(e, item, dx, dy)}
                  onPointerMove={onPointerMove}
                  onPointerUp={onPointerUp}
                  onPointerCancel={onPointerUp}
                />
              ))}
            </div>
          );
        })}

        {items.length === 0 && (
          <div className="canvas-hint">
            <Icon name="concept" size={18} />
            Double-click anywhere to add a {type.name.toLowerCase()}.
          </div>
        )}
      </div>
    </div>
  );
}
