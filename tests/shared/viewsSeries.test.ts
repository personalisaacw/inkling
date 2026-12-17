import { describe, expect, it } from 'vitest';
import { WINDOWS, captures, defaultWindow, findGaps, resample, splitGap, unlockedWindows, type Capture } from '../../src/shared/viewsSeries';
import type { MediaPoint, MinuteRow, SplitInterval } from '../../src/shared/types';

const T0 = 1_700_000_000_000;
const pt = (min: number, views: number | null): MediaPoint => ({
  t: T0 + min * 60_000, views, reach: null, likes: null, comments: null, shares: null, saved: null,
  totalInteractions: null, follows: null, profileVisits: null,
});
const row = (minute: number, f: number | null, n: number | null, split: MinuteRow['split'] = 'measured', at: number | null = null): MinuteRow => ({
  minute, dViews: 0, dReach: 0, dInteractions: 0, dSharesSaves: 0, estFollower: f, estNonFollower: n,
  quality: 'ok' as MinuteRow['quality'], split, splitUpdateAt: at,
});
const iv = (fromMin: number, toMin: number, f: number | null, n: number | null, split: SplitInterval['split'] = 'measured', at: number | null = null): SplitInterval => ({
  fromT: T0 + fromMin * 60_000, toT: T0 + toMin * 60_000, estFollower: f, estNonFollower: n, split, splitUpdateAt: at,
});
const cap = (ageMin: number): Capture => ({ ageMin, t: T0 + ageMin * 60_000, views: ageMin, follower: null, nonFollower: null, projected: false, splitUpdateAt: null });
const range = (a: number, b: number, s = 1) => { const o: number[] = []; for (let i = a; i <= b; i += s) o.push(i); return o; };

describe('captures', () => {
  it('first-hour split is unchanged and stops at 60 min without later data', () => {
    const rows = range(0, 59).map((m) => row(m, 1, 3));
    const pts = [...range(0, 50, 10), 60, 70, 90, 120].map((m) => pt(m + 0.5, 100 + m));
    const c = captures(pts, rows, T0);
    const inHour = c.filter((x) => x.ageMin <= 60);
    expect(inHour.length).toBeGreaterThan(0);
    inHour.forEach((x) => {
      const upto = Math.min(60, Math.ceil(x.ageMin));
      expect(x.follower).toBeCloseTo(upto);
      expect(x.nonFollower).toBeCloseTo(upto * 3);
    });
    const later = c.filter((x) => x.ageMin > 60);
    expect(later.map((x) => x.ageMin)).toEqual([60.5, 70.5, 90.5, 120.5]);
    later.forEach((x) => {
      expect(x.follower).toBeNull();
      expect(x.nonFollower).toBeNull();
    });
  });
  it('uses the running high for views and skips null views', () => {
    const c = captures([pt(0, 10), pt(1, 8), pt(2, null), pt(3, 20)], [], T0);
    expect(c.map((x) => x.views)).toEqual([10, 10, 20]);
    expect(c.map((x) => x.ageMin)).toEqual([0, 1, 3]);
  });
  it('sums the per-minute estimates below ceil(age) without scaling to the views', () => {
    const rows = [row(0, 1, 3), row(1, 1, 3), row(2, 100, 100)];
    const c = captures([pt(2, 100)], rows, T0);
    expect(c[0].follower).toBeCloseTo(2);
    expect(c[0].nonFollower).toBeCloseTo(6);
  });
  it('keeps follower and non-follower as non-decreasing running sums when the share changes', () => {
    const rows = range(0, 59).map((m) => (m < 45 ? row(m, 5, 5) : row(m, 1, 9)));
    const pts = range(0, 59, 2).map((m) => pt(m + 0.33, 100 + m * 10));
    const c = captures(pts, rows, T0);
    c.forEach((x, i) => {
      const upto = Math.ceil(x.ageMin);
      const f = rows.filter((r) => r.minute < upto).reduce((a, r) => a + (r.estFollower ?? 0), 0);
      const n = rows.filter((r) => r.minute < upto).reduce((a, r) => a + (r.estNonFollower ?? 0), 0);
      if (f + n === 0) return;
      expect(x.follower).toBeCloseTo(f);
      expect(x.nonFollower).toBeCloseTo(n);
      if (i > 0 && c[i - 1].follower !== null) {
        expect(x.follower!).toBeGreaterThanOrEqual(c[i - 1].follower!);
        expect(x.nonFollower!).toBeGreaterThanOrEqual(c[i - 1].nonFollower!);
      }
    });
    expect(c[c.length - 1].follower).toBeGreaterThan(0);
  });
  it('late split: null until the first estimated minute is folded in, then non-decreasing', () => {
    const rows = range(0, 59).map((m) => (m < 40 ? row(m, null, null) : row(m, 2, 8)));
    const pts = range(0, 59, 2).map((m) => pt(m + 0.33, 100 + m * 10));
    const c = captures(pts, rows, T0);
    c.forEach((x) => {
      if (Math.ceil(x.ageMin) <= 40) {
        expect(x.follower).toBeNull();
        expect(x.nonFollower).toBeNull();
      }
    });
    const after = c.filter((x) => x.follower !== null);
    expect(after.length).toBeGreaterThan(3);
    after.forEach((x, i) => {
      if (i === 0) return;
      expect(x.follower!).toBeGreaterThanOrEqual(after[i - 1].follower!);
      expect(x.nonFollower!).toBeGreaterThanOrEqual(after[i - 1].nonFollower!);
    });
    expect(after[after.length - 1].follower! + after[after.length - 1].nonFollower!).toBeLessThan(c[c.length - 1].views);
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

describe('captures past the first hour', () => {
  const rows = range(0, 59).map((m) => row(m, 1, 3));
  const pts = [pt(30, 100), pt(59.5, 150), pt(120, 300), pt(240, 500), pt(360, 700)];
  it('extends past the first hour', () => {
    const later = [iv(59.5, 120, 10, 20), iv(120, 240, 30, 40), iv(240, 360, 5, 7)];
    const c = captures(pts, rows, T0, later);
    expect(c[2].follower).toBeCloseTo(60 + 10);
    expect(c[2].nonFollower).toBeCloseTo(180 + 20);
    expect(c[4].follower).toBeCloseTo(60 + 10 + 30 + 5);
    expect(c[4].nonFollower).toBeCloseTo(180 + 20 + 40 + 7);
  });
  it('null interval: that capture has no split and the next carries on without the missing views', () => {
    const later = [iv(59.5, 120, 10, 20), iv(120, 240, null, null, 'unavailable'), iv(240, 360, 5, 7)];
    const c = captures(pts, rows, T0, later);
    expect(c[3].follower).toBeNull();
    expect(c[3].nonFollower).toBeNull();
    expect(c[4].follower).toBeCloseTo(60 + 10 + 5);
    expect(c[4].nonFollower).toBeCloseTo(180 + 20 + 7);
  });
  it('counts the 59-60 and 60-65 intervals exactly once across the 60 min seam', () => {
    const seamRows = range(0, 59).map((m) => row(m, 1, 3));
    const seamPts = [...range(0, 60).map((m) => pt(m, m + 1)), pt(65, 100)];
    const later = [iv(59, 60, 2, 5), iv(60, 65, 3, 7)];
    const c = captures(seamPts, seamRows, T0, later);
    const at60 = c.find((x) => x.ageMin === 60)!;
    const at65 = c.find((x) => x.ageMin === 65)!;
    expect(at60.follower).toBe(60);
    expect(at60.nonFollower).toBe(180);
    expect(at65.follower).toBe(60 + 2 + 3);
    expect(at65.nonFollower).toBe(180 + 5 + 7);
  });
  it('a past-1h capture with no estimate does not inherit the minute row projected flag', () => {
    const r = [...range(0, 58).map((m) => row(m, 1, 3)), row(59, 1, 3, 'projected', 555)];
    const later = [iv(60, 120, null, null, 'unavailable')];
    const c = captures([pt(59.5, 100), pt(120, 300)], r, T0, later);
    expect(c[1].follower).toBeNull();
    expect(c[1].projected).toBe(false);
    expect(c[1].splitUpdateAt).toBeNull();
  });
  it('projected past 1h comes from the interval', () => {
    const later = [iv(59.5, 120, 10, 20), iv(120, 240, 30, 40, 'projected', 777)];
    const c = captures(pts.slice(0, 4), rows, T0, later);
    expect(c[2].projected).toBe(false);
    expect(c[3].projected).toBe(true);
    expect(c[3].splitUpdateAt).toBe(777);
  });
});

describe('resample', () => {
  it('1h on every minute gives 3-minute steps', () => {
    const r = resample(range(0, 60).map(cap), '1h');
    expect(r.map((c) => c.ageMin)).toEqual(range(0, 60, 3));
    expect(r).toHaveLength(21);
  });
  it('96h on a full post stays small, on the 4 h grid and ends at 5760', () => {
    const ages = [...range(0, 59), ...range(60, 719, 5), ...range(720, 5760, 60)];
    const r = resample(ages.map(cap), '96h');
    expect(r.length).toBeLessThanOrEqual(30);
    r.slice(0, -1).forEach((c) => expect(c.ageMin % 240).toBe(0));
    expect(r[r.length - 1].ageMin).toBe(5760);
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
    expect(findGaps([cap(5700), cap(5760)], 7000)).toEqual([]);
  });
  it('a post whose capture stopped at 48 h has a live gap, unless it ended', () => {
    const caps = [cap(2820), cap(2880)];
    expect(findGaps(caps, 3000)).toEqual([{ fromMin: 2880, toMin: 3000, live: true }]);
    expect(findGaps(caps, 3000, { ended: true })).toEqual([]);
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
    expect(labels('96h')).toEqual(['0', '24h', '48h', '72h', '96h']);
  });
  it('unlockedWindows', () => {
    expect(unlockedWindows(10, 'all')).toEqual(['15m']);
    expect(unlockedWindows(61, 'all')).toEqual(['15m', '1h', '6h']);
    expect(unlockedWindows(5000, 'split')).toEqual(unlockedWindows(5000, 'all'));
    expect(unlockedWindows(61, 'split')).toEqual(['15m', '1h', '6h']);
    expect(unlockedWindows(2879, 'all')).not.toContain('96h');
    expect(unlockedWindows(2880, 'all')).toContain('96h');
    expect(unlockedWindows(2880, 'split')).toContain('96h');
  });
  it('defaultWindow', () => {
    expect(defaultWindow(0)).toBe('15m');
    expect(defaultWindow(14.9)).toBe('15m');
    expect(defaultWindow(15)).toBe('1h');
    expect(defaultWindow(700)).toBe('12h');
    expect(defaultWindow(800)).toBe('48h');
    expect(defaultWindow(2000)).toBe('48h');
    expect(defaultWindow(3000)).toBe('96h');
    expect(defaultWindow(9000)).toBe('96h');
  });
});

/** Capture ages as the collector really lands them: a fixed fractional offset, 1 min to 1 h, 5 min to 12 h, hourly after. */
function realisticAges(offset: number, first = 2, end = 5760): number[] {
  const ages: number[] = [];
  for (let a = first; a < 60; a += 1) ages.push(a + offset - Math.floor(offset));
  let a = ages[ages.length - 1] + 5;
  for (; a < 720; a += 5) ages.push(a);
  for (; ; a += 60) {
    ages.push(a);
    if (a >= end) break;
  }
  return ages;
}

describe('resample with real fractional capture ages (C1)', () => {
  const offsets = [0.1, 0.33, 0.67, 0.9];
  const build = (offset: number, first = 2, end = 5760) =>
    captures(realisticAges(offset, first, end).map((a) => pt(a, Math.round(a * 3 + 1))), [], T0);
  for (const win of ['6h', '12h', '48h'] as const) {
    for (const o of offsets) {
      it(`${win} keeps 20-26 points at offset ${o}`, () => {
        const r = resample(build(o), win);
        expect(r.length).toBeGreaterThanOrEqual(20);
        expect(r.length).toBeLessThanOrEqual(26);
        r.forEach((c, i) => i === 0 || expect(c.ageMin).toBeGreaterThan(r[i - 1].ageMin));
      });
    }
  }
  it('keeps each point within half a step of its grid age', () => {
    const r = resample(build(0.33), '6h');
    r.slice(1, -1).forEach((c) => expect(Math.abs(c.ageMin - Math.round(c.ageMin / 15) * 15)).toBeLessThanOrEqual(7.5));
  });
});

describe('captures clamp to 96 h (I2/I3)', () => {
  it('places a final capture at 5760.4 at exactly 5760', () => {
    const c = captures([pt(5700.4, 50), pt(5760.4, 60)], [], T0);
    expect(c.map((x) => x.ageMin)).toEqual([5700.4, 5760]);
    expect(c[1].views).toBe(60);
  });
  it('ignores every capture after the 96 h point', () => {
    const c = captures([pt(5640.2, 40), pt(5700.2, 50), pt(5760.2, 60), pt(5820.2, 70), pt(6600.2, 99)], [], T0);
    expect(c.map((x) => x.ageMin)).toEqual([5640.2, 5700.2, 5760]);
  });
  it('96h resample ends at 5760 for a final post, and 48h ends within the hour before 2880', () => {
    const c = captures(realisticAges(0.33).map((a) => pt(a, Math.round(a))), [], T0);
    const r48 = resample(c, '48h');
    expect(r48[r48.length - 1].ageMin).toBeLessThanOrEqual(2880);
    expect(r48[r48.length - 1].ageMin).toBeGreaterThan(2820);
    const r = resample(c, '96h');
    expect(r[r.length - 1].ageMin).toBe(5760);
  });
  it('keeps a capture just before 48 h as is and has no live gap at the end', () => {
    const c = captures([pt(2819.5, 50), pt(2879.5, 60)], [], T0);
    expect(c.map((x) => x.ageMin)).toEqual([2819.5, 2879.5]);
    expect(findGaps(c, 2879.9).filter((g) => g.live)).toEqual([]);
  });
});

describe('splitGap', () => {
  const OFF = 0.33;
  const withSplit = (ageMin: number, split: boolean): Capture => ({ ...cap(ageMin), follower: split ? 10 : null, nonFollower: split ? 90 : null });
  const run = (from: number, to: number, firstSplitAt: number | null) =>
    range(from, to).map((m) => withSplit(m + OFF, firstSplitAt !== null && m + OFF >= firstSplitAt));
  it('is a past gap from posting to the first split when it comes late', () => {
    const caps = run(0, 55, 40.33);
    expect(splitGap(caps, 55.5)).toEqual({ fromMin: 0, toMin: 40.33, live: false });
  });
  it('is null when the first split is within 1.5 min of posting', () => {
    expect(splitGap(run(0, 30, 1.33), 30.5)).toBeNull();
    expect(splitGap(run(0, 30, 0.33), 30.5)).toBeNull();
  });
  it('treats exactly 1.5 min as normal and just over as a gap', () => {
    expect(splitGap([withSplit(1.5, true)], 2)).toBeNull();
    expect(splitGap([withSplit(1.51, true)], 2)).toEqual({ fromMin: 0, toMin: 1.51, live: false });
  });
  it('is a live gap up to now while no capture has a split yet', () => {
    expect(splitGap(run(0, 25, null), 25.4)).toEqual({ fromMin: 0, toMin: 25.4, live: true });
  });
  it('is null in the first 1.5 min even with no split yet', () => {
    expect(splitGap(run(0, 1, null), 1.4)).toBeNull();
  });
  it('is null with no captures', () => {
    expect(splitGap([], 30)).toBeNull();
  });
  it('is a past gap 0 to 60 for a post older than an hour that never got a split', () => {
    expect(splitGap(range(0, 60).map((m) => withSplit(m + OFF, false)), 300)).toEqual({ fromMin: 0, toMin: 60, live: false });
  });
  it('only looks at the first hour: a split after 60 min does not count', () => {
    const caps = [...range(0, 59).map((m) => withSplit(m + OFF, false)), withSplit(75.33, true)];
    expect(splitGap(caps, 80)).toEqual({ fromMin: 0, toMin: 60, live: false });
  });
  it('ends a live gap at 60 when now is exactly an hour in', () => {
    expect(splitGap(run(0, 59, null), 60)).toEqual({ fromMin: 0, toMin: 60, live: true });
  });
});
