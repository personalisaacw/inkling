import { describe, expect, it } from 'vitest';
import type { Capture, Gap } from '../../src/shared/viewsSeries';
import { formatAge, formatEndAge, endedEarlyNote, idleReadout, nearest, pointReadout } from '../../src/web/charts/readout';

process.env.TZ = 'UTC';
const cap = (ageMin: number, views: number, over: Partial<Capture> = {}): Capture => ({
  ageMin,
  t: 1_000_000 + ageMin * 60_000,
  views,
  follower: null,
  nonFollower: null,
  projected: false,
  splitUpdateAt: null,
  ...over,
});
const usual = (age: number) => (age >= 0 ? 280 : null);
const noUsual = () => null;

describe('formatAge', () => {
  it('formats minutes, whole hours and mixed', () => {
    expect(formatAge(0)).toBe('0 min');
    expect(formatAge(42)).toBe('42 min');
    expect(formatAge(60)).toBe('1 h');
    expect(formatAge(390)).toBe('6 h 30 min');
    expect(formatAge(2880)).toBe('48 h');
  });
  it('rounds fractional minutes', () => {
    expect(formatAge(41.6)).toBe('42 min');
  });
});

describe('idleReadout', () => {
  const caps = [cap(0, 0), cap(30, 400), cap(42, 700)];
  it('all view: ratio is views over the usual at the same age', () => {
    expect(idleReadout('all', caps, usual)).toEqual({ kind: 'idle-all', views: 700, ageMin: 42, ratio: 2.5 });
  });
  it('all view: null ratio without a usual curve', () => {
    expect(idleReadout('all', caps, noUsual)).toMatchObject({ kind: 'idle-all', ratio: null });
  });
  it('split view: non-follower share and formatted estimates', () => {
    const c = [cap(42, 700, { follower: 55, nonFollower: 645 })];
    expect(idleReadout('split', c, usual)).toEqual({ kind: 'idle-split', nonFollowerPct: 92, ageMin: 42, follower: '~55', nonFollower: '~645' });
  });
  it('split view: no split gives a null share', () => {
    expect(idleReadout('split', [cap(42, 700)], usual)).toMatchObject({ kind: 'idle-split', nonFollowerPct: null, follower: '–' });
  });
});

describe('pointReadout', () => {
  it('formats split values as whole-number estimates', () => {
    const r = pointReadout('split', cap(10, 100, { follower: 0.4, nonFollower: 99.6 }), usual);
    expect(r).toMatchObject({ kind: 'point', follower: '<1', nonFollower: '~100', views: 100, usual: null, note: null });
  });
  it('all view carries the usual value', () => {
    expect(pointReadout('all', cap(10, 100, { follower: 5, nonFollower: 95 }), usual)).toMatchObject({ usual: 280 });
  });
  it('notes the projected update time', () => {
    const at = Date.UTC(2026, 11, 8, 21, 41);
    const r = pointReadout('split', cap(10, 100, { follower: 5, nonFollower: 95, projected: true, splitUpdateAt: at }), usual);
    expect(r).toMatchObject({ note: 'Projected from the 9:41 PM update' });
  });
  it('all view: a point without a split has no parts and no note (M1)', () => {
    expect(pointReadout('all', cap(90, 100), usual)).toMatchObject({ showParts: false, note: null });
    expect(pointReadout('all', cap(10, 100, { follower: 5, nonFollower: 95 }), usual)).toMatchObject({ showParts: true });
  });
  it('all view: a point past 1 h with a split shows the parts and no note', () => {
    const r = pointReadout('all', cap(300, 100, { follower: 5, nonFollower: 95 }), usual);
    expect(r).toMatchObject({ showParts: true, follower: expect.stringContaining('~'), nonFollower: expect.stringContaining('~'), note: null });
  });
  it('notes a missing split on the split view', () => {
    expect(pointReadout('split', cap(10, 100), usual)).toMatchObject({ note: 'No follower split yet', follower: '–', nonFollower: '–' });
    expect(pointReadout('split', cap(60, 100), usual)).toMatchObject({ note: 'No follower split yet' });
  });
  it('past the first hour a missing split is a stretch that stays empty, not "yet"', () => {
    expect(pointReadout('split', cap(1680, 100), usual)).toMatchObject({ note: 'No follower split for this stretch', follower: '–', nonFollower: '–' });
  });
});

describe('nearest', () => {
  const caps = [cap(20, 100), cap(22, 160), cap(27, 240), cap(30, 300)];
  const gaps: Gap[] = [{ fromMin: 22, toMin: 27, live: false }];
  it('returns the gap with its bounding captures for an age strictly inside', () => {
    expect(nearest(caps, 24, gaps)).toEqual({ gap: gaps[0], a: caps[1], b: caps[2] });
  });
  it('returns the nearest capture at a gap edge and elsewhere', () => {
    expect(nearest(caps, 22, gaps)).toEqual({ cap: caps[1] });
    expect(nearest(caps, 29, gaps)).toEqual({ cap: caps[3] });
    expect(nearest(caps, 0, gaps)).toEqual({ cap: caps[0] });
  });
  it('ignores a live gap', () => {
    expect(nearest(caps, 35, [{ fromMin: 30, toMin: 40, live: true }])).toEqual({ cap: caps[3] });
  });
});

describe('nearest with a split gap', () => {
  const c = (ageMin: number): Capture => ({ ageMin, t: ageMin * 60_000, views: ageMin * 10, follower: ageMin > 40 ? 5 : null, nonFollower: ageMin > 40 ? 5 : null, projected: false, splitUpdateAt: null });
  const caps = [0.33, 20.33, 40.33, 41.33].map(c);
  const sg: Gap = { fromMin: 0, toMin: 40.33, live: false };
  it('returns the split gap strictly inside it', () => {
    expect(nearest(caps, 25, [], sg)).toEqual({ split: sg });
    expect(nearest(caps, 0.1, [], sg)).toEqual({ split: sg });
  });
  it('returns the nearest capture at its far edge and beyond', () => {
    expect(nearest(caps, 40.33, [], sg)).toEqual({ cap: caps[2] });
    expect(nearest(caps, 50, [], sg)).toEqual({ cap: caps[3] });
  });
  it('ignores it when none is given', () => {
    expect(nearest(caps, 25, [])).toEqual({ cap: caps[1] });
  });
  it('lets a capture gap win inside both', () => {
    const g: Gap = { fromMin: 20.33, toMin: 40.33, live: false };
    expect('gap' in nearest(caps, 30, [g], sg)).toBe(true);
  });
});

describe('formatEndAge', () => {
  it('floors to whole minutes, and from 12 h to the whole hour', () => {
    expect(formatEndAge(2880.6)).toBe('48 h');
    expect(formatEndAge(3600.4)).toBe('60 h');
    expect(formatEndAge(5760.2)).toBe('96 h');
    expect(formatEndAge(90.7)).toBe('1 h 30 min');
    expect(formatEndAge(719.9)).toBe('11 h 59 min');
  });
});

describe('endedEarlyNote', () => {
  it('says where a legacy post captured to 60 h stopped', () => {
    expect(endedEarlyNote(true, 3600, 5760)).toBe('Tracking ended at 60 h for this post.');
    expect(endedEarlyNote(true, 2880.4, 5760)).toBe('Tracking ended at 48 h for this post.');
  });
  it('has no note for a live post, a post read to 96 h, or a window the line fills', () => {
    expect(endedEarlyNote(false, 3600, 5760)).toBeNull();
    expect(endedEarlyNote(true, 5760.2, 5760)).toBeNull();
    expect(endedEarlyNote(true, 3600, 2880)).toBeNull();
    expect(endedEarlyNote(true, null, 5760)).toBeNull();
  });
});
