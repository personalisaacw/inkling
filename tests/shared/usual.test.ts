import { describe, expect, it } from 'vitest';
import { FINAL_AGE_MS, finalUsualRatios, meanCurve, formatUsual, usualRatio } from '../../src/shared/usual';
import type { PostSummary } from '../../src/shared/api-types';

describe('usualRatio', () => {
  it('divides by the mean of previous values', () => {
    expect(usualRatio(230, [100, 100, 100])).toBeCloseTo(2.3);
    expect(usualRatio(50, [100, null, 100, 100])).toBeCloseTo(0.5);
  });
  it('is null without enough data', () => {
    expect(usualRatio(50, [100, null, 100])).toBeNull();
    expect(usualRatio(null, [1, 1, 1])).toBeNull();
    expect(usualRatio(undefined, [1, 1, 1])).toBeNull();
    expect(usualRatio(5, [0, 0, 0])).toBeNull();
  });
});

describe('meanCurve', () => {
  it('averages element-wise', () => {
    expect(meanCurve([[0, 2], [0, 4], [0, 6]])).toEqual([0, 4]);
  });
  it('is null with fewer than 3 curves', () => {
    expect(meanCurve([[1], [1]])).toBeNull();
  });
});

describe('finalUsualRatios', () => {
  const now = 1_000 * FINAL_AGE_MS;
  const post = (i: number, ageMs: number, views: number | null): PostSummary => ({
    id: `p${i}`,
    caption: null,
    permalink: null,
    thumbnailUrl: null,
    mediaProductType: null,
    postedAt: now - ageMs,
    status: 'ok',
    captureCount: 1,
    gapCount: 0,
    latest: views === null ? null : ({ views } as PostSummary['latest']),
  });
  it('uses only posts aged 48h or more with 3+ earlier posts', () => {
    const posts = [
      post(0, FINAL_AGE_MS - 1, 999),
      post(1, FINAL_AGE_MS + 1, 200),
      post(2, 3 * FINAL_AGE_MS, 100),
      post(3, 4 * FINAL_AGE_MS, 100),
      post(4, 5 * FINAL_AGE_MS, 100),
    ];
    const r = finalUsualRatios(posts, now);
    expect(r[0]).toBeNull();
    expect(r[1]).toBeCloseTo(2);
    expect(r[3]).toBeNull();
    expect(r[4]).toBeNull();
  });
});

describe('formatUsual', () => {
  it('takes the tone from the rounded value', () => {
    expect(formatUsual(0.96)).toEqual({ text: '1.0×', atOrAbove: true });
    expect(formatUsual(0.94)).toEqual({ text: '0.9×', atOrAbove: false });
    expect(formatUsual(1.234)).toEqual({ text: '1.2×', atOrAbove: true });
  });
});
