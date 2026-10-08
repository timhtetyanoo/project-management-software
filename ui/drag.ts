import { useCallback, useEffect, useRef } from 'react';

/** Dragging something with a pointer, done the one way.
 *
 *  The move and the release are heard on the window, not on the thing being
 *  dragged. Bound to the thing, they only arrive while the pointer is over it:
 *  pointer capture is supposed to cover that and can be lost without saying
 *  so, and then a release made anywhere else is never heard, the gesture never
 *  ends, and the thing follows the pointer about — moving onto it to catch it
 *  only moves it again.
 *
 *  Two more rules, both learned the same way. A move with no button held is a
 *  release that went astray — over another window, or to a gesture the system
 *  took for itself — and ends it where it had got to. And nothing counts as a
 *  drag until the pointer has travelled a couple of pixels, so a press that
 *  wobbles is still a press. */
export interface Drag<T> {
  /** Begin, with whatever the gesture needs to remember. */
  start: (e: React.PointerEvent, held: T) => void;
  /** What is being dragged now, or null. Read in a handler, not in a render:
   *  what the screen shows comes from the caller's own state. */
  current: () => T | null;
}

export function useDrag<T>({ move, end }: {
  /** Called for each move once the gesture is a drag. */
  move: (e: PointerEvent, held: T) => void;
  /** Called once, however the gesture ends. `moved` is false for a press that
   *  never travelled. */
  end: (held: T, moved: boolean) => void;
}): Drag<T> {
  const held = useRef<{ what: T; from: { x: number; y: number }; moved: boolean } | null>(null);
  const bound = useRef<{ move: (e: PointerEvent) => void; up: (e: PointerEvent) => void } | null>(null);
  /** The latest handlers, so a gesture in flight never calls a stale one and
   *  the listeners never have to be rebound. */
  const on = useRef({ move, end });
  on.current = { move, end };

  const listen = useCallback((to: typeof bound.current) => {
    const was = bound.current;
    if (was) {
      window.removeEventListener('pointermove', was.move);
      window.removeEventListener('pointerup', was.up);
      window.removeEventListener('pointercancel', was.up);
    }
    bound.current = to;
    if (to) {
      window.addEventListener('pointermove', to.move);
      window.addEventListener('pointerup', to.up);
      window.addEventListener('pointercancel', to.up);
    }
  }, []);

  const finish = useCallback(() => {
    const g = held.current;
    if (!g) return;
    held.current = null;
    listen(null);
    on.current.end(g.what, g.moved);
  }, [listen]);

  const start = useCallback((e: React.PointerEvent, what: T) => {
    e.preventDefault();
    // Whatever was going on before this is over, heard or not.
    if (held.current) finish();
    held.current = { what, from: { x: e.clientX, y: e.clientY }, moved: false };
    listen({
      move: (ev: PointerEvent) => {
        const g = held.current;
        if (!g) return;
        if (ev.buttons === 0) { finish(); return; }
        if (Math.abs(ev.clientX - g.from.x) > 2 || Math.abs(ev.clientY - g.from.y) > 2) g.moved = true;
        if (g.moved) on.current.move(ev, g.what);
      },
      up: () => finish(),
    });
  }, [finish, listen]);

  // Nothing of a gesture outlives the view it was made in.
  useEffect(() => () => listen(null), [listen]);

  return { start, current: () => held.current?.what ?? null };
}
