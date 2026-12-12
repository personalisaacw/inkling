import { describe, expect, it } from 'vitest';
import { settleKeyframes } from '../../src/web/swipe/settleKeyframes';
import { springAtRest, springStep } from '../../src/web/swipe/physics';

const xOf = (k: Keyframe) => Number(/translate3d\((-?[\d.]+)px/.exec(String(k.transform))![1]);

function restFrames(from: number, to: number, v0: number, response: number, zeta: number): number {
  let s = { x: from, v: v0 * 1000 };
  let n = 0;
  while (!springAtRest(s.x, s.v, to) && n < 1000) {
    s = springStep(s, to, 1 / 60, response, zeta);
    n++;
  }
  return n;
}

describe('settleKeyframes', () => {
  const base = { from: -120, to: -390, v0: 0, response: 0.3, zeta: 1 };

  it('starts at from and ends exactly at to', () => {
    const { keyframes } = settleKeyframes(base);
    expect(xOf(keyframes[0])).toBeCloseTo(-120, 1);
    expect(xOf(keyframes[keyframes.length - 1])).toBeCloseTo(-390, 5);
  });

  it('is monotonic for zeta 1 from rest', () => {
    const xs = settleKeyframes(base).keyframes.map(xOf);
    for (let i = 1; i < xs.length; i++) expect(xs[i]).toBeLessThanOrEqual(xs[i - 1] + 1e-6);
  });

  it('lasts the rest time of the frame integration, within one frame', () => {
    for (const zeta of [1, 0.85]) {
      const frames = restFrames(base.from, base.to, 0, 0.3, zeta);
      const { durationMs } = settleKeyframes({ ...base, zeta });
      expect(Math.abs(durationMs - frames * (1000 / 60))).toBeLessThanOrEqual(1000 / 60 + 0.01);
    }
  });

  it('first segment slope matches v0 (px/ms)', () => {
    const v0 = -2;
    const { keyframes } = settleKeyframes({ ...base, v0 });
    const slope = (xOf(keyframes[1]) - xOf(keyframes[0])) / (1000 / 60);
    expect(slope).toBeCloseTo(v0, 0);
    expect(Math.sign(slope)).toBe(Math.sign(v0));
  });

  it('uses explicit offsets, transform only, and no linear() easing', () => {
    const { keyframes } = settleKeyframes(base);
    expect(keyframes[0].offset).toBe(0);
    expect(keyframes[keyframes.length - 1].offset).toBe(1);
    for (const k of keyframes) {
      expect(Object.keys(k).sort()).toEqual(['offset', 'transform']);
      expect(JSON.stringify(k)).not.toContain('linear(');
    }
  });

  it('overshoots with zeta 0.85 and still ends at to', () => {
    const xs = settleKeyframes({ ...base, zeta: 0.85, v0: -2 }).keyframes.map(xOf);
    expect(Math.min(...xs)).toBeLessThan(-390);
    expect(xs[xs.length - 1]).toBeCloseTo(-390, 5);
  });
});
