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

/** The calibration page (floor.ts): moves empty clips with the same gestures. Reachable only together with ?swipe-test=1. */
export const SWIPE_FLOOR: string | null = SWIPE_TEST ? (/[?&]swipe-floor=(1|post)(&|$)/.exec(location.search)?.[1] ?? null) : null;

/** A user-timing mark the perf spec reads from the trace (swipe:begin, swipe:rest, swipe:rendered). Free outside tests. */
export function testMark(name: string): void {
  if (SWIPE_TEST) performance.mark(name);
}

/** Test-only override of the settle engine: ?swipe-test=1&swipe-engine=waapi (or raf). Null in production. */
export const SWIPE_ENGINE_OVERRIDE: 'raf' | 'waapi' | null = SWIPE_TEST ? (/[?&]swipe-engine=(raf|waapi)(&|$)/.exec(location.search)?.[1] as 'raf' | 'waapi' | undefined) ?? null : null;

/** Counts an ECharts instance created on `el` in its data-chart-inits attribute: a chart built twice shows as 2, whatever the load. */
export function countChartInit(el: HTMLElement): void {
  if (SWIPE_TEST) el.dataset.chartInits = String(Number(el.dataset.chartInits ?? 0) + 1);
}
