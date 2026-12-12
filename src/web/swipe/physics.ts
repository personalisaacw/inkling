import { SWIPE } from './params';

/** Apple-style rubber band. x >= 0 is how far past the end the finger is; d is the page width. */
export function rubber(x: number, c: number, d: number): number {
  return (x * c * d) / (x * c + d);
}

export interface Sample {
  t: number; // ms
  x: number; // px
}

/** px/ms over the last <= 3 samples within 100ms. 0 if the finger paused >80ms before release. */
export function releaseVelocity(samples: Sample[], releaseT: number): number {
  if (samples.length < 2) return 0;
  const last = samples[samples.length - 1];
  if (releaseT - last.t > SWIPE.pauseMs) return 0;
  let first = last;
  for (let i = samples.length - 2; i >= 0 && i >= samples.length - 3; i--) {
    if (last.t - samples[i].t > SWIPE.sampleWindowMs) break;
    first = samples[i];
  }
  const dt = last.t - first.t;
  return dt > 0 ? (last.x - first.x) / dt : 0;
}

/** Where the offset would end up if momentum decayed at rate r per ms. v in px/ms. */
export function project(offset: number, v: number, r: number = SWIPE.decel): number {
  return offset + (v * r) / (1 - r);
}

/** Target page index: at most one page away, clamped to [0, count-1]. Negative offset heads to the next page. */
export function settleTarget(args: {
  offset: number;
  v: number;
  width: number;
  index: number;
  count: number;
}): number {
  const { offset, v, width, index, count } = args;
  const p = project(offset, v);
  let target = index;
  if (Math.abs(p) > SWIPE.commit * width) target = index + (p < 0 ? 1 : -1);
  return Math.max(0, Math.min(count - 1, target));
}

/** Whether an edge back-swipe (offset >= 0 to the right) commits. */
export function backCommits(offset: number, v: number, width: number): boolean {
  return project(offset, v) > SWIPE.commit * width;
}

export function springZeta(v: number, reducedMotion: boolean): number {
  return !reducedMotion && Math.abs(v) > SWIPE.flickSpeed ? SWIPE.zetaFlick : SWIPE.zetaSettle;
}

/** Advance a damped spring by dt seconds (sub-stepped at <= 1/240 s). Mass 1; v in px/s. */
export function springStep(
  state: { x: number; v: number },
  to: number,
  dt: number,
  response: number,
  zeta: number,
): { x: number; v: number } {
  const k = (2 * Math.PI / response) ** 2;
  const c = (4 * Math.PI * zeta) / response;
  let { x, v } = state;
  let left = dt;
  while (left > 0) {
    const h = Math.min(left, 1 / 240);
    v += (-k * (x - to) - c * v) * h;
    x += v * h;
    left -= h;
  }
  return { x, v };
}

export function springAtRest(x: number, v: number, to: number): boolean {
  return Math.abs(x - to) < 0.5 && Math.abs(v) < 5;
}
