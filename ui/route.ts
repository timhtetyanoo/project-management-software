export interface Rect { x: number; y: number; w: number; h: number }

const centre = (r: Rect) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

/** A rectilinear route between two boxes: leave one at the middle of the facing
 *  edge, turn once at the midpoint of the gap, arrive at the middle of the
 *  other's facing edge.
 *
 *  Whichever axis the boxes are further apart on decides which edges are used,
 *  so a line never sets off in the wrong direction and doubles back. */
export interface Route {
  d: string;
  from: { x: number; y: number };
  to: { x: number; y: number };
  /** Where a stereotype label sits — on the middle segment, clear of both boxes. */
  mid: { x: number; y: number };
  /** Which way the line leaves each box, as a unit vector. Multiplicities sit
   *  just outside the box along it, the way UML places them. */
  fromDir: { x: number; y: number };
  toDir: { x: number; y: number };
}

export function route(a: Rect, b: Rect): Route {
  const ac = centre(a);
  const bc = centre(b);
  const dx = bc.x - ac.x;
  const dy = bc.y - ac.y;

  if (Math.abs(dx) >= Math.abs(dy)) {
    const x1 = dx >= 0 ? a.x + a.w : a.x;
    const x2 = dx >= 0 ? b.x : b.x + b.w;
    const mid = Math.round((x1 + x2) / 2);
    return {
      d: `M ${x1} ${ac.y} H ${mid} V ${bc.y} H ${x2}`,
      from: { x: x1, y: ac.y },
      to: { x: x2, y: bc.y },
      mid: { x: mid, y: Math.round((ac.y + bc.y) / 2) },
      fromDir: { x: dx >= 0 ? 1 : -1, y: 0 },
      toDir: { x: dx >= 0 ? -1 : 1, y: 0 },
    };
  }

  const y1 = dy >= 0 ? a.y + a.h : a.y;
  const y2 = dy >= 0 ? b.y : b.y + b.h;
  const mid = Math.round((y1 + y2) / 2);
  return {
    d: `M ${ac.x} ${y1} V ${mid} H ${bc.x} V ${y2}`,
    from: { x: ac.x, y: y1 },
    to: { x: bc.x, y: y2 },
    mid: { x: Math.round((ac.x + bc.x) / 2), y: mid },
    fromDir: { x: 0, y: dy >= 0 ? 1 : -1 },
    toDir: { x: 0, y: dy >= 0 ? -1 : 1 },
  };
}
