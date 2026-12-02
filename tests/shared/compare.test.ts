import { describe, expect, it } from 'vitest';
import { compareMetric, curveMatch, mostSimilar, viewsCurve } from '../../src/shared/compare';

const MIN = 60_000;
const P = 1_000_000 * MIN;

describe('compareMetric', () => {
  it('compares against the average of previous values', () => {
    expect(compareMetric(1284, [820, 1010, 760, 1150, 910])).toEqual({ avg: 930, deltaPct: 38, n: 5 });
  });
  it('ignores null previous values', () => {
    const c = compareMetric(7, [9, null, 12]);
    expect(c).toMatchObject({ n: 2, avg: 10.5, deltaPct: -33 });
  });
  it('returns null when there is nothing usable', () => {
    expect(compareMetric(5, [])).toBeNull();
    expect(compareMetric(5, [null, null])).toBeNull();
    expect(compareMetric(5, [0, 0])).toBeNull();
    expect(compareMetric(null, [1, 2])).toBeNull();
  });
  it('gives a zero delta for equal values', () => {
    expect(compareMetric(10, [10])?.deltaPct).toBe(0);
    expect(Object.is(compareMetric(10, [10])?.deltaPct, 0)).toBe(true);
  });
});

describe('viewsCurve', () => {
  it('carries the last known views forward', () => {
    const pts = [{ t: P + 2 * MIN, views: 10 }, { t: P + 4 * MIN, views: null }, { t: P + 5 * MIN, views: 30 }];
    expect(viewsCurve(pts, P, 6)).toEqual([0, 0, 10, 10, 10, 30, 30]);
  });
  it('is all zeros with no points', () => {
    expect(viewsCurve([], P, 3)).toEqual([0, 0, 0, 0]);
  });
});

describe('curveMatch', () => {
  it('scores identical and scaled curves', () => {
    expect(curveMatch([0, 10, 20, 30], [0, 10, 20, 30])).toBe(1);
    expect(curveMatch([0, 10, 20, 30], [0, 5, 10, 15])).toBe(0.5);
  });
  it('is null when too short or denominator is 0', () => {
    expect(curveMatch([0, 1, 2], [0, 1, 2])).toBeNull();
    expect(curveMatch([0, 0, 0, 0], [0, 0, 0, 0])).toBeNull();
  });
});

describe('mostSimilar', () => {
  const target = [0, 10, 20, 30];
  it('picks the best match', () => {
    const r = mostSimilar(target, [{ id: 'a', curve: [0, 5, 10, 15] }, { id: 'b', curve: [0, 9, 19, 29] }]);
    expect(r?.id).toBe('b');
  });
  it('returns the first of identical candidates', () => {
    const r = mostSimilar(target, [{ id: 'a', curve: [0, 9, 19, 29] }, { id: 'b', curve: [0, 9, 19, 29] }]);
    expect(r?.id).toBe('a');
  });
  it('returns null with no candidates', () => {
    expect(mostSimilar(target, [])).toBeNull();
  });
});
