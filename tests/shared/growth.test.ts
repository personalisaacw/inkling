import { describe, expect, it } from 'vitest';
import { addDays, localDate } from '../../src/shared/goal';
import {
  DAY_MS,
  bucketPoints,
  compareToUsual,
  dailyPoints,
  dayRows,
  defaultRange,
  enabledRanges,
  findMoments,
  isGettingStarted,
  postType,
  type HourPoint,
  type PostRef,
  type Snapshot,
} from '../../src/shared/growth';

const HOUR = 3_600_000;
const MIN = 60_000;
const now = Date.UTC(2026, 11, 10, 12, 0, 0);

function hours(from: number, count: number, f: (i: number) => number, rebuilt = false): HourPoint[] {
  return Array.from({ length: count }, (_, i) => ({ hour: from + i * HOUR, followers: f(i), rebuilt }));
}

describe('enabledRanges', () => {
  it('null gives week only', () => expect(enabledRanges(null, now)).toEqual(['week']));
  it('8 days of history', () => expect(enabledRanges(now - 8 * DAY_MS, now)).toEqual(['week', 'all']));
  it('30 days of history', () =>
    expect(enabledRanges(now - 30 * DAY_MS, now)).toEqual(['week', 'month', 'all']));
  it('90 days of history', () =>
    expect(enabledRanges(now - 90 * DAY_MS, now)).toEqual(['week', 'month', '3months', 'all']));
});

describe('defaultRange', () => {
  it('stored but disabled falls to week', () => expect(defaultRange(['week', 'all'], 'month')).toBe('week'));
  it('stored and enabled wins', () => expect(defaultRange(['week', 'month', 'all'], 'all')).toBe('all'));
  it('garbage falls to month', () => expect(defaultRange(['week', 'month'], 'garbage')).toBe('month'));
});

describe('dailyPoints', () => {
  it('one point for the 25h fall-back day in Toronto', () => {
    const start = Date.UTC(2026, 10, 1, 0, 0); // 2026-11-01 00:00 UTC = 31 Oct 20:00 EDT
    const pts = dailyPoints(hours(start, 72, (i) => 100 + i), 'America/Toronto', start + 72 * HOUR);
    expect(pts.filter((p) => p.t >= Date.UTC(2026, 10, 1, 4) && p.t < Date.UTC(2026, 10, 2, 5))).toHaveLength(1);
  });
  it('one point for 2026-11-01 local date', () => {
    const start = Date.UTC(2026, 10, 1, 4, 0); // local midnight EDT
    const hs = hours(start, 25, (i) => 100 + i); // through 2026-11-02 04:00Z = 23:00 EST on the 1st
    const pts = dailyPoints(hs, 'America/Toronto', start + 25 * HOUR);
    expect(pts).toHaveLength(1);
    expect(pts[0].followers).toBe(124);
  });
  it('one point for the 23h spring-forward day', () => {
    const start = Date.UTC(2026, 2, 8, 5, 0); // local midnight EST
    const hs = hours(start, 23, (i) => 100 + i); // through 03-09 04:00Z (exclusive) = 23 hours
    const pts = dailyPoints(hs, 'America/Toronto', start + 23 * HOUR);
    expect(pts).toHaveLength(1);
    expect(pts[0].followers).toBe(122);
  });
  it('recorded wins over rebuilt on the same date', () => {
    const t = Date.UTC(2026, 11, 5, 3);
    const hs: HourPoint[] = [
      { hour: t, followers: 100, rebuilt: false },
      { hour: t + HOUR, followers: 105, rebuilt: true },
    ];
    const pts = dailyPoints(hs, 'UTC', now);
    expect(pts).toEqual([{ t, followers: 100, rebuilt: false }]);
  });
});

describe('bucketPoints', () => {
  const first = now - 400 * DAY_MS;
  it('week returns hourly points only from now - 7d', () => {
    const hs = hours(now - 20 * DAY_MS, 20 * 24 + 1, (i) => i);
    const pts = bucketPoints(hs, 'week', 'UTC', now, now - 20 * DAY_MS);
    expect(pts[0].t).toBe(now - 7 * DAY_MS);
    expect(pts).toHaveLength(7 * 24 + 1);
  });
  it('all over 400 days returns weekly points', () => {
    const hs = hours(first, 400 * 24 + 1, (i) => i);
    const pts = bucketPoints(hs, 'all', 'UTC', now, first);
    expect(pts).toHaveLength(58); // Mon 2025-11-03 .. Mon 2026-12-07 inclusive
    for (let i = 1; i < pts.length - 1; i++) {
      expect(pts[i].t - pts[i - 1].t).toBeGreaterThanOrEqual(6 * DAY_MS);
      expect(pts[i].t - pts[i - 1].t).toBeLessThanOrEqual(8 * DAY_MS);
      expect(localDate(pts[i].t, 'UTC')).toBe(addDays(localDate(pts[i - 1].t, 'UTC'), 7));
    }
  });
  it('month is one daily point per local date from rangeStart', () => {
    const pts = bucketPoints(hours(first, 400 * 24 + 1, (i) => i), 'month', 'UTC', now, first);
    expect(pts).toHaveLength(31);
    expect(localDate(pts[0].t, 'UTC')).toBe('2026-11-10');
    expect(new Set(pts.map((p) => localDate(p.t, 'UTC'))).size).toBe(31);
  });
  it('3months is one daily point per local date from rangeStart', () => {
    const pts = bucketPoints(hours(first, 400 * 24 + 1, (i) => i), '3months', 'UTC', now, first);
    expect(pts).toHaveLength(91);
    expect(localDate(pts[0].t, 'UTC')).toBe('2026-09-11');
    expect(new Set(pts.map((p) => localDate(p.t, 'UTC'))).size).toBe(91);
  });
  it('all within a year is daily', () => {
    const f = now - 100 * DAY_MS;
    const pts = bucketPoints(hours(f, 100 * 24 + 1, (i) => i), 'all', 'UTC', now, f);
    expect(pts.length).toBeGreaterThanOrEqual(100);
  });
  it('last point equals the latest hour', () => {
    const hs = hours(first, 400 * 24 + 1, (i) => i);
    for (const r of ['week', 'month', '3months', 'all'] as const) {
      const pts = bucketPoints(hs, r, 'UTC', now, first);
      expect(pts[pts.length - 1]).toEqual({ t: now, followers: 400 * 24, rebuilt: false });
    }
  });
});

describe('compareToUsual', () => {
  /** Daily points over `days`, whose followers follow the cumulative sum of `weekly` changes per 7-day window (oldest first). */
  function weekly(days: number, perWeek: number[]) {
    // perWeek[w] = change in the w-th window counting back from now (0 = current).
    const pts = [];
    for (let d = days; d >= 0; d--) {
      const t = now - d * DAY_MS;
      let f = 1000;
      for (let w = 0; w < perWeek.length; w++) {
        const wEnd = now - w * 7 * DAY_MS;
        const wStart = wEnd - 7 * DAY_MS;
        if (t >= wEnd) f += perWeek[w];
        else if (t > wStart) f += (perWeek[w] * (t - wStart)) / (7 * DAY_MS);
      }
      pts.push({ t, followers: Math.round(f), rebuilt: false });
    }
    return pts;
  }
  const first28 = now - 28 * DAY_MS;
  it('all returns null', () => expect(compareToUsual([], 'all', now, first28)).toBeNull());
  it('10 days of history is learning', () => {
    const pts = weekly(10, [1]);
    expect(compareToUsual(pts, 'week', now, now - 10 * DAY_MS)).toEqual({ kind: 'learning', have: 10, need: 21 });
  });
  it('more', () => expect(compareToUsual(weekly(28, [9, 3, 4, 5]), 'week', now, first28)).toEqual({ kind: 'more' }));
  it('about', () => expect(compareToUsual(weekly(28, [5, 3, 4, 5]), 'week', now, first28)).toEqual({ kind: 'about' }));
  it('less', () => expect(compareToUsual(weekly(28, [1, 3, 4, 5]), 'week', now, first28)).toEqual({ kind: 'less' }));
  it('median 0, current +1 is about', () =>
    expect(compareToUsual(weekly(28, [1, 0, 0, 0]), 'week', now, first28)).toEqual({ kind: 'about' }));
  it('median 40 current +49 is about', () =>
    expect(compareToUsual(weekly(28, [49, 40, 40, 40]), 'week', now, first28)).toEqual({ kind: 'about' }));
  it('median 40 current +51 is more', () =>
    expect(compareToUsual(weekly(28, [51, 40, 40, 40]), 'week', now, first28)).toEqual({ kind: 'more' }));
  it('two earlier windows uncovered is learning', () => {
    const pts = weekly(28, [9, 3, 4, 5]).filter((p) => p.t >= now - 7 * DAY_MS || p.t <= now - 24 * DAY_MS);
    expect(compareToUsual(pts, 'week', now, first28)).toEqual({ kind: 'learning', have: 20, need: 21 });
  });
});

describe('findMoments', () => {
  const T = Date.UTC(2026, 11, 1, 10, 0);
  const posts = (...ts: number[]): PostRef[] =>
    ts.map((t, i) => ({ id: `p${i}`, postedAt: t, type: 'reel', thumbnailUrl: null }));
  function snaps(from: number, to: number, f: (t: number) => number): Snapshot[] {
    const out: Snapshot[] = [];
    for (let t = from; t <= to; t += 15 * MIN) out.push({ t, followers: f(t) });
    return out;
  }
  const flatThen = (at: number, base: number, jump: number) => (t: number) => (t >= at ? base + jump : base);
  const late = T + 5 * DAY_MS;

  it('single post, +7 over 48h', () => {
    const s = snaps(T - HOUR, late, flatThen(T + 3 * HOUR, 100, 7));
    expect(findMoments(s, posts(T), 0, late)).toEqual([
      { postIds: ['p0'], start: T, end: T + 48 * HOUR, change: 7, inProgress: false },
    ]);
  });
  it('two posts 2 min apart group', () => {
    const s = snaps(T - HOUR + 2 * MIN, late, flatThen(T + 3 * HOUR, 100, 7)); // grid offset so second + 48h is a snapshot
    const m = findMoments(s, posts(T, T + 2 * MIN), 0, late);
    expect(m).toHaveLength(1);
    expect(m[0].postIds).toEqual(['p0', 'p1']);
    expect(m[0].end).toBe(T + 2 * MIN + 48 * HOUR);
  });
  it('no snapshot in [T-30m, T] gives none', () => {
    const s = snaps(T + 15 * MIN, late, flatThen(T + 3 * HOUR, 100, 7));
    expect(findMoments(s, posts(T), 0, late)).toEqual([]);
  });
  it('post 20h old is in progress', () => {
    const n = T + 20 * HOUR;
    const s = snaps(T - HOUR, n, flatThen(T + 3 * HOUR, 100, 4));
    const m = findMoments(s, posts(T), 0, n);
    expect(m).toEqual([{ postIds: ['p0'], start: T, end: n, change: 4, inProgress: true }]);
  });
  it('zero and negative change excluded', () => {
    const flat = snaps(T - HOUR, late, () => 100);
    expect(findMoments(flat, posts(T), 0, late)).toEqual([]);
    const down = snaps(T - HOUR, late, flatThen(T + HOUR, 100, -3));
    expect(findMoments(down, posts(T), 0, late)).toEqual([]);
  });
  it('drops a lower-ranked moment whose window overlaps a larger one', () => {
    const a = T;
    const b = T + 6 * HOUR; // windows overlap
    const c = T + 4 * DAY_MS; // clear
    const end = c + 5 * DAY_MS;
    const s = snaps(T - HOUR, end, (t) => 100 + (t >= a + HOUR ? 3 : 0) + (t >= b + HOUR ? 5 : 0) + (t >= c + HOUR ? 2 : 0));
    const m = findMoments(s, posts(a, b, c), 0, end);
    expect(m.map((x) => x.postIds[0])).toEqual(['p0', 'p2']);
  });
  it('top 3 of five by change', () => {
    const times = [0, 1, 2, 3, 4].map((i) => T + i * 4 * DAY_MS);
    const gains = [5, 9, 2, 7, 1];
    const end = times[4] + 5 * DAY_MS;
    const s = snaps(T - HOUR, end, (t) => {
      let f = 100;
      times.forEach((pt, i) => {
        if (t >= pt + HOUR) f += gains[i];
      });
      return f;
    });
    const m = findMoments(s, posts(...times), 0, end);
    expect(m.map((x) => x.change)).toEqual([9, 7, 5]);
  });
  it('post before from excluded', () => {
    const s = snaps(T - HOUR, late, flatThen(T + 3 * HOUR, 100, 7));
    expect(findMoments(s, posts(T), T + 1, late)).toEqual([]);
  });
});

describe('postType', () => {
  it('maps product types', () => {
    expect(postType('REELS')).toBe('reel');
    expect(postType('STORY')).toBe('story');
    expect(postType('FEED')).toBe('post');
    expect(postType(null)).toBe('post');
  });
});

describe('isGettingStarted', () => {
  it('under 24h', () => expect(isGettingStarted(now - 23 * HOUR, now)).toBe(true));
  it('over 24h', () => expect(isGettingStarted(now - 25 * HOUR, now)).toBe(false));
  it('null', () => expect(isGettingStarted(null, now)).toBe(true));
});

describe('dayRows', () => {
  it('week range over 10 days: newest first, cut by local date, change vs previous day', () => {
    const first = now - 10 * DAY_MS;
    const rows = dayRows(hours(first, 10 * 24 + 1, (i) => i), 'week', 'UTC', now, first);
    expect(rows).toHaveLength(8);
    expect(rows[0]).toEqual({ date: '2026-12-10', followers: 240, change: 13, rebuilt: false });
    expect(rows[rows.length - 1].date).toBe('2026-12-03');
    expect(rows[rows.length - 1].change).toBe(24); // previous day (12-02) exists outside the range
    expect(rows.map((r) => r.date)).toEqual([...rows.map((r) => r.date)].sort().reverse());
  });
  it('oldest row has change null when there is no previous day', () => {
    const first = now - 3 * DAY_MS;
    const rows = dayRows(hours(first, 3 * 24 + 1, (i) => i), 'all', 'UTC', now, first);
    expect(rows[rows.length - 1].change).toBeNull();
    expect(rows[0].change).not.toBeNull();
  });
  it('DST fall-back day in Toronto yields one row', () => {
    const start = Date.UTC(2026, 9, 31, 4, 0);
    const end = start + 72 * HOUR;
    const rows = dayRows(hours(start, 73, (i) => i), 'all', 'America/Toronto', end, start);
    expect(rows.filter((r) => r.date === '2026-11-01')).toHaveLength(1);
    expect(rows.map((r) => r.date)).toEqual(['2026-11-02', '2026-11-01', '2026-10-31']);
  });
});
