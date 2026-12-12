// The imperative handle the phone shell offers to gestures (Task 6, 7) and to the pill. One shell exists at a time,
// so the handle lives in a small store: `useSwipeHandle()` re-renders its caller when the shell mounts or unmounts.
import { useSyncExternalStore } from 'react';
import type { Mode } from './arbiter';

export interface SwipeEls {
  track: HTMLElement;
  pages: HTMLElement[];
  postLayer: HTMLElement | null;
  underlay: HTMLElement | null;
  dim: HTMLElement | null;
  shadow: HTMLElement | null;
}

export interface SwipeHandle {
  els: SwipeEls;
  mode(): Mode;
  /** The tab page whose scroll the window currently owns (in post mode, the Posts underlay: 1). */
  activeIndex(): number;
  /**
   * Springs the track to `index` (response 0.30 s, `zeta` default 1), then settles the roles and navigates to the tab
   * (unless the route is already there). `v0` is the track's starting velocity in px/s (the unit of springStep).
   * Retargets a slide in flight; after `grab()` it continues from where the finger left the track.
   */
  slideTo(index: number, v0?: number, zeta?: number): void;
  /**
   * A finger took hold of the track: starts the gesture's motion (or stops a running slide where it is) and returns
   * the track's current x. A later slideTo continues from that x.
   */
  grab(): number;
  /** The width of one page, px. */
  width(): number;
  /** Writes the track position directly (px, 0 = first tab at rest). For gestures; no React, no layout. */
  setTrackX(x: number): void;
  /** Makes `index` the page that owns the window scroll: sizes the clip, restores its scroll, parks the others. */
  settleSwap(index: number): void;
  /** Re-pins the neighbours at their remembered offsets against the current window scroll (a style write only). */
  syncNeighbours(): void;
  /** True while a slide is running. */
  sliding(): boolean;
}

let current: SwipeHandle | null = null;
const listeners = new Set<() => void>();

export function setSwipeHandle(h: SwipeHandle | null): void {
  if (current === h) return;
  current = h;
  for (const l of [...listeners]) l();
}

export function getSwipeHandle(): SwipeHandle | null {
  return current;
}

export function useSwipeHandle(): SwipeHandle | null {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => void listeners.delete(fn);
    },
    () => current,
    () => null,
  );
}
