import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { membersOf, type Item, type ArtifactDef, type Multiplicity, type Workspace } from '../src/core/types.ts';
import { Icon } from './icons.tsx';
import { Info } from './info.tsx';
import { routeAll, type Rect } from './route.ts';
import { EdgeMarkers, EDGE_STYLE } from './markers.tsx';
import { resolveFilter, type DiagramFilter } from './view.ts';
import { autoLayout } from '../src/core/autolayout.ts';
import { plainRefs } from '../src/core/refs.ts';

export interface NodeBox { x: number; y: number; w?: number; h?: number }

export type DiagramOp =
  | { op: 'node'; id: string; x?: number; y?: number; w?: number; h?: number }
  | { op: 'create'; artifact: string; x: number; y: number }
  | { op: 'link'; from: string; role: string; to: string }
  | { op: 'unlink'; from: string; role: string; to: string }
  | { op: 'multiplicity'; from: string; role: string; to: string; end: 'source' | 'target'; value: string }
  | { op: 'arrange'; artifact: string; nodes: Record<string, { x: number; y: number }> }
  | { op: 'delete'; id: string }
  | { op: 'restore'; removed: unknown; box?: NodeBox };

/** Edits resolve to whatever the server sent back, so a caller can keep the
 *  inverse of what it just did. */
export type DiagramEdit = (op: DiagramOp) => Promise<{ id?: string; removed?: unknown; box?: NodeBox } | void>;

/** Filtering writes nothing to a file, so the undo that puts files back cannot
 *  see it. The canvas hands those steps up to the app, which keeps one stack
 *  for everything: Undo then takes back whatever was done last, whether it
 *  reached a file or only the view. */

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
  /** `others` is the rest of the selection, carried along by the same amount. */
  | {
    kind: 'move'; id: string; grab: { x: number; y: number }; from: NodeBox; at: NodeBox;
    others: { id: string; from: NodeBox }[];
  }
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

/** Every item as a checklist, ticked if it is in the view. Ticking puts it in,
 *  unticking takes it out — the list is the view, so the picker is too. Drawn
 *  by the page rather than a native multi-select, which is a scrolling box,
 *  not a dropdown. */
function ViewPicker({ plural, every, shown, onItem }: {
  plural: string;
  every: Item[];
  shown: Set<string>;
  onItem: (id: string, on: boolean) => void;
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


  /** Which of them the menu is showing. A list of everything is a list to
   *  read; a list of what you typed is a list to tick. Cleared when the menu
   *  shuts, so it never opens already hiding things. */
  const [find, setFind] = useState('');
  const needle = find.trim().toLowerCase();
  const matching = needle
    ? every.filter((i) => `${i.id} ${i.tag} ${i.title}`.toLowerCase().includes(needle))
    : every;

  return (
    <div className="viewpicker" ref={ref}>
      <button className={open ? 'on' : ''} onClick={() => { setFind(''); toggle(); }}>
        <Icon name="columns" size={16} /> {plural}
        <span className="count">{shown.size}/{every.length}</span>
      </button>
      {open && at && (
        <div className="viewpicker-menu"
          style={{ right: at.right, top: at.top, bottom: at.bottom, maxHeight: at.maxHeight }}>
          <label className="viewpicker-find">
            <Icon name="search" size={14} />
            <input autoFocus value={find} placeholder={`Search ${plural.toLowerCase()}…`}
              onChange={(e) => setFind(e.target.value)} />
          </label>
          <div className="viewpicker-list">
            {matching.map((i) => (
              <label key={i.id} className="viewpicker-row">
                <input type="checkbox" checked={shown.has(i.id)}
                  onChange={(e) => onItem(i.id, e.target.checked)} />
                <span className="num">{i.id}</span>
                <span className="name">{i.title}</span>
              </label>
            ))}
            {/* Ticking is still one at a time: what is in the view is a
                choice per item, and a search that turned into a bulk switch
                would hand somebody a view they had not looked at. */}
            {matching.length === 0 && <div className="viewpicker-none">Nothing matches.</div>}
          </div>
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
  workspace, type, items: all, selected: picked, onSelect, onOpen, onOpenRelation, filter, setFilter, edit,
  remember, undo, canUndo,
}: {
  workspace: Workspace;
  type: ArtifactDef;
  items: Item[];
  /** Every box selected, in the order they were picked. */
  selected: string[];
  onSelect: (ids: string[]) => void;
  /** Hand a view-only step to the app's stack, so Undo keeps one order. */
  remember: (label: string, filter: DiagramFilter) => void;
  undo: () => void;
  canUndo: boolean;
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
  const stored = useMemo(() => workspace.layouts[type.key] ?? {}, [workspace.layouts, type.key]);

  /** Every item of the artifact and every relation among them, ignoring the
   *  search box: a view is a subset of the model, not of a search, so editing
   *  one while searching must not quietly drop whatever the search hides. */
  const every = useMemo(() => workspace.items.filter((i) => i.artifact === type.key), [workspace.items, type.key]);

  /** The items in the view. However it was arrived at — scoping, removing,
   *  ticking one at a time — this is what is on screen and what saving writes.
   *  Lines follow: one is drawn whenever both its ends are here. */
  const shown = useMemo(() => resolveFilter(filter, every), [filter, every]);
  const items = useMemo(() => all.filter((i) => shown.has(i.id)), [all, shown]);

  const placed = useMemo(() => placeAll(items, stored), [items, stored]);
  const filtered = shown.size < every.length;

  /** Replace the list, remembering the old one for Undo. The name stays: an
   *  edit to a view is an edit to that view, not a step out of it. */
  const narrow = (label: string, ids: Iterable<string>) => {
    remember(label, filter);
    setFilter({ ...filter, items: [...ids] });
  };

  const [tool, setTool] = useState<Tool>({ kind: 'select' });
  const [linkFrom, setLinkFrom] = useState<string | null>(null);

  /** Picking a tool puts down whatever was held: a selection belongs to Select,
   *  and a box left highlighted while a relation is drawn reads as a second
   *  source. */
  const pick = (next: Tool) => {
    setTool(next);
    setLinkFrom(null);
    if (next.kind !== 'select') { onSelect([]); setSelectedEdge(null); }
  };
  // Holding space pans without giving up the current tool, the way every
  // drawing tool does it.
  const [spaceHeld, setSpaceHeld] = useState(false);
  const panRef = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const [panning, setPanning] = useState(false);
  const [selectedEdge, setSelectedEdge] = useState<{ from: string; role: string; to: string } | null>(null);


  const gestureRef = useRef<Gesture | null>(null);
  /** A drag ends in a click, which would otherwise read as picking the box
   *  that was dragged — and put down the rest of the selection with it. */
  const draggedRef = useRef(false);
  /** Where the boxes under the hand are while it is moving, by id. */
  const [live, setLive] = useState<{ at: Record<string, NodeBox>; kind: Gesture['kind'] } | null>(null);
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
    live?.at[id] ?? settled[id] ?? placed[id], [live, settled, placed]);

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
    // A modifier means the click is about the selection, not about moving:
    // starting a gesture here would take the selection over first.
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    if (!surfaceRef.current) return;
    capture(e.currentTarget, e.pointerId);
    const from = boxOf(item.id);
    const p = pointIn(e);
    // Dragging one of several carries the others with it; dragging a box that
    // is not in the selection picks that one and moves it alone.
    const along = picked.includes(item.id) ? picked.filter((id) => id !== item.id) : [];
    if (!picked.includes(item.id)) onSelect([item.id]);
    gestureRef.current = {
      kind: 'move', id: item.id, from, at: from,
      grab: { x: p.x - from.x, y: p.y - from.y },
      others: along.map((id) => ({ id, from: boxOf(id) })),
    };
    setLive({ at: { [item.id]: from }, kind: 'move' });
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
    setLive({ at: { [item.id]: from }, kind: 'resize' });
    onSelect([item.id]);
  };

  const onPointerMove = useCallback((e: React.PointerEvent) => {
    const g = gestureRef.current;
    if (!g || !surfaceRef.current) return;
    const p = pointIn(e);
    // Boxes step from one grid line to the next as they are dragged, so they
    // line up by eye while moving rather than jumping into place on release.
    if (g.kind === 'move') {
      const raw = { x: p.x - g.grab.x, y: p.y - g.grab.y };
      if (Math.abs(raw.x - g.from.x) > 2 || Math.abs(raw.y - g.from.y) > 2) draggedRef.current = true;
      g.at = { ...g.from, x: snap(raw.x), y: snap(raw.y) };
      const dx = g.at.x - g.from.x;
      const dy = g.at.y - g.from.y;
      const at: Record<string, NodeBox> = { [g.id]: g.at };
      for (const other of g.others) at[other.id] = { ...other.from, x: snap(other.from.x + dx), y: snap(other.from.y + dy) };
      setLive({ at, kind: 'move' });
      return;
    }
    {
      const { from, dx, dy } = g;
      const right = from.x + from.w!;
      const bottom = from.y + from.h!;
      let { x, y } = from;
      let w = from.w!;
      let h = from.h!;
      if (dx === 1) w = Math.max(MIN_W, snap(p.x) - from.x);
      if (dx === -1) { x = Math.min(right - MIN_W, snap(p.x)); w = right - x; }
      if (dy === 1) h = Math.max(MIN_H, snap(p.y) - from.y);
      if (dy === -1) { y = Math.min(bottom - MIN_H, snap(p.y)); h = bottom - y; }
      g.at = { x, y, w, h };
    }
    setLive({ at: { [g.id]: g.at }, kind: g.kind });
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

    // A selection moves as one: one write, and one step for Undo.
    if (g.kind === 'move' && g.others.length > 0) {
      const dx = at.x - g.from.x;
      const dy = at.y - g.from.y;
      const nodes: Record<string, { x: number; y: number }> = { [g.id]: { x: at.x, y: at.y } };
      const before: Record<string, { x: number; y: number }> = { [g.id]: { x: g.from.x, y: g.from.y } };
      for (const other of g.others) {
        nodes[other.id] = { x: snap(other.from.x + dx), y: snap(other.from.y + dy) };
        before[other.id] = { x: other.from.x, y: other.from.y };
      }
      setSettled((prev) => {
        const next = { ...prev };
        for (const [id, p] of Object.entries(nodes)) next[id] = { ...boxOf(id), ...p };
        return next;
      });
      void edit({ op: 'arrange', artifact: type.key, nodes });
      return;
    }

    setSettled((prev) => ({ ...prev, [g.id]: at }));
    void edit({ op: 'node', id: g.id, ...at });
  }, [edit, remember, boxOf, type.key]);

  /** With a tool picked, clicking a node is drawing rather than selecting. */
  const onNodeClick = (item: Item, adding: boolean) => {
    if (draggedRef.current) { draggedRef.current = false; return; }
    if (tool.kind === 'link') {
      if (!linkFrom) { setLinkFrom(item.id); return; }
      if (linkFrom !== item.id) {
        void edit({ op: 'link', from: linkFrom, role: tool.role, to: item.id });
      }
      setLinkFrom(null);
      setTool({ kind: 'select' });
      return;
    }
    setSelectedEdge(null);
    // Cmd on a Mac, Ctrl elsewhere, and Shift on both: the usual ways to take
    // one more, or to put one back.
    if (adding) onSelect(picked.includes(item.id) ? picked.filter((id) => id !== item.id) : [...picked, item.id]);
    else onSelect([item.id]);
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
    onSelect([]);
  };

  const place = async (x: number, y: number) => {
    const result = await edit({ op: 'create', artifact: type.key, x, y });
    if (!result || !result.id) return;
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
      await edit({ op: 'unlink', from, role, to });
      return;
    }
    if (picked.length === 0) return;
    const undos: DiagramOp[] = [];
    for (const id of picked) {
      const box = boxOf(id);
      const result = await edit({ op: 'delete', id });
      if (result && result.removed) undos.push({ op: 'restore', removed: result.removed, box: result.box ?? box });
    }
    onSelect([]);
    // One step back for one delete, however many boxes it took away.
  }, [selectedEdge, picked, edit, remember, boxOf, onSelect]);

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
        const key = `${item.id}:${link.role}:${link.to}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ key, role: link.role, from: item.id, to: link.to, multiplicity: link.multiplicity });
      }
    }
    return out;
  }, [items]);

  /** Auto layout: arrange what is on the canvas — the view you are in, not the
   *  whole model — and keep its top-left corner where it was, so the diagram
   *  settles in place rather than jumping. Positions are shared by every view,
   *  so boxes moved here move everywhere. One write, and one step for Undo. */
  const arrange = () => {
    if (items.length === 0) return;

    const boxes = items.map((i) => { const r = rectOf(i.id); return { id: i.id, w: r.w, h: r.h }; });
    const lines = edges.map((e) => ({
      from: e.from, to: e.to, notation: workspace.schema.relations[e.role]?.notation ?? 'association',
    }));
    const before: Record<string, { x: number; y: number }> = {};
    let x0 = Infinity;
    let y0 = Infinity;
    for (const i of items) {
      const b = boxOf(i.id);
      before[i.id] = { x: b.x, y: b.y };
      x0 = Math.min(x0, b.x);
      y0 = Math.min(y0, b.y);
    }
    const placed = autoLayout(boxes, lines, { x: snap(x0), y: snap(y0) });
    const nodes: Record<string, { x: number; y: number }> = {};
    for (const [id, p] of Object.entries(placed)) nodes[id] = { x: snap(p.x), y: snap(p.y) };
    if (Object.entries(nodes).every(([id, p]) => before[id].x === p.x && before[id].y === p.y)) return;

    // Shown at once rather than after the write comes back, so nothing flickers.
    setSettled((prev) => {
      const next = { ...prev };
      for (const [id, p] of Object.entries(nodes)) next[id] = { ...boxOf(id), ...p };
      return next;
    });
    void edit({ op: 'arrange', artifact: type.key, nodes });
  };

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
    () => Object.values(workspace.schema.relations).filter((r) => r.on === type.key),
    [workspace.schema.relations, type.key],
  );

  // Every line is routed with the others in view, so they can keep out of
  // each other's way. Worked out on each render: a drag moves boxes, and the
  // lines follow them as they go.
  const routeRects = new Map<string, Rect>();
  for (const e of edges) { routeRects.set(e.from, rectOf(e.from)); routeRects.set(e.to, rectOf(e.to)); }
  const routes = routeAll(edges, routeRects);

  /** The attribute that colours the boxes, if the artifact has one, and whether
   *  the colour is on. On unless switched off; remembered per artifact on
   *  this browser, since it is how somebody likes to look at the diagram
   *  rather than anything about the model. */
  const tint = Object.entries(type.attributes).find(([, def]) => def.tint && def.type === 'enum' && !def.many);
  const tintKey = `pma.tint.${type.key}`;
  const [tinted, setTinted] = useState(() => {
    try { return localStorage.getItem(tintKey) !== 'off'; } catch { return true; }
  });
  const switchTint = () => {
    const next = !tinted;
    setTinted(next);
    try { localStorage.setItem(tintKey, next ? 'on' : 'off'); } catch { /* not essential */ }
  };
  const tintOf = (item: Item) => {
    if (!tint || !tinted) return '';
    const value = item.attributes[tint[0]];
    return typeof value === 'string' && tint[1].values?.includes(value) ? ` tint tint-${value}` : '';
  };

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
              const r = routes.get(edge.key)!;
              const def = workspace.schema.relations[edge.role];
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
                      onSelect([]);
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
                  <EndLabel at={r.from} dir={r.fromDir} text={edge.multiplicity?.source} />
                  <EndLabel at={r.to} dir={r.toDir} text={edge.multiplicity?.target} />
                </g>
              );
            })}
            </g>
          </svg>

          {items.map((item) => {
            const b = boxOf(item.id);
            const selected = picked.includes(item.id);
            return (
              <div
                key={item.id}
                ref={(el) => { if (el) nodeRefs.current.set(item.id, el); else nodeRefs.current.delete(item.id); }}
                className={`node${tintOf(item)}${selected ? ' selected' : ''}${live?.at[item.id] ? ' moving' : ''}${b.h ? ' sized' : ''}${linkFrom === item.id ? ' source' : ''}`}
                style={{ left: b.x - frame.x, top: b.y - frame.y, width: b.w ?? NODE_W, height: b.h }}
                onPointerDown={(e) => beginMove(e, item)}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerUp}
                onClick={(e) => { e.stopPropagation(); onNodeClick(item, e.metaKey || e.ctrlKey || e.shiftKey); }}
                onDoubleClick={(e) => { e.stopPropagation(); if (tool.kind === 'select') onOpen(item.id); }}
              >
                <div className="node-name">
                  {item.title}
                  <span className="node-ref">{item.id}</span>
                </div>
                {/* A UML class's middle compartment: its attributes, if any. */}
                {Object.entries(type.attributes)
                  .filter(([, def]) => def.type === 'members')
                  .map(([name]) => membersOf(item.attributes[name]))
                  .filter((list) => list.length > 0)
                  .map((list, n) => (
                    <div className="node-attrs" key={n}>
                      {list.map((m) => (
                        <div key={m.name}>{m.name}{m.type && <span className="node-attr-type"> : {m.type}</span>}</div>
                      ))}
                    </div>
                  ))}
                {item.description && <div className="node-body">{plainRefs(item.description, workspace.items)}</div>}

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
        <button className={tool.kind === 'select' ? 'on' : ''}
          onClick={() => pick({ kind: 'select' })}>
          <Icon name="select" size={16} /> Select
        </button>
        <button className={tool.kind === 'pan' ? 'on' : ''}
          onClick={() => pick({ kind: 'pan' })}>
          <Icon name="hand" size={16} /> Pan
        </button>
        {/* What it adds is already said by the icon, by the heading over it
            and by the page you are on. What was not said is that pressing it
            adds one, which is the thing somebody arriving at the palette is
            looking for. */}
        <button className={tool.kind === 'item' ? 'on' : ''}
          title={`Add a ${type.name.toLowerCase()}: press, then press the canvas`}
          onClick={() => pick({ kind: 'item' })}>
          <Icon name={type.icon} size={16} /> Add
        </button>
        <button disabled={items.length < 2} onClick={arrange}>
          <Icon name="arrange" size={16} /> Auto layout
          <Info text="Tidies the current view into rows, with parents above their parts and kinds." />
        </button>

        {tools.length > 0 && <div className="palette-label">Relations</div>}
        {tools.map((relation) => (
          <button key={relation.key}
            className={tool.kind === 'link' && tool.role === relation.key ? 'on' : ''}
            onClick={() => pick({ kind: 'link', role: relation.key })}>
            <Icon name={`notation-${relation.notation}`} size={18} /> {relation.name}
            {relation.description && <Info text={relation.description} />}
          </button>
        ))}

        <div className="palette-label">Filter</div>
        <button disabled={picked.length === 0}
          onClick={() => {
            if (picked.length === 0) return;
            const near = new Set(picked);
            const chosen = new Set(picked);
            for (const item of every) {
              for (const link of item.links) {
                if (workspace.schema.relations[link.role]?.on !== type.key) continue;
                if (chosen.has(item.id)) near.add(link.to);
                if (chosen.has(link.to)) near.add(item.id);
              }
            }
            narrow('scope', near);
          }}>
          <Icon name="scope" size={16} /> Scope
          <Info text={`Keeps the selected ${type.plural.toLowerCase()} and the ones directly related to them, in either direction. Everything else is taken out of the view.`} />
        </button>
        <button disabled={picked.length === 0}
          onClick={() => {
            if (picked.length === 0) return;
            const gone = new Set(picked);
            narrow('remove', [...shown].filter((i) => !gone.has(i)));
            onSelect([]);
          }}>
          <Icon name="hide" size={16} /> Remove
        </button>
        <ViewPicker plural={type.plural} every={every} shown={shown}
          onItem={(id, on) => narrow(on ? 'add' : 'remove',
            on ? [...shown, id] : [...shown].filter((i) => i !== id))} />
        <button disabled={!filtered}
          onClick={() => {
            remember('clear filter', filter);
            setFilter({ ...filter, items: null });
          }}>
          <Icon name="close" size={16} /> Clear filter
        </button>
        {filtered && (
          <div className="palette-note">Showing {shown.size} of {every.length}</div>
        )}

        {tint && (
          <>
            <div className="palette-label">Colour</div>
            <button className={tinted ? 'on' : ''} aria-pressed={tinted} onClick={switchTint}>
              <Icon name="palette" size={16} /> By {tint[0]}
              <Info text={`Tints each box by its ${tint[0]}. Boxes with none stay plain. Switch it off for a plain diagram.`} />
            </button>
            {tinted && (
              <div className="tint-key">
                {(tint[1].values ?? []).map((v) => (
                  <span key={v} className={`tint tint-${v}`}><i />{v.charAt(0).toUpperCase() + v.slice(1)}</span>
                ))}
              </div>
            )}
          </>
        )}

        <div className="palette-label">Zoom</div>
        <div className="zoombar">
          <button onClick={() => step(-1)} disabled={zoom <= ZOOMS[0]}>−</button>
          <button className="pct" onClick={() => setZoom(1)}>
            {Math.round(zoom * 100)}%
          </button>
          <button onClick={() => step(1)} disabled={zoom >= ZOOMS[ZOOMS.length - 1]}>+</button>
        </div>

        <div className="palette-label">Edit</div>
        <button disabled={!canUndo}
          onClick={() => void undo()}>
          <Icon name="undo" size={16} /> Undo
        </button>
        <button disabled={picked.length === 0 && !selectedEdge}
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