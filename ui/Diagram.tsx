import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Item, ArtifactDef, Multiplicity, Project } from '../src/core/types.ts';
import { Icon } from './icons.tsx';
import { route, type Rect } from './route.ts';
import { EdgeMarkers, EDGE_STYLE } from './markers.tsx';
import { relKey, relationsAmong, resolveFilter, type DiagramFilter } from './view.ts';

export interface NodeBox { x: number; y: number; w?: number; h?: number }

export type DiagramOp =
  | { op: 'node'; id: string; x?: number; y?: number; w?: number; h?: number }
  | { op: 'create'; artifact: string; x: number; y: number }
  | { op: 'link'; from: string; role: string; to: string }
  | { op: 'unlink'; from: string; role: string; to: string }
  | { op: 'multiplicity'; from: string; role: string; to: string; end: 'source' | 'target'; value: string }
  | { op: 'delete'; id: string }
  | { op: 'restore'; removed: unknown; box?: NodeBox };

/** Edits resolve to whatever the server sent back, so a caller can keep the
 *  inverse of what it just did. */
export type DiagramEdit = (op: DiagramOp) => Promise<{ id?: string; removed?: unknown; box?: NodeBox } | void>;

/** The inverse of one canvas edit — last in, first out, local to this view.
 *  Diagram-local because these are drawing actions: undo here should not reach
 *  back and unpick something typed in the drawer. */
type Undo =
  | { label: string; op: DiagramOp }
  /** Filtering is a drawing action too — it changes what is on the canvas —
   *  and Undo sits in the same palette as the buttons that do it, so it has to
   *  take them back as well. Restoring the whole filter rather than reversing
   *  one step is exact, and a filter is three small fields. */
  | { label: string; filter: DiagramFilter };

const NODE_W = 210;
const NODE_H = 120;
const MIN_W = 130;
const MIN_H = 64;
const GRID = 20;
const MARGIN = 60;
/** Empty room kept on every side of the outermost node, so there is always
 *  somewhere to put the next one. */
const PAD = 240;

const ZOOMS = [0.4, 0.5, 0.65, 0.8, 1, 1.25, 1.5, 2];
const clampZoom = (z: number) => Math.min(ZOOMS[ZOOMS.length - 1], Math.max(ZOOMS[0], z));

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
type Tool = { kind: 'select' } | { kind: 'pan' } | { kind: 'item' } | { kind: 'link'; role: string };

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

/** Every item as a checklist, ticked if it is in the view, and below it the
 *  relations among what is shown. Ticking puts a thing in, unticking takes it
 *  out — the list is the view, so the picker is too. Drawn by the page rather
 *  than a native multi-select, which is a scrolling box, not a dropdown. */
function ViewPicker({ plural, every, everyRelation, shown, relations, onItem, onRelation }: {
  plural: string;
  every: Item[];
  everyRelation: string[];
  shown: { items: Set<string>; relations: Set<string> };
  relations: Project['schema']['relations'];
  onItem: (id: string, on: boolean) => void;
  onRelation: (key: string, on: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  /** Where the menu sits, in window coordinates. It is fixed rather than
   *  hanging below the button inside the palette, which scrolls — there it ran
   *  off the bottom of the window. It opens upward when there is more room
   *  above, and is never taller than the room it has. */
  const [at, setAt] = useState<{ right: number; top?: number; bottom?: number; maxHeight: number } | null>(null);

  const toggle = () => {
    if (open) { setOpen(false); return; }
    const b = ref.current!.getBoundingClientRect();
    const gap = 6;
    const below = window.innerHeight - b.bottom - gap * 2;
    const above = b.top - gap * 2;
    const right = window.innerWidth - b.right;
    setAt(below >= 320 || below >= above
      ? { right, top: b.bottom + gap, maxHeight: below }
      : { right, bottom: window.innerHeight - b.top + gap, maxHeight: above });
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); setOpen(false); } };
    // Placed once, against the window: if anything under it scrolls or the
    // window resizes, it would come adrift from its button, so it closes.
    const drift = (e: Event) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const resize = () => setOpen(false);
    window.addEventListener('pointerdown', away);
    window.addEventListener('keydown', esc, true);
    window.addEventListener('scroll', drift, true);
    window.addEventListener('resize', resize);
    return () => {
      window.removeEventListener('pointerdown', away);
      window.removeEventListener('keydown', esc, true);
      window.removeEventListener('scroll', drift, true);
      window.removeEventListener('resize', resize);
    };
  }, [open]);

  const title = (id: string) => every.find((i) => i.id === id)?.title ?? id;
  // Only lines whose two ends are both in the view can be in it.
  const lines = everyRelation.filter((k) => {
    const [from, , to] = k.split('|');
    return shown.items.has(from) && shown.items.has(to);
  });

  return (
    <div className="viewpicker" ref={ref}>
      <button className={open ? 'on' : ''} onClick={toggle}
        title={`Choose which ${plural.toLowerCase()} are in this view`}>
        <Icon name="columns" size={16} /> {plural}
        <span className="count">{shown.items.size}/{every.length}</span>
      </button>
      {open && at && (
        <div className="viewpicker-menu"
          style={{ right: at.right, top: at.top, bottom: at.bottom, maxHeight: at.maxHeight }}>
          <div className="viewpicker-label">{plural}</div>
          {every.map((i) => (
            <label key={i.id} className="viewpicker-row">
              <input type="checkbox" checked={shown.items.has(i.id)}
                onChange={(e) => onItem(i.id, e.target.checked)} />
              <span className="num">{i.id}</span>
              <span className="name">{i.title}</span>
            </label>
          ))}
          {lines.length > 0 && (
            <>
              <div className="viewpicker-label">Relations</div>
              {lines.map((k) => {
                const [from, role, to] = k.split('|');
                return (
                  <label key={k} className="viewpicker-row">
                    <input type="checkbox" checked={shown.relations.has(k)}
                      onChange={(e) => onRelation(k, e.target.checked)} />
                    <span className="name">
                      {title(from)} <em>{(relations[role]?.name ?? role).toLowerCase()}</em> {title(to)}
                    </span>
                  </label>
                );
              })}
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** A multiplicity sits just off the box it belongs to, beside the line — out
 *  along the direction the line leaves, and clear of it across. */
function EndLabel({ at, dir, text }: {
  at: { x: number; y: number }; dir: { x: number; y: number }; text?: string;
}) {
  if (!text) return null;
  const along = 11;
  const clear = 8;
  return (
    <text
      className="edge-mult"
      x={at.x + dir.x * along + (dir.x === 0 ? clear : 0)}
      y={at.y + dir.y * along + (dir.y === 0 ? -clear : 4)}
      textAnchor={dir.x > 0 ? 'start' : dir.x < 0 ? 'end' : 'start'}
    >
      {text}
    </text>
  );
}

export function Diagram({
  project, type, items: all, selectedId, onSelect, onOpen, onOpenRelation, filter, setFilter, edit,
}: {
  project: Project;
  type: ArtifactDef;
  items: Item[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onOpen: (id: string) => void;
  /** A line, like a box, opens its own detail. */
  onOpenRelation: (rel: { from: string; role: string; to: string }) => void;
  /** Held above, because the views that name a filter live in the topbar. */
  filter: DiagramFilter;
  setFilter: React.Dispatch<React.SetStateAction<DiagramFilter>>;
  edit: DiagramEdit;
}) {
  const surfaceRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  // The pointer handlers are memoised so they stay stable through a gesture,
  // which means they would capture the zoom as it was when they were made. A
  // ref keeps the conversion reading the current one.
  const zoomRef = useRef(1);
  zoomRef.current = zoom;
  /** Wheel deltas accumulate here. A trackpad pinch fires a burst of ctrl+wheel
   *  events, so zooming per event runs away; one step per threshold crossed
   *  makes it move at a readable pace. */
  const wheelAccRef = useRef(0);
  /** Read by the memoised pointer handlers, for the same reason as the zoom. */
  const frameRef = useRef({ x: 0, y: 0 });
  const stored = useMemo(() => project.layouts[type.key] ?? {}, [project.layouts, type.key]);

  /** Every item of the artifact and every relation among them, ignoring the
   *  search box: a view is a subset of the model, not of a search, so editing
   *  one while searching must not quietly drop whatever the search hides. */
  const every = useMemo(() => project.items.filter((i) => i.artifact === type.key), [project.items, type.key]);
  const everyRelation = useMemo(() => relationsAmong(project, type.key, every), [project, type.key, every]);

  /** The view as concrete lists. However it was arrived at — scoping, removing,
   *  adding one at a time — this is what is on screen and what saving writes. */
  const shown = useMemo(() => resolveFilter(filter, project, type.key, every), [filter, project, type.key, every]);
  const items = useMemo(() => all.filter((i) => shown.items.has(i.id)), [all, shown]);

  const placed = useMemo(() => placeAll(items, stored), [items, stored]);
  const filtered = shown.items.size < every.length || shown.relations.size < everyRelation.length;

  /** Replace the lists, remembering the old ones for Undo. The name stays: an
   *  edit to a view is an edit to that view, not a step out of it. */
  const narrow = (label: string, items: Iterable<string>, relations: Iterable<string>) => {
    remember({ label, filter });
    setFilter({ ...filter, items: [...items], relations: [...relations] });
  };
  const touches = (key: string, id: string) => key.startsWith(`${id}|`) || key.endsWith(`|${id}`);

  const [tool, setTool] = useState<Tool>({ kind: 'select' });
  const [linkFrom, setLinkFrom] = useState<string | null>(null);
  // Holding space pans without giving up the current tool, the way every
  // drawing tool does it.
  const [spaceHeld, setSpaceHeld] = useState(false);
  const panRef = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const [panning, setPanning] = useState(false);
  const [selectedEdge, setSelectedEdge] = useState<{ from: string; role: string; to: string } | null>(null);
  const [undoStack, setUndoStack] = useState<Undo[]>([]);

  const remember = useCallback((entry: Undo) => {
    setUndoStack((prev) => [...prev.slice(-49), entry]);
  }, []);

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

  /** Client coordinates back to canvas coordinates. The surface is scaled, so
   *  its rect is in screen pixels and has to be divided back out — otherwise
   *  every drag would move by the wrong amount at any zoom but 100%. */
  const pointIn = (e: React.PointerEvent | React.MouseEvent) => {
    const r = surfaceRef.current!.getBoundingClientRect();
    const z = zoomRef.current;
    const f = frameRef.current;
    return { x: (e.clientX - r.left) / z + f.x, y: (e.clientY - r.top) / z + f.y };
  };

  /** Zoom about a point on screen, so what is under the pointer stays put. */
  const zoomTo = useCallback((next: number, at?: { clientX: number; clientY: number }) => {
    const canvas = canvasRef.current;
    const z = clampZoom(next);
    // Update the ref straight away, not on the next render: a burst of wheel
    // events would otherwise each read the pre-burst zoom and all compute the
    // same single step.
    const current = zoomRef.current;
    zoomRef.current = z;
    setZoom(() => {
      if (!canvas || !at || z === current) return z;
      const r = canvas.getBoundingClientRect();
      const localX = at.clientX - r.left;
      const localY = at.clientY - r.top;
      const contentX = (canvas.scrollLeft + localX) / current;
      const contentY = (canvas.scrollTop + localY) / current;
      requestAnimationFrame(() => {
        canvas.scrollLeft = contentX * z - localX;
        canvas.scrollTop = contentY * z - localY;
      });
      return z;
    });
  }, []);

  const step = useCallback((direction: 1 | -1) => {
    const i = ZOOMS.findIndex((z) => z >= zoom - 0.001);
    const next = ZOOMS[Math.min(ZOOMS.length - 1, Math.max(0, i + direction))];
    zoomTo(next ?? zoom);
  }, [zoom, zoomTo]);

  const beginMove = (e: React.PointerEvent, item: Item) => {
    if (e.button !== 0 || tool.kind !== 'select' || spaceHeld) return;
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
      g.at = { ...g.from, x: p.x - g.grab.x, y: p.y - g.grab.y };
    } else {
      const { from, dx, dy } = g;
      const right = from.x + from.w!;
      const bottom = from.y + from.h!;
      let { x, y } = from;
      let w = from.w!;
      let h = from.h!;
      if (dx === 1) w = Math.max(MIN_W, p.x - from.x);
      if (dx === -1) { x = Math.min(right - MIN_W, p.x); w = right - x; }
      if (dy === 1) h = Math.max(MIN_H, p.y - from.y);
      if (dy === -1) { y = Math.min(bottom - MIN_H, p.y); h = bottom - y; }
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
    const at: NodeBox = { x: snap(g.at.x), y: snap(g.at.y) };
    if (g.kind === 'resize') {
      at.w = Math.max(MIN_W, snap(g.at.w!));
      at.h = Math.max(MIN_H, snap(g.at.h!));
    } else if (g.from.w !== undefined) {
      at.w = g.from.w;
      at.h = g.from.h;
    }
    if (at.x === g.from.x && at.y === g.from.y && at.w === g.from.w && at.h === g.from.h) return;
    setSettled((prev) => ({ ...prev, [g.id]: at }));
    remember({ label: g.kind === 'resize' ? 'resize' : 'move', op: { op: 'node', id: g.id, ...g.from } });
    void edit({ op: 'node', id: g.id, ...at });
  }, [edit, remember]);

  /** With a tool picked, clicking a node is drawing rather than selecting. */
  const onNodeClick = (item: Item) => {
    if (tool.kind === 'link') {
      if (!linkFrom) { setLinkFrom(item.id); return; }
      if (linkFrom !== item.id) {
        remember({ label: 'link', op: { op: 'unlink', from: linkFrom, role: tool.role, to: item.id } });
        void edit({ op: 'link', from: linkFrom, role: tool.role, to: item.id });
        const key = relKey(linkFrom, tool.role, item.id);
        setFilter((f) => (f.relations === null ? f : { ...f, relations: [...f.relations, key] }));
      }
      setLinkFrom(null);
      setTool({ kind: 'select' });
      return;
    }
    setSelectedEdge(null);
    onSelect(item.id);
  };

  const panMode = tool.kind === 'pan' || spaceHeld;

  /** Pan by dragging the canvas: with the hand tool, with space held, or with
   *  the middle button whatever the tool is set to. */
  const onCanvasPointerDown = (e: React.PointerEvent) => {
    const middle = e.button === 1;
    if (!middle && !(panMode && e.button === 0)) return;
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    capture(e.currentTarget, e.pointerId);
    panRef.current = { x: e.clientX, y: e.clientY, left: canvas.scrollLeft, top: canvas.scrollTop };
    setPanning(true);
  };

  const onCanvasPointerMove = (e: React.PointerEvent) => {
    const start = panRef.current;
    const canvas = canvasRef.current;
    if (!start || !canvas) return;
    canvas.scrollLeft = start.left - (e.clientX - start.x);
    canvas.scrollTop = start.top - (e.clientY - start.y);
  };

  const onCanvasPointerUp = (e: React.PointerEvent) => {
    if (!panRef.current) return;
    panRef.current = null;
    setPanning(false);
    release(e.currentTarget, e.pointerId);
  };

  const onSurfaceClick = (e: React.MouseEvent) => {
    if (e.target !== e.currentTarget || panMode) return;
    if (tool.kind === 'item') {
      const p = pointIn(e);
      void place(snap(p.x - NODE_W / 2), snap(p.y - 24));
      setTool({ kind: 'select' });
      return;
    }
    setLinkFrom(null);
    setSelectedEdge(null);
    onSelect(null);
  };

  const place = async (x: number, y: number) => {
    const result = await edit({ op: 'create', artifact: type.key, x, y });
    if (!result || !result.id) return;
    remember({ label: 'add', op: { op: 'delete', id: result.id } });
    // Drawn inside a view, it belongs to that view — otherwise it would
    // disappear the moment it was placed.
    const id = result.id;
    setFilter((f) => (f.items === null ? f : { ...f, items: [...f.items, id] }));
  };

  /** Delete whatever is selected: an edge is just its link, a node takes its
   *  edges with it. Both hand back enough to put back. */
  const deleteSelection = useCallback(async () => {
    if (selectedEdge) {
      const { from, role, to } = selectedEdge;
      setSelectedEdge(null);
      remember({ label: 'delete link', op: { op: 'link', from, role, to } });
      await edit({ op: 'unlink', from, role, to });
      return;
    }
    if (!selectedId) return;
    const box = boxOf(selectedId);
    const result = await edit({ op: 'delete', id: selectedId });
    onSelect(null);
    if (result && result.removed) {
      remember({ label: 'delete', op: { op: 'restore', removed: result.removed, box: result.box ?? box } });
    }
  }, [selectedEdge, selectedId, edit, remember, boxOf, onSelect]);

  const undo = useCallback(async () => {
    const entry = undoStack[undoStack.length - 1];
    if (!entry) return;
    setUndoStack((prev) => prev.slice(0, -1));
    if ('filter' in entry) setFilter(entry.filter);
    else await edit(entry.op);
  }, [undoStack, edit, setFilter]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      // Always swallow it: left alone, the browser zooms the whole page.
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();

      wheelAccRef.current += e.deltaY;
      const THRESHOLD = 60;
      if (Math.abs(wheelAccRef.current) < THRESHOLD) return;
      const direction = wheelAccRef.current < 0 ? 1 : -1;
      wheelAccRef.current = 0;

      const current = zoomRef.current;
      const i = ZOOMS.findIndex((z) => z >= current - 0.001);
      const next = ZOOMS[Math.min(ZOOMS.length - 1, Math.max(0, i + direction))];
      if (next) zoomTo(next, e);
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, [zoomTo]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Typing in a field is not a canvas shortcut.
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;

      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        setSpaceHeld(true);
        return;
      }
      if (e.key === 'Escape') {
        setTool({ kind: 'select' });
        setLinkFrom(null);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        step(1);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key === '-') {
        e.preventDefault();
        step(-1);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key === '0') {
        e.preventDefault();
        setZoom(1);
        return;
      }
      if ((e.key === 'z' || e.key === 'Z') && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        void undo();
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        void deleteSelection();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => { if (e.code === 'Space') setSpaceHeld(false); };
    // A window that loses focus mid-drag would otherwise stay stuck in pan.
    const onBlur = () => setSpaceHeld(false);
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [undo, deleteSelection, step]);

  /** Every edge on this diagram: links between two items of this artifact, both of
   *  which are on the canvas. Drawn once per pair per role. */
  const edges = useMemo(() => {
    const here = new Set(items.map((i) => i.id));
    const out: { key: string; role: string; from: string; to: string; multiplicity?: Multiplicity }[] = [];
    for (const item of items) {
      const seen = new Set<string>();
      for (const link of item.links) {
        if (!here.has(link.to)) continue;
        if (!shown.relations.has(relKey(item.id, link.role, link.to))) continue;
        const key = `${item.id}:${link.role}:${link.to}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ key, role: link.role, from: item.id, to: link.to, multiplicity: link.multiplicity });
      }
    }
    return out;
  }, [items, shown]);

  /** The drawn area: the bounding box of every node grown by PAD on all four
   *  sides, so each edge has room for the next one. Put something in that
   *  margin and the frame grows again, so the canvas never runs out of border.
   *  The origin goes negative freely — a node dragged left of where the diagram
   *  used to start takes the origin with it — and is floored to the grid so the
   *  background lines stay where the nodes snap. */
  const frame = useMemo(() => {
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    for (const item of items) {
      const b = settled[item.id] ?? placed[item.id];
      if (!b) continue;
      left = Math.min(left, b.x);
      top = Math.min(top, b.y);
      right = Math.max(right, b.x + (b.w ?? NODE_W));
      bottom = Math.max(bottom, b.y + (b.h ?? heights[item.id] ?? NODE_H));
    }
    if (!Number.isFinite(left)) { left = 0; top = 0; right = 0; bottom = 0; }
    const x = Math.floor((left - PAD) / GRID) * GRID;
    const y = Math.floor((top - PAD) / GRID) * GRID;
    return { x, y, width: Math.max(900, right + PAD - x), height: Math.max(600, bottom + PAD - y) };
  }, [items, placed, settled, heights]);
  frameRef.current = frame;

  /** Growing the frame to the left or the top shifts every node right or down
   *  by the same amount. Taking that out of the scroll offset in the same frame
   *  keeps the diagram still on screen while its edge moves. */
  const originRef = useRef<{ x: number; y: number } | null>(null);
  useLayoutEffect(() => {
    const was = originRef.current;
    originRef.current = { x: frame.x, y: frame.y };
    const canvas = canvasRef.current;
    if (!was || !canvas) return;
    if (was.x !== frame.x) canvas.scrollLeft += (was.x - frame.x) * zoom;
    if (was.y !== frame.y) canvas.scrollTop += (was.y - frame.y) * zoom;
  }, [frame.x, frame.y, zoom]);

  // Only relations are drawable. A trace link joins two artifacts and belongs
  // to neither one's diagram, so it never appears in this palette.
  const tools = useMemo(
    () => Object.values(project.schema.relations).filter((r) => r.on === type.key),
    [project.schema.relations, type.key],
  );

  return (
    <div className="diagram">
      <div
        className={`canvas tool-${tool.kind}${panMode ? ' pannable' : ''}${panning ? ' panning' : ''}`}
        ref={canvasRef}
        onPointerDown={onCanvasPointerDown}
        onPointerMove={onCanvasPointerMove}
        onPointerUp={onCanvasPointerUp}
        onPointerCancel={onCanvasPointerUp}
      >
        <div className="zoomer" style={{ width: frame.width * zoom, height: frame.height * zoom }}>
        <div
          ref={surfaceRef}
          className="surface"
          style={{
            width: frame.width,
            height: frame.height,
            transform: `scale(${zoom})`,
            transformOrigin: '0 0',
          }}
          onClick={onSurfaceClick}
          onDoubleClick={(e) => {
            if (e.target !== e.currentTarget || tool.kind !== 'select') return;
            const p = pointIn(e);
            void place(snap(p.x - NODE_W / 2), snap(p.y - 24));
          }}
        >
          <svg className="edges" width={frame.width} height={frame.height}>
            <title>Relations</title>
            <EdgeMarkers />
            {/* Routes are in diagram coordinates; the frame origin is where they
                land on the surface. */}
            <g transform={`translate(${-frame.x}, ${-frame.y})`}>
            {edges.map((edge) => {
              const r = route(rectOf(edge.from), rectOf(edge.to));
              const def = project.schema.relations[edge.role];
              const style = EDGE_STYLE[def?.notation ?? 'association'] ?? {};
              const on = selectedEdge?.from === edge.from
                && selectedEdge?.role === edge.role
                && selectedEdge?.to === edge.to;
              return (
                <g key={edge.key}>
                  {/* A 1px line is not a click target; this one is, and is invisible. */}
                  <path className="edge-hit" d={r.d}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelect(null);
                      setSelectedEdge({ from: edge.from, role: edge.role, to: edge.to });
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      onOpenRelation({ from: edge.from, role: edge.role, to: edge.to });
                    }} />
                  <path
                    className={`edge${on ? ' on' : ''}`}
                    d={r.d}
                    strokeDasharray={style.dash}
                    markerStart={style.markerStart}
                    markerEnd={style.markerEnd}
                  />
                  {def?.stereotype && (
                    <text className="edge-label" x={r.mid.x} y={r.mid.y - 6} textAnchor="middle">
                      {`\u00ab${def.stereotype}\u00bb`}
                    </text>
                  )}
                  <EndLabel at={r.from} dir={r.fromDir} text={edge.multiplicity?.source} />
                  <EndLabel at={r.to} dir={r.toDir} text={edge.multiplicity?.target} />
                </g>
              );
            })}
            </g>
          </svg>

          {items.map((item) => {
            const b = boxOf(item.id);
            const selected = selectedId === item.id;
            return (
              <div
                key={item.id}
                ref={(el) => { if (el) nodeRefs.current.set(item.id, el); else nodeRefs.current.delete(item.id); }}
                className={`node${selected ? ' selected' : ''}${live?.id === item.id ? ' moving' : ''}${b.h ? ' sized' : ''}${linkFrom === item.id ? ' source' : ''}`}
                style={{ left: b.x - frame.x, top: b.y - frame.y, width: b.w ?? NODE_W, height: b.h }}
                onPointerDown={(e) => beginMove(e, item)}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerUp}
                onClick={(e) => { e.stopPropagation(); onNodeClick(item); }}
                onDoubleClick={(e) => { e.stopPropagation(); if (tool.kind === 'select') onOpen(item.id); }}
              >
                <div className="node-name">
                  {item.title}
                  <span className="node-ref">{item.id}</span>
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

      <div className="palette">
        <div className="palette-label">Draw</div>
        <button className={tool.kind === 'select' ? 'on' : ''} title="Select (Esc)"
          onClick={() => { setTool({ kind: 'select' }); setLinkFrom(null); }}>
          <Icon name="select" size={16} /> Select
        </button>
        <button className={tool.kind === 'pan' ? 'on' : ''} title="Drag to pan (or hold Space, or drag with the middle button)"
          onClick={() => { setTool({ kind: 'pan' }); setLinkFrom(null); }}>
          <Icon name="hand" size={16} /> Pan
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
            <Icon name={`notation-${relation.notation}`} size={18} /> {relation.name}
          </button>
        ))}

        <div className="palette-label">Filter</div>
        <button disabled={!selectedId}
          title={`Keep only this ${type.name.toLowerCase()}, whatever links to or from it, and the relations between them`}
          onClick={() => {
            if (!selectedId) return;
            const near = new Set([selectedId]);
            for (const key of everyRelation) {
              const [from, , to] = key.split('|');
              if (from === selectedId) near.add(to);
              if (to === selectedId) near.add(from);
            }
            narrow('scope', near, everyRelation.filter((k) => {
              const [from, , to] = k.split('|');
              return near.has(from) && near.has(to);
            }));
          }}>
          <Icon name="scope" size={16} /> Scope
        </button>
        <button disabled={!selectedId && !selectedEdge}
          title="Take the selected box or line out of this view, leaving it in the model"
          onClick={() => {
            if (selectedEdge) {
              const key = relKey(selectedEdge.from, selectedEdge.role, selectedEdge.to);
              narrow('hide relation', shown.items, [...shown.relations].filter((k) => k !== key));
              setSelectedEdge(null);
            } else if (selectedId) {
              narrow('hide', [...shown.items].filter((i) => i !== selectedId),
                [...shown.relations].filter((k) => !touches(k, selectedId)));
              onSelect(null);
            }
          }}>
          <Icon name="hide" size={16} /> Remove from view
        </button>
        <ViewPicker plural={type.plural} every={every} everyRelation={everyRelation} shown={shown}
          relations={project.schema.relations}
          onItem={(id, on) => (on
            ? narrow('add to view', [...shown.items, id], [
              ...shown.relations,
              // what links it to what is already here comes with it
              ...everyRelation.filter((k) => !shown.relations.has(k) && touches(k, id)
                && k.split('|').filter((_, n) => n !== 1).every((end) => end === id || shown.items.has(end))),
            ])
            : narrow('remove from view', [...shown.items].filter((i) => i !== id),
              [...shown.relations].filter((k) => !touches(k, id))))}
          onRelation={(key, on) => narrow(on ? 'add to view' : 'remove from view', shown.items,
            on ? [...shown.relations, key] : [...shown.relations].filter((k) => k !== key))} />
        <button disabled={!filtered} title="Put every box and line back into this view"
          onClick={() => {
            remember({ label: 'show all', filter });
            setFilter({ ...filter, items: null, relations: null });
          }}>
          <Icon name="close" size={16} /> Show all
        </button>
        {filtered && (
          <div className="palette-note">
            Showing {shown.items.size} of {every.length}
            {shown.relations.size < everyRelation.length && `, ${shown.relations.size} of ${everyRelation.length} relations`}
          </div>
        )}

        <div className="palette-label">Zoom</div>
        <div className="zoombar">
          <button title="Zoom out (Cmd/Ctrl -)" onClick={() => step(-1)} disabled={zoom <= ZOOMS[0]}>−</button>
          <button className="pct" title="Reset to 100% (Cmd/Ctrl 0)" onClick={() => setZoom(1)}>
            {Math.round(zoom * 100)}%
          </button>
          <button title="Zoom in (Cmd/Ctrl +)" onClick={() => step(1)} disabled={zoom >= ZOOMS[ZOOMS.length - 1]}>+</button>
        </div>

        <div className="palette-label">Edit</div>
        <button disabled={undoStack.length === 0} title="Undo the last canvas change"
          onClick={() => void undo()}>
          <Icon name="undo" size={16} /> Undo
        </button>
        <button disabled={!selectedId && !selectedEdge} title="Open the selection (or double-click it)"
          onClick={() => {
            if (selectedEdge) onOpenRelation(selectedEdge);
            else if (selectedId) onOpen(selectedId);
          }}>
          <Icon name="right" size={16} /> Details
        </button>
        <button disabled={!selectedId && !selectedEdge} title="Delete the selection"
          onClick={() => void deleteSelection()}>
          <Icon name="trash" size={16} /> Delete
        </button>

        {tool.kind !== 'select' && (
          <div className="palette-hint">
            {tool.kind === 'item'
              ? 'Click the canvas to place it.'
              : linkFrom ? 'Now click the target.' : 'Click the source.'}
          </div>
        )}
      </div>
    </div>
  );
}