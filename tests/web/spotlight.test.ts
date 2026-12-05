import { describe, expect, it } from 'vitest';
import { distToRect, edgeStrength, isSettled, lerp, stepStrength } from '../../src/web/surface/spotlight';

describe('spotlight maths', () => {
  it('edgeStrength falls from 1 at the rect to 0 at 110px', () => {
    expect(edgeStrength(0)).toBe(1);
    expect(edgeStrength(110)).toBe(0);
    expect(edgeStrength(200)).toBe(0);
    expect(edgeStrength(55)).toBeCloseTo(0.5 ** 1.4, 6);
  });
  it('stepStrength rises faster than it falls', () => {
    expect(stepStrength(0, 1)).toBe(0.2);
    expect(stepStrength(1, 0)).toBeCloseTo(0.93, 10);
  });
  it('lerp interpolates', () => {
    expect(lerp(0, 10, 0.2)).toBe(2);
  });
  it('distToRect is 0 inside and euclidean outside', () => {
    const r = { left: 0, top: 0, right: 10, bottom: 10 };
    expect(distToRect(5, 5, r)).toBe(0);
    expect(distToRect(13, 14, r)).toBe(5);
    expect(distToRect(-3, 5, r)).toBe(3);
  });
  it('isSettled uses an epsilon', () => {
    expect(isSettled(1, 1.0005)).toBe(true);
    expect(isSettled(1, 1.01)).toBe(false);
    expect(isSettled(1, 1.01, 0.1)).toBe(true);
  });
});
