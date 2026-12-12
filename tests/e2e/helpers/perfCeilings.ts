// GENERATED from the recorded medians of three consecutive full perf runs (docs/perf/swipe-results.md, "Ceilings"); do not hand-edit.
// Method (one for every exception ceiling): milliseconds = max(median x 1.3, median + 2 ms x rate/4); Layout / Paint events = measured max + 2;
// recalculated elements = measured max + 20 % (at least +2); React commits = measured max (+2 only where the max is not 0); layer memory = median x 1.3.
export interface Ceiling { first: number; last: number; pre: number; preEls: number; layouts: number; paints: number; els: number; react: number; job?: number; mem?: number }
export const CEILINGS: Record<string, Ceiling> = {
  'a-4x': { first: 8.0, last: 3.5, pre: 7.6, preEls: 4, layouts: 5, paints: 13, els: 6, react: 0, mem: 118 },
  'a-6x': { first: 10.9, last: 5.1, pre: 10.5, preEls: 4, layouts: 5, paints: 13, els: 5, react: 0 },
  'b-4x': { first: 11.2, last: 3.9, pre: 8.1, preEls: 2, layouts: 2, paints: 4, els: 4, react: 0, mem: 163 },
  'b-6x': { first: 16.8, last: 5.5, pre: 10.6, preEls: 2, layouts: 2, paints: 4, els: 4, react: 0 },
  'c-4x': { first: 7.0, last: 2.7, pre: 7.4, preEls: 4, layouts: 4, paints: 12, els: 5, react: 0, mem: 112 },
  'c-6x': { first: 11.2, last: 3.9, pre: 11.4, preEls: 4, layouts: 4, paints: 12, els: 4, react: 0 },
  'd-4x': { first: 6.2, last: 4.1, pre: 10.5, preEls: 9, layouts: 5, paints: 13, els: 10, react: 0, mem: 243 },
  'd-6x': { first: 9.1, last: 6.4, pre: 16.1, preEls: 9, layouts: 5, paints: 13, els: 10, react: 0 },
  'e-4x': { first: 4.5, last: 3.3, pre: 11.3, preEls: 8, layouts: 5, paints: 13, els: 10, react: 0, mem: 243 },
  'e-6x': { first: 6.9, last: 4.6, pre: 17.4, preEls: 8, layouts: 5, paints: 13, els: 10, react: 0 },
  'f-4x': { first: 8.5, last: 2.8, pre: 10.1, preEls: 13, layouts: 23, paints: 48, els: 845, react: 3, job: 18.3, mem: 118 },
  'f-6x': { first: 15.2, last: 4.3, pre: 19.8, preEls: 14, layouts: 18, paints: 36, els: 845, react: 3, job: 27.8 },
  'g-4x': { first: 9.8, last: 2.8, pre: 9.8, preEls: 18, layouts: 20, paints: 41, els: 845, react: 3, job: 18.2, mem: 115 },
  'g-6x': { first: 13.1, last: 4.1, pre: 14.4, preEls: 14, layouts: 11, paints: 26, els: 845, react: 0, job: 27.2 },
  'h-4x': { first: 11.4, last: 4.2, pre: 7.9, preEls: 22, layouts: 5, paints: 17, els: 22, react: 0, mem: 243 },
  'h-6x': { first: 16.5, last: 6.8, pre: 13.6, preEls: 22, layouts: 5, paints: 17, els: 22, react: 0 },
};
export const SCROLL_CEILINGS: Record<string, { worstMs: number; layouts: number; paints: number; els: number }> = {
  'scroll-post': { worstMs: 8.6, layouts: 4, paints: 9, els: 11 },
  'scroll-tabs': { worstMs: 8.1, layouts: 0, paints: 0, els: 2 }, // the control (nothing prepared): no Layout, no Paint
};
