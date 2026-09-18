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
  const placed = useMemo(() => placeAll(items, project.layout), [items, project.layout]);

  // While a box is being dragged its position is local, so the pointer stays
  // glued to it; the move is written once, on release.
  const [drag, setDrag] = useState<{ id: string; at: Point; from: Point; grab: Point } | null>(null);

  const positionOf = (item: Item): Point =>
    drag && drag.id === item.id ? drag.at : placed[item.id];

  useEffect(() => {
    if (!drag) return;
    const onMove = (e: MouseEvent) => {
      const surface = surfaceRef.current;
      if (!surface) return;
      const box = surface.getBoundingClientRect();
      setDrag((d) => d && ({
        ...d,
        at: {
          x: Math.max(0, snap(e.clientX - box.left - d.grab.x)),
          y: Math.max(0, snap(e.clientY - box.top - d.grab.y)),
        },
      }));
    };
    const onUp = () => {
      setDrag((d) => {
        if (d && (d.at.x !== d.from.x || d.at.y !== d.from.y)) {
          void edit({ op: 'position', id: d.id, x: d.at.x, y: d.at.y });
        }
        return null;
      });
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [drag, edit]);

  const startDrag = useCallback((e: React.MouseEvent, item: Item) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const surface = surfaceRef.current;
    if (!surface) return;
    const box = surface.getBoundingClientRect();
    const from = placed[item.id];
    onSelect(item.id);
    setDrag({
      id: item.id,
      from,
      at: from,
      grab: { x: e.clientX - box.left - from.x, y: e.clientY - box.top - from.y },
    });
  }, [placed, onSelect]);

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
      const p = placed[item.id];
      right = Math.max(right, p.x + NODE_W + 160);
      bottom = Math.max(bottom, p.y + 300);
    }
    return { width: right, height: bottom };
  }, [items, placed]);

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
              className={`node${selectedId === item.id ? ' selected' : ''}${drag?.id === item.id ? ' moving' : ''}`}
              style={{ left: p.x, top: p.y, width: NODE_W }}
              onMouseDown={(e) => startDrag(e, item)}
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
