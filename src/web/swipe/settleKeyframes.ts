// A spring settle as Web Animations keyframes: springStep sampled at fps into translate3d steps. Segments use the
// default easing (no `linear()` function, which WebKit caps at 30 fps in Low Power Mode).
import { springAtRest, springStep } from './physics';

/** v0 is in px/ms, as everywhere in the swipe code. */
export function settleKeyframes(args: {
  from: number;
  to: number;
  v0: number;
  response: number;
  zeta: number;
  fps?: number;
}): { keyframes: Keyframe[]; durationMs: number } {
  const { from, to, v0, response, zeta, fps = 60 } = args;
  const dt = 1 / fps;
  const xs: number[] = [from];
  let s = { x: from, v: v0 * 1000 };
  // The last frame (at rest) is set to `to` exactly; cap the length so a bad input cannot spin.
  while (xs.length < 600) {
    s = springStep(s, to, dt, response, zeta);
    if (springAtRest(s.x, s.v, to)) break;
    xs.push(s.x);
  }
  xs.push(to);
  const last = xs.length - 1;
  const r = (n: number) => Math.round(n * 100) / 100;
  const keyframes: Keyframe[] = xs.map((x, i) => ({
    offset: i === last ? 1 : i / last,
    transform: `translate3d(${i === last ? to : r(x)}px,0,0)`,
  }));
  return { keyframes, durationMs: last * dt * 1000 };
}
