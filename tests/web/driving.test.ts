import { describe, expect, it } from 'vitest';
import type { PreviousPost } from '../../src/shared/api-types';
import type { MediaPoint } from '../../src/shared/types';
import { medianOf, paceRow, ratioRow, sharesSavesRow, verdictFor } from '../../src/web/post/driving';

const prev = (views: number | null, reach: number | null, shares: number | null, saved: number | null): PreviousPost => ({
  id: 'p',
  postedAt: 0,
  values: { views, reach, likes: null, comments: null, shares, saved, follows: null, profileVisits: null },
});
const latest = (o: Partial<MediaPoint>): MediaPoint => ({
  t: 0, views: 1000, reach: 700, likes: 0, comments: 0, shares: 6, saved: 4, totalInteractions: null, follows: null, profileVisits: null, ...o,
});

describe('medianOf', () => {
  it('takes the middle, or the mean of the two middle values', () => {
    expect(medianOf([3, 1, 2])).toBe(2);
    expect(medianOf([4, 1, 2, 3])).toBe(2.5);
  });
});

describe('verdictFor', () => {
  it('needs 3 values', () => {
    expect(verdictFor(5, [1, 2])).toBeNull();
    expect(verdictFor(5, [1, 2, null, null])).toBeNull();
  });
  it('is Higher above the median, Lower at or below', () => {
    expect(verdictFor(5, [1, 2, 3])).toBe('Higher');
    expect(verdictFor(2, [1, 2, 3])).toBe('Lower');
    expect(verdictFor(1, [1, 2, 3])).toBe('Lower');
  });
  it('uses only the first 10 non-null values', () => {
    const base = [...Array(10).fill(1), 100, 100, 100, 100, 100, 100];
    expect(verdictFor(2, base)).toBe('Higher');
    expect(verdictFor(2, [null, null, ...base])).toBe('Higher');
  });
  it('is null when mine is null', () => {
    expect(verdictFor(null, [1, 2, 3])).toBeNull();
  });
});

describe('sharesSavesRow', () => {
  it('computes (shares + saved) / views * 100 and compares with earlier posts', () => {
    const prevs = [prev(1000, 0, 2, 2), prev(1000, 0, 4, 2), prev(500, 0, 5, 5)]; // 0.4, 0.6, 2.0 -> median 0.6
    expect(sharesSavesRow(latest({}), prevs)).toEqual({ value: 1, verdict: 'Higher' });
  });
  it('skips earlier posts without data and shows no verdict below 3', () => {
    const prevs = [prev(1000, 0, 2, 2), prev(null, 0, 4, 2), prev(500, 0, null, 5)];
    expect(sharesSavesRow(latest({}), prevs)).toEqual({ value: 1, verdict: null });
  });
  it('is null without views or shares', () => {
    expect(sharesSavesRow(latest({ views: 0 }), [])).toEqual({ value: null, verdict: null });
    expect(sharesSavesRow(latest({ shares: null }), [])).toEqual({ value: null, verdict: null });
  });
});

describe('ratioRow (reach / views)', () => {
  it('compares reach / views with the median', () => {
    const prevs = [prev(100, 90, 0, 0), prev(100, 80, 0, 0), prev(100, 95, 0, 0)];
    expect(ratioRow(latest({}), prevs)).toEqual({ value: 0.7, verdict: 'Lower' });
  });
});

describe('paceRow', () => {
  const pace = (o: object) => ({ ratio: 1.34, stretchMin: 15, mine: 40, usual: 30, atAgeMin: 40, final: false, ...o });
  it('shows the ratio with Faster / Slower', () => {
    expect(paceRow(pace({}))).toEqual({ value: '1.3×', verdict: 'Faster', note: null });
    expect(paceRow(pace({ ratio: 0.8 }))).toEqual({ value: '0.8×', verdict: 'Slower', note: null });
  });
  it('rounds to one decimal before judging, so 0.96 reads 1.0× Faster', () => {
    expect(paceRow(pace({ ratio: 0.96 }))).toMatchObject({ value: '1.0×', verdict: 'Faster' });
    expect(paceRow(pace({ ratio: 0.94 }))).toMatchObject({ value: '0.9×', verdict: 'Slower' });
  });
  it('cold start: views in the last stretch, no ×, no verdict', () => {
    expect(paceRow(pace({ ratio: null, mine: 47 }))).toEqual({ value: '47 views in the last 15 min', verdict: null, note: null });
    expect(paceRow(pace({ ratio: null, mine: 120, stretchMin: 60, atAgeMin: 200 })).value).toBe('120 views in the last 1 h');
  });
  it('cold start rounds fractional views to a whole number', () => {
    expect(paceRow(pace({ ratio: null, mine: 47.33333 })).value).toBe('47 views in the last 15 min');
    expect(paceRow(pace({ ratio: null, mine: 346.0166, stretchMin: 360, atAgeMin: 400 })).value).toBe('346 views in the last 6 h');
  });
  it('cold start labels the actual span when the post is younger than the stretch', () => {
    expect(paceRow(pace({ ratio: null, mine: 20, atAgeMin: 7 })).value).toBe('20 views in the last 7 min');
    expect(paceRow(pace({ ratio: null, mine: 120, stretchMin: 60, atAgeMin: 40 })).value).toBe('120 views in the last 40 min');
  });
  it('final adds the age it ended at', () => {
    expect(paceRow(pace({ final: true, atAgeMin: 5760 })).note).toBe('at 96 h');
    expect(paceRow(pace({ final: true, atAgeMin: 2880 })).note).toBe('at 48 h');
  });
  it('final floors a real capture age (2880.6 is 48 h, not 48 h 1 min)', () => {
    expect(paceRow(pace({ final: true, atAgeMin: 2880.6 })).note).toBe('at 48 h');
    expect(paceRow(pace({ final: true, atAgeMin: 3600.4 })).note).toBe('at 60 h');
    expect(paceRow(pace({ final: true, atAgeMin: 5760.2 })).note).toBe('at 96 h');
    expect(paceRow(pace({ final: true, atAgeMin: 90.7 })).note).toBe('at 1 h 30 min');
  });
  it('null pace is a dash', () => {
    expect(paceRow(null)).toEqual({ value: '–', verdict: null, note: null });
  });
});
