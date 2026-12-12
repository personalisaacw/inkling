// Test-only instrumentation, active only when the URL carries ?swipe-test=1. Read once at load: production pays one
// constant boolean check per render of the counted pages.
export const SWIPE_TEST: boolean = typeof location !== 'undefined' && /[?&]swipe-test=1(&|$)/.test(location.search);

/** Counts a page render in window.__renders[name]. */
export function countRender(name: string): void {
  if (!SWIPE_TEST) return;
  const w = window as unknown as { __renders?: Record<string, number> };
  const r = (w.__renders ??= {});
  r[name] = (r[name] ?? 0) + 1;
}

/** Lets e2e tests read the background queue's `paused` flag (window.__queue). */
export function exposeQueue(q: { readonly paused: boolean }): void {
  if (SWIPE_TEST) (window as unknown as { __queue?: unknown }).__queue = q;
}
