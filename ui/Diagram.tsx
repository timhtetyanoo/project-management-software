import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Item, ItemTypeDef, LinkTypeDef, Project } from '../src/core/types.ts';
import { Icon } from './icons.tsx';
import { route, type Rect } from './route.ts';

export interface NodeBox { x: number; y: number; w?: number; h?: number }

export type DiagramEdit = (op:
  | { op: 'node'; id: string; x?: number; y?: number; w?: number; h?: number }
  | { op: 'create'; itemType: string; x: number; y: number }
  | { op: 'link'; from: string; role: string; to: string }
) => Promise<void>;

const NODE_W = 210;
const NODE_H = 120;
const MIN_W = 130;
const MIN_H = 64;
const GRID = 20;
const MARGIN = 60;

const snap = (n: number) => Math.round(n / GRID) * GRID;

/** Pointer capture throws if the pointer is already gone, and it is a
 *  convenience rather than a precondition — the gesture must start either way. */
function capture(el: Element, pointerId: number): void {
  try { (el as HTMLElement).setPointerCapture(pointerId); } catch { /* not essential */ }
}
function release(el: Element, pointerId: number): void {
  try { (el as HTMLElement).releasePointerCapture(pointerId); } catch { /* not essential */ }
}

const HANDLES = [
  ['nw', -1, -1], ['n', 0, -1], ['ne', 1, -1],
  ['w', -1, 0], ['e', 1, 0],
  ['sw', -1, 1], ['s', 0, 1], ['se', 1, 1],
] as const;

type Gesture =
  | { kind: 'move'; id: string; grab: { x: number; y: number }; from: NodeBox; at: NodeBox }
  | { kind: 'resize'; id: string; dx: number; dy: number; from: NodeBox; at: NodeBox };

/** What the palette is set to. A link role means "draw this relation next". */
type Tool = { kind: 'select' } | { kind: 'item' } | { kind: 'link'; role: string };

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

  const [tool, setTool] = useState<Tool>({ kind: 'select' });
  const [linkFrom, setLinkFrom] = useState<string | null>(null);

  const gestureRef = useRef<Gesture | null>(null);
  const [live, setLive] = useState<{ id: string; at: NodeBox; kind: Gesture['kind'] } | null>(null);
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

  const boxOf = useCallback((id: string): NodeBox =>
    live && live.id === id ? live.at : settled[id] ?? placed[id], [live, settled, placed]);

  /** Rendered heights, so a route can leave the real edge of a box that has
   *  never been given an explicit size. */
  const nodeRefs = useRef(new Map<string, HTMLDivElement>());
  const [heights, setHeights] = useState<Record<string, number>>({});

  useLayoutEffect(() => {
    const next: Record<string, number> = {};
    let changed = false;
    for (const item of items) {
      const el = nodeRefs.current.get(item.id);
      if (!el) continue;
      const h = el.offsetHeight;
      next[item.id] = h;
      if (heights[item.id] !== h) changed = true;
    }
    if (changed || Object.keys(next).length !== Object.keys(heights).length) setHeights(next);
  });

  const rectOf = useCallback((id: string): Rect => {
    const b = boxOf(id);
    return { x: b.x, y: b.y, w: b.w ?? NODE_W, h: b.h ?? heights[id] ?? NODE_H };
  }, [boxOf, heights]);

  const pointIn = (e: React.PointerEvent | React.MouseEvent) => {
    const r = surfaceRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const beginMove = (e: React.PointerEvent, item: Item) => {
    if (e.button !== 0 || tool.kind !== 'select') return;
    e.preventDefault();
    if (!surfaceRef.current) return;
    capture(e.currentTarget, e.pointerId);
    const from = boxOf(item.id);
    const p = pointIn(e);
    gestureRef.current = { kind: 'move', id: item.id, from, at: from, grab: { x: p.x - from.x, y: p.y - from.y } };
    setLive({ id: item.id, at: from, kind: 'move' });
    onSelect(item.id);
  };

  const beginResize = (e: React.PointerEvent, item: Item, dx: number, dy: number) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    capture(e.currentTarget, e.pointerId);
    const base = boxOf(item.id);
    const r = rectOf(item.id);
    const from: NodeBox = { x: base.x, y: base.y, w: r.w, h: r.h };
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
    if (at.x === g.from.x && at.y === g.from.y && at.w === g.from.w && at.h === g.from.h) return;
    setSettled((prev) => ({ ...prev, [g.id]: at }));
    void edit({ op: 'node', id: g.id, ...at });
  }, [edit]);

  /** With a tool picked, clicking a node is drawing rather than selecting. */
  const onNodeClick = (item: Item) => {
    if (tool.kind === 'link') {
      if (!linkFrom) { setLinkFrom(item.id); return; }
      if (linkFrom !== item.id) void edit({ op: 'link', from: linkFrom, role: tool.role, to: item.id });
      setLinkFrom(null);
      setTool({ kind: 'select' });
      return;
    }
    onSelect(item.id);
  };

  const onSurfaceClick = (e: React.MouseEvent) => {
    if (e.target !== e.currentTarget) return;
    if (tool.kind === 'item') {
      const p = pointIn(e);
      void edit({
        op: 'create', itemType: type.key,
        x: Math.max(0, snap(p.x - NODE_W / 2)), y: Math.max(0, snap(p.y - 24)),
      });
      setTool({ kind: 'select' });
      return;
    }
    setLinkFrom(null);
    onSelect(null);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setTool({ kind: 'select' });
      setLinkFrom(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  /** Every edge on this diagram: links between two items of this type, both of
   *  which are on the canvas. Drawn once per pair per role. */
  const edges = useMemo(() => {
    const here = new Set(items.map((i) => i.id));
    const out: { key: string; role: string; from: string; to: string }[] = [];
    for (const item of items) {
      const seen = new Set<string>();
      for (const link of item.links) {
        if (!here.has(link.to)) continue;
        const key = `${item.id}:${link.role}:${link.to}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ key, role: link.role, from: item.id, to: link.to });
      }
    }
    return out;
  }, [items]);

  const extent = useMemo(() => {
    let right = 900;
    let bottom = 600;
    for (const item of items) {
      const b = settled[item.id] ?? placed[item.id];
      right = Math.max(right, b.x + (b.w ?? NODE_W) + 160);
      bottom = Math.max(bottom, b.y + (b.h ?? heights[item.id] ?? NODE_H) + 160);
    }
    return { width: right, height: bottom };
  }, [items, placed, settled, heights]);

  const tools = useMemo(() => {
    const relations = Object.values(project.schema.linkTypes).filter((l: LinkTypeDef) => {
      const fromOk = l.from === '*' || l.from.includes(type.key);
      const toOk = l.to === '*' || l.to === 'same-type' || l.to.includes(type.key);
      return fromOk && toOk;
    });
    return relations;
  }, [project.schema.linkTypes, type.key]);

  return (
    <div className="diagram">
      <div className="palette">
        <div className="palette-label">Draw</div>
        <button className={tool.kind === 'select' ? 'on' : ''} title="Select (Esc)"
          onClick={() => { setTool({ kind: 'select' }); setLinkFrom(null); }}>
          <Icon name="select" size={16} /> Select
        </button>
        <button className={tool.kind === 'item' ? 'on' : ''} title={`Click the canvas to place a ${type.name.toLowerCase()}`}
          onClick={() => { setTool({ kind: 'item' }); setLinkFrom(null); }}>
          <Icon name={type.key === 'concept' ? 'concept' : 'item'} size={16} /> {type.name}
        </button>

        {tools.length > 0 && <div className="palette-label">Relations</div>}
        {tools.map((relation) => (
          <button key={relation.key}
            className={tool.kind === 'link' && tool.role === relation.key ? 'on' : ''}
            title="Click the source, then the target"
            onClick={() => { setTool({ kind: 'link', role: relation.key }); setLinkFrom(null); }}>
            <Icon name="relation" size={16} /> {relation.name}
          </button>
        ))}

        {tool.kind !== 'select' && (
          <div className="palette-hint">
            {tool.kind === 'item'
              ? 'Click the canvas to place it.'
              : linkFrom ? 'Now click the target.' : 'Click the source.'}
          </div>
        )}
      </div>

      <div className={`canvas tool-${tool.kind}`}>
        <div
          ref={surfaceRef}
          className="surface"
          style={{ width: extent.width, height: extent.height }}
          onClick={onSurfaceClick}
          onDoubleClick={(e) => {
            if (e.target !== e.currentTarget || tool.kind !== 'select') return;
            const p = pointIn(e);
            void edit({
              op: 'create', itemType: type.key,
              x: Math.max(0, snap(p.x - NODE_W / 2)), y: Math.max(0, snap(p.y - 24)),
            });
          }}
        >
          <svg className="edges" width={extent.width} height={extent.height}>
            {edges.map((edge) => {
              const r = route(rectOf(edge.from), rectOf(edge.to));
              return <path key={edge.key} className="edge" d={r.d} />;
            })}
          </svg>

          {items.map((item) => {
            const b = boxOf(item.id);
            const selected = selectedId === item.id;
            return (
              <div
                key={item.id}
                ref={(el) => { if (el) nodeRefs.current.set(item.id, el); else nodeRefs.current.delete(item.id); }}
                className={`node${selected ? ' selected' : ''}${live?.id === item.id ? ' moving' : ''}${b.h ? ' sized' : ''}${linkFrom === item.id ? ' source' : ''}`}
                style={{ left: b.x, top: b.y, width: b.w ?? NODE_W, height: b.h }}
                onPointerDown={(e) => beginMove(e, item)}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerUp}
                onClick={(e) => { e.stopPropagation(); onNodeClick(item); }}
                onDoubleClick={(e) => { e.stopPropagation(); if (tool.kind === 'select') onOpen(item.id); }}
              >
                <div className="node-name">
                  {item.title}
                  <span className="node-ref">{item.number}</span>
                </div>
                {item.description && <div className="node-body">{item.description}</div>}

                {selected && tool.kind === 'select' && HANDLES.map(([name, dx, dy]) => (
                  <span key={name} className={`handle ${name}`}
                    onPointerDown={(e) => beginResize(e, item, dx, dy)}
                    onPointerMove={onPointerMove}
                    onPointerUp={onPointerUp}
                    onPointerCancel={onPointerUp} />
                ))}
              </div>
            );
          })}

          {items.length === 0 && (
            <div className="canvas-hint">
              <Icon name="concept" size={18} />
              Pick {type.name} from the palette, or double-click the canvas.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
