import { describe, expect, it } from 'vitest';
import { WINDOWS, captures, defaultWindow, findGaps, resample, unlockedWindows, type Capture } from '../../src/shared/viewsSeries';
import type { MediaPoint, MinuteRow } from '../../src/shared/types';

const T0 = 1_700_000_000_000;
const pt = (min: number, views: number | null): MediaPoint => ({
  t: T0 + min * 60_000, views, reach: null, likes: null, comments: null, shares: null, saved: null,
  totalInteractions: null, follows: null, profileVisits: null,
});
const row = (minute: number, f: number | null, n: number | null, split: MinuteRow['split'] = 'measured', at: number | null = null): MinuteRow => ({
  minute, dViews: 0, dReach: 0, dInteractions: 0, dSharesSaves: 0, estFollower: f, estNonFollower: n,
  quality: 'ok' as MinuteRow['quality'], split, splitUpdateAt: at,
});
const cap = (ageMin: number): Capture => ({ ageMin, t: T0 + ageMin * 60_000, views: ageMin, follower: null, nonFollower: null, projected: false, splitUpdateAt: null });
const range = (a: number, b: number, s = 1) => { const o: number[] = []; for (let i = a; i <= b; i += s) o.push(i); return o; };

describe('captures', () => {
  it('uses the running high for views and skips null views', () => {
    const c = captures([pt(0, 10), pt(1, 8), pt(2, null), pt(3, 20)], [], T0);
    expect(c.map((x) => x.views)).toEqual([10, 10, 20]);
    expect(c.map((x) => x.ageMin)).toEqual([0, 1, 3]);
  });
  it('scales cumulative split estimates to the views, using rows below ceil(age)', () => {
    const rows = [row(0, 1, 3), row(1, 1, 3), row(2, 100, 100)];
    const c = captures([pt(2, 100)], rows, T0);
    expect(c[0].follower).toBeCloseTo(25);
    expect(c[0].nonFollower).toBeCloseTo(75);
    expect(c[0].follower! + c[0].nonFollower!).toBeCloseTo(100);
  });
  it('is null past minute 60 or without any estimate', () => {
    const rows = [row(0, 1, 3)];
    const c = captures([pt(0, 5), pt(1, 5), pt(61, 50)], rows, T0);
    expect(c[0].follower).toBeNull();
    expect(c[1].follower).not.toBeNull();
    expect(c[2].follower).toBeNull();
    expect(captures([pt(5, 5)], [row(0, null, null)], T0)[0].nonFollower).toBeNull();
  });
  it('reports projected and splitUpdateAt from the latest folded-in row', () => {
    const rows = [row(0, 1, 1, 'measured'), row(1, 1, 1, 'projected', 12345)];
    const c = captures([pt(1, 10), pt(2, 12)], rows, T0);
    expect(c[0].projected).toBe(false);
    expect(c[1].projected).toBe(true);
    expect(c[1].splitUpdateAt).toBe(12345);
  });
});

describe('resample', () => {
  it('1h on every minute gives 3-minute steps', () => {
    const r = resample(range(0, 60).map(cap), '1h');
    expect(r.map((c) => c.ageMin)).toEqual(range(0, 60, 3));
    expect(r).toHaveLength(21);
  });
  it('48h on a full post stays small and on the 2 h grid', () => {
    const ages = [...range(0, 59), ...range(60, 719, 5), ...range(720, 2880, 60)];
    const r = resample(ages.map(cap), '48h');
    expect(r.length).toBeLessThanOrEqual(26);
    r.slice(0, -1).forEach((c) => expect(c.ageMin % 120).toBe(0));
    expect(r[r.length - 1].ageMin).toBe(2880);
  });
  it('keeps the real captures either side of a gap', () => {
    const ages = [...range(0, 22), ...range(27, 60)];
    const ms = resample(ages.map(cap), '1h').map((c) => c.ageMin);
    expect(ms).toContain(22);
    expect(ms).toContain(27);
  });
  it('always ends on the newest capture', () => {
    const r = resample(range(0, 50).map(cap), '1h');
    expect(r[r.length - 1].ageMin).toBe(50);
  });
  it('handles one and zero captures', () => {
    expect(resample([cap(4)], '1h')).toEqual([cap(4)]);
    expect(resample([], '1h')).toEqual([]);
  });
});

describe('findGaps', () => {
  it('finds a past gap', () => {
    const caps = [...range(0, 22), ...range(27, 60)].map(cap);
    expect(findGaps(caps, 60)).toEqual([{ fromMin: 22, toMin: 27, live: false }]);
  });
  it('finds a live gap', () => {
    const caps = range(0, 26).map(cap);
    expect(findGaps(caps, 40)).toContainEqual({ fromMin: 26, toMin: 40, live: true });
  });
  it('has no live gap after capture ends', () => {
    expect(findGaps([cap(2820), cap(2880)], 4000)).toEqual([]);
  });
  it('uses the interval at the later capture age', () => {
    const caps = [...range(780, 1800, 60), ...range(1920, 2040, 60)].map(cap);
    expect(findGaps(caps, 2040)).toEqual([{ fromMin: 1800, toMin: 1920, live: false }]);
  });
  it('flags a gap before the final capture at 48 h', () => {
    const caps = [...range(2280, 2400, 60), 2880].map(cap);
    expect(findGaps(caps, 2880)).toEqual([{ fromMin: 2400, toMin: 2880, live: false }]);
  });
  it('does not flag on-time captures', () => {
    expect(findGaps(range(0, 30).map(cap), 30)).toEqual([]);
  });
});

describe('windows', () => {
  it('pins tick labels', () => {
    const labels = (k: keyof typeof WINDOWS) => WINDOWS[k].ticks.map((t) => t.label);
    expect(labels('15m')).toEqual(['0', '5m', '10m', '15m']);
    expect(labels('1h')).toEqual(['0', '15m', '30m', '45m', '1h']);
    expect(labels('6h')).toEqual(['0', '2h', '4h', '6h']);
    expect(labels('12h')).toEqual(['0', '4h', '8h', '12h']);
    expect(labels('48h')).toEqual(['0', '12h', '24h', '36h', '48h']);
  });
  it('unlockedWindows', () => {
    expect(unlockedWindows(10, 'all')).toEqual(['15m']);
    expect(unlockedWindows(61, 'all')).toEqual(['15m', '1h', '6h']);
    expect(unlockedWindows(5000, 'split')).toEqual(['15m', '1h']);
  });
  it('defaultWindow', () => {
    expect(defaultWindow(0)).toBe('15m');
    expect(defaultWindow(14.9)).toBe('15m');
    expect(defaultWindow(15)).toBe('1h');
    expect(defaultWindow(700)).toBe('12h');
    expect(defaultWindow(800)).toBe('48h');
  });
});
