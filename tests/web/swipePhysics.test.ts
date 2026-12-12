import { describe, expect, it } from 'vitest';
import { PHONE_QUERY, SWIPE } from '../../src/web/swipe/params';
import {
  backCommits,
  project,
  releaseVelocity,
  rubber,
  settleTarget,
  springAtRest,
  springStep,
  springZeta,
} from '../../src/web/swipe/physics';

describe('params', () => {
  it('exposes the tuned values', () => {
    expect(SWIPE.edge).toBe(20);
    expect(SWIPE.commit).toBe(0.5);
    expect(SWIPE.decel).toBe(0.998);
    expect(PHONE_QUERY).toBe('(max-width: 639.98px) and (pointer: coarse)');
  });
});

describe('rubber', () => {
  it('is 0 at 0, about 138.4 at one page width, monotonic and below d', () => {
    expect(rubber(0, 0.55, 390)).toBe(0);
    expect(rubber(390, 0.55, 390)).toBeCloseTo(138.4, 0);
    let prev = 0;
    for (let x = 10; x <= 5000; x += 10) {
      const y = rubber(x, 0.55, 390);
      expect(y).toBeGreaterThan(prev);
      expect(y).toBeLessThan(390);
      prev = y;
    }
  });
});

describe('releaseVelocity', () => {
  it('returns 0 with fewer than 2 samples', () => {
    expect(releaseVelocity([{ t: 0, x: 0 }], 10)).toBe(0);
  });
  it('returns 0 when the finger paused more than 80ms before release', () => {
    const s = [{ t: 0, x: 0 }, { t: 16, x: 10 }];
    expect(releaseVelocity(s, 16 + 81)).toBe(0);
    expect(releaseVelocity(s, 16 + 80)).toBeCloseTo(10 / 16, 5);
  });
  it('uses at most the last 3 samples', () => {
    const s = [{ t: 0, x: 0 }, { t: 10, x: 100 }, { t: 20, x: 110 }, { t: 30, x: 120 }];
    expect(releaseVelocity(s, 30)).toBeCloseTo(1, 5);
  });
  it('ignores samples more than 100ms before the last', () => {
    const s = [{ t: 0, x: 0 }, { t: 150, x: 100 }, { t: 160, x: 110 }];
    expect(releaseVelocity(s, 160)).toBeCloseTo(1, 5);
  });
});

describe('project', () => {
  it('projects with the default deceleration', () => {
    expect(project(0, 0.4)).toBeCloseTo(199.6, 1);
    expect(project(10, 0, 0.998)).toBe(10);
  });
});

describe('settleTarget', () => {
  const base = { width: 390, count: 3 };
  it('commits past half a page', () => {
    expect(settleTarget({ ...base, offset: -234, v: 0, index: 0 })).toBe(1);
  });
  it('stays below half a page', () => {
    expect(settleTarget({ ...base, offset: -117, v: 0, index: 0 })).toBe(0);
  });
  it('commits on a flick', () => {
    expect(settleTarget({ ...base, offset: -40, v: -0.5, index: 0 })).toBe(1);
  });
  it('goes to the previous page on positive offset', () => {
    expect(settleTarget({ ...base, offset: 234, v: 0, index: 1 })).toBe(0);
  });
  it('clamps at the ends', () => {
    expect(settleTarget({ ...base, offset: -300, v: 0, index: 2 })).toBe(2);
    expect(settleTarget({ ...base, offset: 300, v: 0, index: 0 })).toBe(0);
  });
  it('never moves more than one page', () => {
    expect(settleTarget({ ...base, offset: -800, v: -3, index: 0 })).toBe(1);
    expect(settleTarget({ ...base, offset: 800, v: 3, index: 2 })).toBe(1);
  });
});

describe('backCommits', () => {
  it('follows distance and flick', () => {
    expect(backCommits(200, 0, 390)).toBe(true);
    expect(backCommits(150, 0, 390)).toBe(false);
    expect(backCommits(60, 0.4, 390)).toBe(true);
    expect(backCommits(250, -0.5, 390)).toBe(false);
  });
});

describe('springZeta', () => {
  it('is 0.85 after a flick and 1 otherwise or when reduced', () => {
    expect(springZeta(0.6, false)).toBe(0.85);
    expect(springZeta(-0.6, false)).toBe(0.85);
    expect(springZeta(0.2, false)).toBe(1);
    expect(springZeta(0.9, true)).toBe(1);
  });
});

function run(from: number, to: number, v0: number, zeta: number, maxS: number) {
  let s = { x: from, v: v0 };
  let max = from;
  let rest = -1;
  const dt = 1 / 60;
  for (let i = 1; i * dt <= maxS; i++) {
    s = springStep(s, to, dt, 0.3, zeta);
    max = Math.max(max, s.x);
    if (springAtRest(s.x, s.v, to)) {
      rest = i * dt;
      break;
    }
  }
  return { max, rest };
}

describe('springStep', () => {
  it('critically damped never exceeds the target and rests within 1s', () => {
    const r = run(0, 390, 0, 1, 1);
    expect(r.max).toBeLessThanOrEqual(390);
    expect(r.rest).toBeGreaterThan(0);
  });
  it('a flick at zeta 0.85 overshoots under 5% and rests within 1.2s', () => {
    const r = run(0, 390, 2000, 0.85, 1.2);
    expect(r.max).toBeLessThan(390 * 1.05);
    expect(r.rest).toBeGreaterThan(0);
  });
  it('carries initial velocity into the first step', () => {
    const a = springStep({ x: 0, v: 0 }, 390, 1 / 60, 0.3, 1);
    const b = springStep({ x: 0, v: 2000 }, 390, 1 / 60, 0.3, 1);
    expect(b.x).toBeGreaterThan(a.x);
  });
});

describe('springAtRest', () => {
  it('needs both position and velocity near zero', () => {
    expect(springAtRest(389.7, 4, 390)).toBe(true);
    expect(springAtRest(389.7, 6, 390)).toBe(false);
    expect(springAtRest(388, 0, 390)).toBe(false);
  });
});
