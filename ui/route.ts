export interface Rect { x: number; y: number; w: number; h: number }

const centre = (r: Rect) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

/** A rectilinear route between two boxes: leave one at a side, turn in the
 *  space between, arrive at a side of the other.
 *
 *  Most lines leave by the facing sides and turn once in the gap between the
 *  boxes. Two boxes in the same row with something in between are joined
 *  round the outside instead — out of the bottom of each and along beneath
 *  the row — so the line never runs through the box in the way. */
export interface Route {
  d: string;
  from: { x: number; y: number };
  to: { x: number; y: number };
  /** Which way the line leaves each box, as a unit vector. Multiplicities sit
   *  just outside the box along it, the way UML places them. */
  fromDir: { x: number; y: number };
  toDir: { x: number; y: number };
  /** The corners the line passes through, end to end. */
  points?: { x: number; y: number }[];
}

/** Room between two line ends sharing a side: enough to tell them apart and
 *  to fit a multiplicity. */
const PORT_GAP = 26;
/** Room between two lines running side by side. */
const LANE_GAP = 12;
/** A lane keeps this far from the boxes either side of it, so a turn never
 *  sits on top of a marker. */
const LANE_MARGIN = 14;
/** How close to a box's corner a line may meet it. */
const EDGE_INSET = 10;

type Side = 'top' | 'bottom' | 'left' | 'right';
const upright = (s: Side) => s === 'left' || s === 'right';

interface Plan {
  key: string;
  a: Rect;
  b: Rect;
  fromSide: Side;
  toSide: Side;
  /** Where each end sits along its side, and where it would rather sit if the
   *  side were its own: straight across from the other end where it can be. */
  fromAt: number;
  toAt: number;
  fromWant: number;
  toWant: number;
}

/** Sideways where two boxes sit side by side, up or down where one is in a
 *  row above the other, and otherwise along whichever axis they are further
 *  apart on. */
function naturallyAcross(a: Rect, b: Rect): boolean {
  const besideEachOther = Math.min(a.y + a.h, b.y + b.h) > Math.max(a.y, b.y);
  const aboveEachOther = Math.min(a.x + a.w, b.x + b.w) > Math.max(a.x, b.x);
  if (besideEachOther !== aboveEachOther) return besideEachOther;
  const gapX = Math.max(a.x, b.x) - Math.min(a.x + a.w, b.x + b.w);
  const gapY = Math.max(a.y, b.y) - Math.min(a.y + a.h, b.y + b.h);
  // Rows: a clear gap above or below is room enough to turn in.
  if (gapY >= 2 * LANE_MARGIN) return false;
  if (gapX >= 2 * LANE_MARGIN) return true;
  return Math.abs(centre(b).x - centre(a).x) >= Math.abs(centre(b).y - centre(a).y);
}

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);
/** A side's extent along its own length, short of the corners. */
function extent(r: Rect, side: Side): [number, number] {
  return upright(side) ? [r.y + EDGE_INSET, r.y + r.h - EDGE_INSET] : [r.x + EDGE_INSET, r.x + r.w - EDGE_INSET];
}

/** A line between two boxes. With `round`, it leaves both by that same side
 *  and goes round the outside; otherwise by the sides that face each other. */
function plan(key: string, a: Rect, b: Rect, how: 'natural' | 'other' | Side = 'natural'): Plan {
  const ac = centre(a);
  const bc = centre(b);
  let fromSide: Side;
  let toSide: Side;
  if (how === 'natural' || how === 'other') {
    const across = naturallyAcross(a, b) === (how === 'natural');
    const dx = bc.x - ac.x;
    const dy = bc.y - ac.y;
    fromSide = across ? (dx >= 0 ? 'right' : 'left') : (dy >= 0 ? 'bottom' : 'top');
    toSide = across ? (dx >= 0 ? 'left' : 'right') : (dy >= 0 ? 'top' : 'bottom');
  } else {
    fromSide = how;
    toSide = how;
  }
  const along = (r: Rect) => (upright(fromSide) ? centre(r).y : centre(r).x);
  const [fa, fb] = extent(a, fromSide);
  const [ta, tb] = extent(b, toSide);
  // Where the two sides overlap, straight through the middle of the overlap;
  // elsewhere each end would face the other box as nearly as it can.
  const lo = Math.max(fa, ta);
  const hi = Math.min(fb, tb);
  const facing = fromSide !== toSide && hi >= lo;
  const fromWant = facing ? Math.round((lo + hi) / 2) : clamp(along(b), fa, fb);
  const toWant = facing ? Math.round((lo + hi) / 2) : clamp(along(a), ta, tb);
  return {
    key, a, b, fromSide, toSide, fromWant, toWant,
    // One line alone on a side meets it in the middle unless it can go straight.
    fromAt: facing ? fromWant : Math.round(along(a)),
    toAt: facing ? toWant : Math.round(along(b)),
  };
}

/** Every line meeting one side of one box gets its own point on it, as near
 *  to straight across from its other end as the others leave room for, and in
 *  the same order as where the lines are going, so they leave side by side
 *  without crossing on the way out. */
function spreadPorts(plans: Plan[], ends: Map<string, { from: string; to: string }>): void {
  const bySide = new Map<string, { plan: Plan; end: 'from' | 'to'; box: Rect; side: Side; want: number }[]>();
  for (const p of plans) {
    const { from, to } = ends.get(p.key)!;
    const add = (id: string, box: Rect, side: Side, end: 'from' | 'to', want: number) => {
      const k = `${id}|${side}`;
      (bySide.get(k) ?? bySide.set(k, []).get(k)!).push({ plan: p, end, box, side, want });
    };
    add(from, p.a, p.fromSide, 'from', p.fromWant);
    add(to, p.b, p.toSide, 'to', p.toWant);
  }
  for (const list of bySide.values()) {
    if (list.length < 2) continue;
    const [start, end] = extent(list[0].box, list[0].side);
    const gap = Math.min(PORT_GAP, (end - start) / (list.length - 1));
    list.sort((p, q) => p.want - q.want || p.plan.key.localeCompare(q.plan.key));
    // Each as near its wish as the ones before it allow, then pushed back from
    // the far end where they ran off it.
    const at = list.map((e) => e.want);
    for (let i = 0; i < at.length; i++) at[i] = Math.max(at[i], i === 0 ? start : at[i - 1] + gap);
    for (let i = at.length - 1; i >= 0; i--) at[i] = Math.min(at[i], i === at.length - 1 ? end : at[i + 1] - gap);
    list.forEach((e, i) => {
      const v = Math.round(at[i]);
      if (e.end === 'from') e.plan.fromAt = v; else e.plan.toAt = v;
    });
  }
}

/** The run a line turns in: which way it lies, where it would sit, which
 *  way it may move to make room, and how far it reaches. */
function run(p: Plan): { flat: boolean; base: number; step: (k: number) => number; span: number[] } | null {
  const { a, b } = p;
  const span = [Math.min(p.fromAt, p.toAt), Math.max(p.fromAt, p.toAt)];
  // Round the outside: the run lies beyond both boxes, and moves outward.
  if (p.fromSide === p.toSide) {
    const flat = !upright(p.fromSide);
    const out = p.fromSide === 'bottom' || p.fromSide === 'right' ? 1 : -1;
    const edge = p.fromSide === 'bottom' ? Math.max(a.y + a.h, b.y + b.h)
      : p.fromSide === 'top' ? Math.min(a.y, b.y)
      : p.fromSide === 'right' ? Math.max(a.x + a.w, b.x + b.w) : Math.min(a.x, b.x);
    return { flat, base: edge + out * 2 * LANE_MARGIN, step: (k) => out * k, span };
  }
  if (Math.abs(p.fromAt - p.toAt) < 1) return null; // straight: nothing to turn
  const flat = !upright(p.fromSide);
  const lo = flat ? (p.fromSide === 'bottom' ? a.y + a.h : b.y + b.h) : (p.fromSide === 'right' ? a.x + a.w : b.x + b.w);
  const hi = flat ? (p.fromSide === 'bottom' ? b.y : a.y) : (p.fromSide === 'right' ? b.x : a.x);
  const room = Math.max(0, Math.abs(hi - lo) / 2 - LANE_MARGIN);
  const most = Math.floor(room / LANE_GAP);
  // Out from the middle of the gap, either way, as far as it has room.
  return {
    flat, base: Math.round((lo + hi) / 2), span,
    step: (k) => {
      const lane = k === 0 ? 0 : (k % 2 === 1 ? 1 : -1) * Math.ceil(k / 2);
      return Math.abs(lane) > most ? NaN : lane;
    },
  };
}

/** Lines whose runs would lie along the same stretch get a lane each. */
function lanes(plans: Plan[]): Map<string, number> {
  const out = new Map<string, number>();
  const taken: { flat: boolean; at: number; span: number[] }[] = [];
  const overlaps = (a: number[], b: number[]) => a[0] < b[1] + LANE_GAP && b[0] < a[1] + LANE_GAP;
  const runs = plans.map((p) => ({ p, r: run(p) })).filter((x) => x.r !== null) as { p: Plan; r: NonNullable<ReturnType<typeof run>> }[];
  // Widest first, so the long runs take the middle and short ones go round them.
  runs.sort((x, y) => (y.r.span[1] - y.r.span[0]) - (x.r.span[1] - x.r.span[0]) || x.p.key.localeCompare(y.p.key));
  for (const { p, r } of runs) {
    let at = r.base;
    for (let k = 0; k < 40; k++) {
      const lane = r.step(k);
      if (Number.isNaN(lane)) { at = r.base; break; }
      at = r.base + lane * LANE_GAP;
      const clash = taken.some((o) => o.flat === r.flat && Math.abs(o.at - at) < LANE_GAP && overlaps(o.span, r.span));
      if (!clash) break;
    }
    taken.push({ flat: r.flat, at, span: r.span });
    out.set(p.key, at);
  }
  return out;
}

function sidePoint(r: Rect, side: Side, at: number) {
  if (side === 'left') return { x: r.x, y: at };
  if (side === 'right') return { x: r.x + r.w, y: at };
  if (side === 'top') return { x: at, y: r.y };
  return { x: at, y: r.y + r.h };
}
const DIR: Record<Side, { x: number; y: number }> = {
  left: { x: -1, y: 0 }, right: { x: 1, y: 0 }, top: { x: 0, y: -1 }, bottom: { x: 0, y: 1 },
};

function draw(p: Plan, turn: number | undefined): Route {
  const from = sidePoint(p.a, p.fromSide, p.fromAt);
  const to = sidePoint(p.b, p.toSide, p.toAt);
  const flat = !upright(p.fromSide); // leaves up or down, so its run lies flat
  let points: { x: number; y: number }[];
  if (p.fromSide !== p.toSide && (flat ? Math.abs(from.x - to.x) < 1 : Math.abs(from.y - to.y) < 1)) {
    points = [from, to];
  } else {
    const mid = turn ?? (p.fromSide === p.toSide ? run(p)!.base : Math.round(flat ? (from.y + to.y) / 2 : (from.x + to.x) / 2));
    points = flat
      ? [from, { x: from.x, y: mid }, { x: to.x, y: mid }, to]
      : [from, { x: mid, y: from.y }, { x: mid, y: to.y }, to];
  }
  const d = points.map((q, i) => `${i === 0 ? 'M' : 'L'} ${q.x} ${q.y}`).join(' ');
  return { d, points, from, to, fromDir: DIR[p.fromSide], toDir: DIR[p.toSide] };
}

/** How many boxes a route passes through. */
function through(r: Route, boxes: Rect[]): number {
  const points = r.points ?? [];
  let count = 0;
  for (const box of boxes) {
    for (let i = 1; i < points.length; i++) {
      const [p, q] = [points[i - 1], points[i]];
      if (Math.min(p.x, q.x) < box.x + box.w && Math.max(p.x, q.x) > box.x
        && Math.min(p.y, q.y) < box.y + box.h && Math.max(p.y, q.y) > box.y) { count++; break; }
    }
  }
  return count;
}

const length = (r: Route) => (r.points ?? []).reduce((sum, q, i, all) =>
  i === 0 ? 0 : sum + Math.abs(q.x - all[i - 1].x) + Math.abs(q.y - all[i - 1].y), 0);

/** One line on its own, through the facing sides. */
export function route(a: Rect, b: Rect): Route {
  return draw(plan('', a, b), undefined);
}

/** Every line of a diagram at once, so they can keep out of each other's way:
 *  each takes the way that runs through the fewest other boxes, lines sharing
 *  a box side meet it at different points, and lines that would run along
 *  the same stretch get a lane each. */
export function routeAll(
  edges: { key: string; from: string; to: string }[],
  rects: Map<string, Rect>,
): Map<string, Route> {
  const plans: Plan[] = [];
  const ends = new Map<string, { from: string; to: string }>();
  const out = new Map<string, Route>();
  for (const e of edges) {
    const a = rects.get(e.from);
    const b = rects.get(e.to);
    if (!a || !b) continue;
    if (e.from === e.to) { out.set(e.key, route(a, b)); continue; }
    const others = [...rects].filter(([id]) => id !== e.from && id !== e.to).map(([, r]) => r);
    // The natural way first; another only where it runs through fewer boxes,
    // and of those that tie, the shortest.
    const ways = (['natural', 'other', 'bottom', 'top', 'right', 'left'] as const).map((how, rank) => {
      const p = plan(e.key, a, b, how);
      const r = draw(p, undefined);
      return { p, hits: through(r, others), rank: rank === 0 ? 0 : 1, length: length(r) };
    });
    ways.sort((x, y) => x.hits - y.hits || x.rank - y.rank || x.length - y.length);
    plans.push(ways[0].p);
    ends.set(e.key, { from: e.from, to: e.to });
  }
  spreadPorts(plans, ends);
  const turns = lanes(plans);
  for (const p of plans) out.set(p.key, draw(p, turns.get(p.key)));
  return out;
}
