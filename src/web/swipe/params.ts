/** Tuned phone swipe-navigation parameters (spec section 5). */
export const SWIPE = {
  edge: 20,
  slop: 14,
  lockRatio: 2,
  commit: 0.5,
  decel: 0.998,
  response: 0.3,
  zetaFlick: 0.85,
  zetaSettle: 1,
  flickSpeed: 0.5,
  rubber: 0.55,
  backParallax: 0.3,
  backDim: 0.1,
  pauseMs: 80,
  sampleWindowMs: 100,
} as const;

export const PHONE_QUERY = '(max-width: 639.98px) and (pointer: coarse)';
