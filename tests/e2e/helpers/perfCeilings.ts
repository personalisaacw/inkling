// GENERATED from the recorded medians of five full perf runs (three calibration runs at load averages 4.1, 2.2 and 2.0, and two more at 4.3 and 3.0; a sixth at load 8.7 was left out as a loaded outlier). See docs/perf/swipe-results.md, "Ceilings"; do not hand-edit.
// Method (one for every exception ceiling): milliseconds = max(median x 1.3, median + 2 ms x rate/4); Layout / Paint events = measured max + 2;
// recalculated elements = measured max + 20 % (at least +2); React commits = measured max (+2 only where the max is not 0); layer memory = median x 1.3.
export interface Ceiling { first: number; last: number; pre: number; preEls: number; layouts: number; paints: number; els: number; react: number; job?: number; mem?: number }
export const CEILINGS: Record<string, Ceiling> = {
  'a-4x': { first: 8.0, last: 3.5, pre: 7.6, preEls: 4, layouts: 5, paints: 13, els: 6, react: 0, mem: 118 },
  'a-6x': { first: 11.8, last: 5.7, pre: 10.9, preEls: 4, layouts: 5, paints: 13, els: 5, react: 0 },
  'b-4x': { first: 11.2, last: 3.9, pre: 8.1, preEls: 2, layouts: 2, paints: 4, els: 4, react: 0, mem: 163 },
  'b-6x': { first: 17.7, last: 5.6, pre: 10.6, preEls: 2, layouts: 2, paints: 4, els: 4, react: 0 },
  'c-4x': { first: 7.2, last: 2.9, pre: 8.0, preEls: 4, layouts: 4, paints: 12, els: 5, react: 0, mem: 112 },
  'c-6x': { first: 11.4, last: 4.5, pre: 14.8, preEls: 4, layouts: 4, paints: 12, els: 4, react: 0 },
  'd-4x': { first: 6.5, last: 4.1, pre: 11.3, preEls: 9, layouts: 5, paints: 13, els: 10, react: 0, mem: 243 },
  'd-6x': { first: 9.1, last: 6.9, pre: 18.2, preEls: 9, layouts: 5, paints: 13, els: 10, react: 0 },
  'e-4x': { first: 4.8, last: 3.4, pre: 11.3, preEls: 8, layouts: 5, paints: 13, els: 10, react: 0, mem: 243 },
  'e-6x': { first: 9.9, last: 4.7, pre: 20.8, preEls: 8, layouts: 5, paints: 13, els: 10, react: 0 },
  'f-4x': { first: 8.6, last: 3.6, pre: 10.1, preEls: 14, layouts: 24, paints: 48, els: 845, react: 3, job: 18.5, mem: 118 },
  'f-6x': { first: 15.2, last: 4.3, pre: 19.8, preEls: 14, layouts: 18, paints: 36, els: 845, react: 4, job: 28.0 },
  'g-4x': { first: 10.8, last: 2.8, pre: 10.0, preEls: 18, layouts: 20, paints: 41, els: 845, react: 3, job: 18.2, mem: 115 },
  'g-6x': { first: 14.6, last: 4.1, pre: 16.1, preEls: 14, layouts: 11, paints: 26, els: 846, react: 0, job: 28.3 },
  'h-4x': { first: 11.6, last: 4.5, pre: 7.9, preEls: 22, layouts: 5, paints: 17, els: 22, react: 0, mem: 243 },
  'h-6x': { first: 17.6, last: 6.7, pre: 12.9, preEls: 22, layouts: 5, paints: 17, els: 22, react: 0 },
};
export const SCROLL_CEILINGS: Record<string, { worstMs: number; layouts: number; paints: number; els: number }> = {
  'scroll-post': { worstMs: 8.6, layouts: 4, paints: 9, els: 22 },
  'scroll-tabs': { worstMs: 8.1, layouts: 0, paints: 0, els: 2 }, // the control (nothing prepared): no Layout, no Paint
};
