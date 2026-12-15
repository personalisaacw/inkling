// GENERATED from eight recorded full perf runs (load averages 2.0 to 4.6 at their start; a ninth at load 8.7 was left out as a loaded outlier). See research/perf branch: docs/perf/swipe-results.md, "Ceilings"; do not hand-edit.
// Times: base = the SECOND-HIGHEST of the eight per-run medians (median of 5 attempts), so that one loaded run cannot set a ceiling; milliseconds = max(base x 1.15, base + 2 ms x rate/4); layer memory = base x 1.3.
// Counts: base = the MAX over the eight runs (max over attempts in each), so a value already seen in calibration cannot fail; Layout / Paint events = max + 2;
// recalculated elements = max + 20 % rounded up (at least +2); React commits = max + 2, except 0 where every run had none (a to e, h: the target is met); f and g never 0.
export interface Ceiling { first: number; last: number; pre: number; preEls: number; layouts: number; paints: number; els: number; react: number; job?: number; mem?: number }
export const CEILINGS: Record<string, Ceiling> = {
  'a-4x': { first: 9.2, last: 5.1, pre: 7.8, preEls: 4, layouts: 5, paints: 13, els: 6, react: 0, mem: 118 },
  'a-6x': { first: 15.2, last: 7.9, pre: 12.5, preEls: 4, layouts: 5, paints: 13, els: 5, react: 0 },
  'b-4x': { first: 12.6, last: 6.0, pre: 8.6, preEls: 2, layouts: 2, paints: 4, els: 4, react: 0, mem: 163 },
  'b-6x': { first: 24.7, last: 8.0, pre: 17.1, preEls: 2, layouts: 2, paints: 4, els: 4, react: 0 },
  'c-4x': { first: 8.3, last: 3.5, pre: 8.4, preEls: 4, layouts: 4, paints: 12, els: 5, react: 0, mem: 112 },
  'c-6x': { first: 14.1, last: 5.9, pre: 14.5, preEls: 4, layouts: 4, paints: 12, els: 5, react: 0 },
  'd-4x': { first: 7.2, last: 5.6, pre: 12.4, preEls: 9, layouts: 5, paints: 13, els: 10, react: 0, mem: 243 },
  'd-6x': { first: 11.9, last: 9.3, pre: 22.3, preEls: 9, layouts: 5, paints: 13, els: 10, react: 0 },
  'e-4x': { first: 6.9, last: 3.9, pre: 12.3, preEls: 8, layouts: 5, paints: 13, els: 10, react: 0, mem: 243 },
  'e-6x': { first: 10.3, last: 6.2, pre: 20.5, preEls: 8, layouts: 5, paints: 13, els: 10, react: 0 },
  'f-4x': { first: 13.0, last: 3.9, pre: 16.8, preEls: 17, layouts: 24, paints: 48, els: 846, react: 3, job: 21.5, mem: 118 },
  'f-6x': { first: 22.1, last: 5.7, pre: 21.1, preEls: 369, layouts: 18, paints: 36, els: 845, react: 4, job: 35.4 },
  'g-4x': { first: 12.3, last: 3.6, pre: 16.4, preEls: 18, layouts: 20, paints: 41, els: 846, react: 3, job: 23.7, mem: 115 },
  'g-6x': { first: 19.5, last: 5.6, pre: 23.9, preEls: 15, layouts: 11, paints: 26, els: 846, react: 2, job: 35.9 },
  'h-4x': { first: 13.6, last: 6.0, pre: 8.9, preEls: 22, layouts: 5, paints: 17, els: 22, react: 0, mem: 243 },
  'h-6x': { first: 17.8, last: 8.0, pre: 14.0, preEls: 22, layouts: 5, paints: 17, els: 22, react: 0 },
};
export const SCROLL_CEILINGS: Record<string, { worstMs: number; layouts: number; paints: number; els: number }> = {
  'scroll-post': { worstMs: 9.3, layouts: 4, paints: 9, els: 22 },
  'scroll-tabs': { worstMs: 9.1, layouts: 0, paints: 0, els: 2 }, // the control (nothing prepared): no Layout, no Paint in any run, kept at 0
};
