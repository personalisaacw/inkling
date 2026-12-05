import { useEffect, useRef, useSyncExternalStore, type RefObject } from 'react';
import { useSurface } from './surface';
import { distToRect, edgeStrength, isSettled, lerp, stepStrength } from './spotlight';

type TileState = { x: number; y: number; edge: number; fill: number };

function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (cb) => {
      if (typeof matchMedia === 'undefined') return () => {};
      const mq = matchMedia(query);
      mq.addEventListener('change', cb);
      return () => mq.removeEventListener('change', cb);
    },
    () => typeof matchMedia !== 'undefined' && matchMedia(query).matches,
    () => false,
  );
}

/** Starts the proximity light on one grid; returns a stop function that clears every var it wrote. */
function start(root: HTMLElement): () => void {
  const states = new WeakMap<Element, TileState>();
  const written = new Set<HTMLElement>();
  let px = 0;
  let py = 0;
  let inside = false;
  let raf = 0;

  const frame = () => {
    raf = 0;
    let settled = true;
    for (const tile of root.querySelectorAll<HTMLElement>('.tile')) {
      const r = tile.getBoundingClientRect();
      const d = inside ? distToRect(px, py, r) : Infinity;
      const targetEdge = edgeStrength(d);
      const targetFill = d === 0 ? 1 : 0;
      const tx = px - r.left;
      const ty = py - r.top;
      let s = states.get(tile);
      if (!s) {
        s = { x: tx, y: ty, edge: 0, fill: 0 };
        states.set(tile, s);
      }
      // A dark tile's light snaps to the cursor so it never sweeps in from a stale spot.
      if (s.edge < 0.01) {
        s.x = tx;
        s.y = ty;
      } else {
        s.x = lerp(s.x, tx, 0.2);
        s.y = lerp(s.y, ty, 0.2);
      }
      s.edge = stepStrength(s.edge, targetEdge);
      s.fill = stepStrength(s.fill, targetFill);
      if (isSettled(s.edge, targetEdge)) s.edge = targetEdge;
      if (isSettled(s.fill, targetFill)) s.fill = targetFill;
      if (s.edge !== targetEdge || s.fill !== targetFill) settled = false;
      else if (targetEdge > 0 && !(isSettled(s.x, tx, 0.5) && isSettled(s.y, ty, 0.5))) settled = false;
      tile.style.setProperty('--lx', `${s.x.toFixed(1)}px`);
      tile.style.setProperty('--ly', `${s.y.toFixed(1)}px`);
      tile.style.setProperty('--edge', s.edge.toFixed(3));
      tile.style.setProperty('--fill', s.fill.toFixed(3));
      written.add(tile);
    }
    if (!settled) raf = requestAnimationFrame(frame);
  };
  const kick = () => {
    if (!raf) raf = requestAnimationFrame(frame);
  };
  const onMove = (e: PointerEvent) => {
    px = e.clientX;
    py = e.clientY;
    inside = true;
    kick();
  };
  const onLeave = () => {
    inside = false;
    kick();
  };
  root.addEventListener('pointermove', onMove);
  root.addEventListener('pointerleave', onLeave);
  return () => {
    root.removeEventListener('pointermove', onMove);
    root.removeEventListener('pointerleave', onLeave);
    if (raf) cancelAnimationFrame(raf);
    for (const t of written) {
      for (const v of ['--lx', '--ly', '--edge', '--fill']) t.style.removeProperty(v);
    }
  };
}

/**
 * One shared light per grid. Inert unless the surface is spotlight, the pointer is fine and motion is allowed;
 * touch and reduced motion get a static edge from CSS. Writes CSS vars directly, so React never re-renders.
 */
export function useSpotlight(ref: RefObject<HTMLElement | null>): void {
  const [surface] = useSurface();
  const fine = useMedia('(pointer: fine)');
  const reduced = useMedia('(prefers-reduced-motion: reduce)');
  const active = surface === 'spotlight' && fine && !reduced;
  const attached = useRef<{ el: HTMLElement; stop: () => void } | null>(null);

  // Runs after every commit: the grid root can mount later than the page (loading states),
  // so re-attach whenever the element or the active flag changes.
  useEffect(() => {
    const el = active ? ref.current : null;
    if (attached.current?.el === el) return;
    attached.current?.stop();
    attached.current = el ? { el, stop: start(el) } : null;
  });
  useEffect(
    () => () => {
      attached.current?.stop();
      attached.current = null;
    },
    [],
  );
}
