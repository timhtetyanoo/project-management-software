import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Item, ItemTypeDef, Project } from '../src/core/types.ts';
import { Icon } from './icons.tsx';

export interface Point { x: number; y: number }

export type DiagramEdit = (op:
  | { op: 'position'; id: string; x: number; y: number }
  | { op: 'create'; itemType: string; x: number; y: number }
) => Promise<void>;

const NODE_W = 210;
const GRID = 20;
const MARGIN = 60;

/** Snap to the grid the canvas draws, the way a UML tool does — boxes line up
 *  without the user aiming. */
const snap = (n: number) => Math.round(n / GRID) * GRID;

/** A position for every item: stored where one exists, otherwise a tidy grid so
 *  a project that has never been arranged still opens as a readable diagram
 *  rather than a pile at the origin. */
function placeAll(items: Item[], stored: Record<string, Point>): Record<string, Point> {
  const out: Record<string, Point> = {};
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

  // Where a box was just dropped, held until the saved layout catches up.
  // Without this the box renders from the server's copy the instant the gesture
  // ends and snaps back to where it started for one round trip.
  const [dropped, setDropped] = useState<Record<string, Point>>({});

  useEffect(() => {
    setDropped((prev) => {
      const next: Record<string, Point> = {};
      let stale = false;
      for (const [id, p] of Object.entries(prev)) {
        const saved = stored[id];
        if (saved && saved.x === p.x && saved.y === p.y) stale = true;
        else next[id] = p;
      }
      return stale ? next : prev;
    });
  }, [stored]);

  // While a box is being dragged its position is local, so the pointer stays
  // glued to it; the move is written once, on release.
  //
  // The gesture is driven by pointer capture on the box itself rather than
  // window listeners added and removed as the position changes — that churn
  // drops moves mid-drag and is what made dragging stutter.
  const dragRef = useRef<{ id: string; grab: Point; from: Point; at: Point } | null>(null);
  const [dragging, setDragging] = useState<{ id: string; at: Point } | null>(null);

  const positionOf = (item: Item): Point =>
    dragging && dragging.id === item.id
      ? dragging.at
      : dropped[item.id] ?? placed[item.id];

  const onPointerDown = useCallback((e: React.PointerEvent, item: Item) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const surface = surfaceRef.current;
    if (!surface) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const box = surface.getBoundingClientRect();
    const from = placed[item.id];
    dragRef.current = {
      id: item.id,
      from,
      at: from,
      grab: { x: e.clientX - box.left - from.x, y: e.clientY - box.top - from.y },
    };
    setDragging({ id: item.id, at: from });
    onSelect(item.id);
  }, [placed, onSelect]);

  const onPointerMove = useCallback((e: React.PointerEvent) => {
    const d = dragRef.current;
    const surface = surfaceRef.current;
    if (!d || !surface) return;
    const box = surface.getBoundingClientRect();
    // Follow the pointer exactly while moving; snapping happens on release, so
    // the box does not jump between grid lines under the cursor.
    d.at = {
      x: Math.max(0, e.clientX - box.left - d.grab.x),
      y: Math.max(0, e.clientY - box.top - d.grab.y),
    };
    setDragging({ id: d.id, at: d.at });
  }, []);

  const onPointerUp = useCallback((e: React.PointerEvent) => {
    const d = dragRef.current;
    dragRef.current = null;
    setDragging(null);
    if (!d) return;
    (e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId);
    const at = { x: Math.max(0, snap(d.at.x)), y: Math.max(0, snap(d.at.y)) };
    if (at.x !== d.from.x || at.y !== d.from.y) {
      setDropped((prev) => ({ ...prev, [d.id]: at }));
      void edit({ op: 'position', id: d.id, x: at.x, y: at.y });
    }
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
      const p = dropped[item.id] ?? placed[item.id];
      right = Math.max(right, p.x + NODE_W + 160);
      bottom = Math.max(bottom, p.y + 300);
    }
    return { width: right, height: bottom };
  }, [items, placed, dropped]);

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
          const p = positionOf(item);
          return (
            <div
              key={item.id}
              className={`node${selectedId === item.id ? ' selected' : ''}${dragging?.id === item.id ? ' moving' : ''}`}
              style={{ left: p.x, top: p.y, width: NODE_W }}
              onPointerDown={(e) => onPointerDown(e, item)}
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
              {selectedId === item.id && (
                <>
                  <span className="handle tl" /><span className="handle tr" />
                  <span className="handle bl" /><span className="handle br" />
                </>
              )}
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
