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
   * Springs the track to `index` (zeta 1, response 0.30 s), then settles the roles and navigates to the tab.
   * `v0` is the track's starting velocity in px/s (the same unit as springStep). Retargets a slide in flight.
   */
  slideTo(index: number, v0?: number): void;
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
