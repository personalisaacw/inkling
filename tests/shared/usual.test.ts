import { describe, expect, it } from 'vitest';
import { clampEarlier, finalUsualRatios, formatUsual, pace, paceStretch, usualCurve, usualRatio, viewsAtAge } from '../../src/shared/usual';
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

const pts = (...v: [number, number][]) => v.map(([ageMin, views]) => ({ ageMin, views }));
/** A post whose views equal k * age, captured every 10 min up to `to`. */
const lin = (k: number, to = 100) => Array.from({ length: to / 10 }, (_, i) => ({ ageMin: (i + 1) * 10, views: k * (i + 1) * 10 }));

describe('viewsAtAge', () => {
  it('interpolates linearly between the two captures', () => {
    expect(viewsAtAge(pts([10, 100], [20, 200]), 15)).toBeCloseTo(150);
    expect(viewsAtAge(pts([10, 100], [20, 200]), 10)).toBe(100);
    expect(viewsAtAge(pts([10, 100], [20, 200]), 20)).toBe(200);
  });
  it('is null before the first and after the last capture', () => {
    expect(viewsAtAge(pts([10, 100], [20, 200]), 5)).toBeNull();
    expect(viewsAtAge(pts([10, 100], [20, 200]), 25)).toBeNull();
    expect(viewsAtAge([], 5)).toBeNull();
  });
});

describe('usualCurve', () => {
  const ages = [0, 10, 20, 30];
  it('is the median, not the mean', () => {
    const earlier = [1, 1, 1, 1, 10].map((k) => lin(k, 30));
    expect(usualCurve(earlier, ages)).toEqual([0, 10, 20, 30]);
  });
  it('is null with fewer than 3 posts', () => {
    expect(usualCurve([lin(1, 30), lin(2, 30)], ages)).toBeNull();
  });
  it('stops where fewer than 3 posts have data', () => {
    const earlier = [lin(1, 30), lin(2, 20), lin(3, 20), lin(4, 20)];
    expect(usualCurve(earlier, ages)).toEqual([0, 25, 50]);
    expect(usualCurve([lin(1, 30), lin(2, 20), lin(3, 20)], ages)).toEqual([0, 20, 40]);
    expect(usualCurve([lin(1, 30), lin(2, 20), lin(3, 10)], ages)).toEqual([0, 20]);
  });
  it('counts a post whose first capture is after the age, from the age-0 origin', () => {
    const late = [{ ageMin: 20, views: 20 }, { ageMin: 30, views: 30 }];
    expect(usualCurve([lin(1, 30), lin(1, 30), late], ages)).toEqual([0, 10, 20, 30]);
  });
  it('still builds a curve when every earlier post was first captured at 1.5-3 min', () => {
    const slow = (k: number, first: number) => [first, first + 10, first + 20, first + 30, first + 40].map((a) => ({ ageMin: a, views: k * a }));
    const earlier = [slow(1, 1.5), slow(2, 2), slow(3, 2.5), slow(4, 3)];
    const curve = usualCurve(earlier, [0, 1, 2, 3, 10, 20, 30])!;
    expect(curve).toHaveLength(7);
    expect(curve[0]).toBe(0);
    expect(curve[6]).toBeGreaterThan(0);
  });
});

describe('usualCurve clamps earlier posts at 96 h', () => {
  const fin = (k: number, end: number[]) => [...[1, 600, 5700].map((a) => ({ ageMin: a + 0.4, views: k * a })), ...end.map((a) => ({ ageMin: a + 0.4, views: k * a }))];
  it('reaches 5760 when earlier posts end at 5760.x or ran longer', () => {
    const earlier = [fin(1, [5760]), fin(2, [5760, 6000, 7200]), fin(3, [5760])];
    const curve = usualCurve(earlier.map(clampEarlier), [0, 600, 5700, 5760])!;
    expect(curve).toHaveLength(4);
    expect(curve[3]).toBeCloseTo(2 * 5760);
  });
  it('stops at 2880 when the earlier posts are 48 h-era', () => {
    const old = (k: number) => [1, 600, 2820, 2880].map((a) => ({ ageMin: a + 0.4, views: k * a }));
    const curve = usualCurve([1, 2, 3].map((k) => clampEarlier(old(k))), [0, 600, 2820, 2880, 2940, 5760])!;
    expect(curve).toHaveLength(4);
  });
});

describe('paceStretch', () => {
  it('is 15 min under an hour, 60 under 12 h, 360 after', () => {
    expect(paceStretch(7)).toBe(15);
    expect(paceStretch(30)).toBe(15);
    expect(paceStretch(59)).toBe(15);
    expect(paceStretch(60)).toBe(60);
    expect(paceStretch(700)).toBe(60);
    expect(paceStretch(720)).toBe(360);
    expect(paceStretch(1000)).toBe(360);
  });
});

describe('pace', () => {
  const earlier = [1, 2, 3].map((k) => lin(k, 100));
  it('compares the last 15 min at age 30', () => {
    const mine = lin(4, 30);
    const p = pace(mine, earlier, 30)!;
    expect(p.stretchMin).toBe(15);
    expect(p.mine).toBeCloseTo(60);
    expect(p.usual).toBeCloseTo(30);
    expect(p.ratio).toBeCloseTo(2);
    expect(p.atAgeMin).toBe(30);
    expect(p.final).toBe(false);
  });
  it('runs from 0 when younger than the stretch', () => {
    const early = [1, 2, 3].map((k) => pts([1, k], [100, 100 * k]));
    const p = pace(pts([5, 20], [7, 28]), early, 7)!;
    expect(p.stretchMin).toBe(15);
    expect(p.mine).toBeCloseTo(28);
    expect(p.usual).toBeCloseTo(14);
    expect(p.ratio).toBeCloseTo(2);
  });
  it('interpolates from the age-0 origin when the first capture is after the stretch start', () => {
    const e = [1, 2, 3].map((k) => pts([1, k], [100, 100 * k]));
    const p = pace(pts([8, 80], [20, 200]), e, 20)!;
    expect(p.stretchMin).toBe(15);
    expect(p.mine).toBeCloseTo(150);
  });
  it('uses 60 min at age 700 and 360 at age 1000', () => {
    const long = (k: number) => pts([1, k], [700, 700 * k], [1000, 1000 * k]);
    const e = [1, 2, 3].map(long);
    expect(pace(long(4), e, 700)!.stretchMin).toBe(60);
    const p = pace(long(4), e, 1000)!;
    expect(p.stretchMin).toBe(360);
    expect(p.mine).toBeCloseTo(360 * 4);
    expect(p.usual).toBeCloseTo(360 * 2);
  });
  it('freezes at 5760 once 96 h are in', () => {
    const p = pace(pts([5000, 100], [5760, 900]), [], 7000)!;
    expect(p.final).toBe(true);
    expect(p.atAgeMin).toBe(5760);
  });
  it('a post whose last capture is 2880 is final only when it has ended', () => {
    const mine = pts([2000, 100], [2880, 900]);
    const done = pace(mine, [], 4000, { ended: true })!;
    expect(done.final).toBe(true);
    expect(done.atAgeMin).toBe(2880);
    const live = pace(mine, [], 2880)!;
    expect(live.final).toBe(false);
    expect(live.atAgeMin).toBe(2880);
  });
  it('freezes an ended 48 h-era post at its last capture with a ratio when earlier posts finished the same way', () => {
    const fin = (k: number) => pts([2.2, 2 * k], [2400.4, 2400 * k], [2520.4, 2520 * k], [2880.4, 2880 * k]);
    const e = [1, 2, 3].map(fin);
    const p = pace(fin(4), e, 3000, { ended: true })!;
    expect(p.final).toBe(true);
    expect(p.atAgeMin).toBeCloseTo(2880.4);
    expect(p.stretchMin).toBe(360);
    expect(p.mine).toBeCloseTo(360 * 4, -1);
    expect(p.ratio).not.toBeNull();
    expect(p.ratio!).toBeCloseTo(2, 0);
  });
  describe('earlier posts ending at slightly different ages', () => {
    const fin = (k: number, end: number) => pts([2.2, 2 * k], [2520.4, 2520 * k], [end, end * k]);
    it('a final post reads each earlier post at its own end', () => {
      const e = [fin(1, 2880.1), fin(2, 2880.3), fin(3, 2880.4)];
      const p = pace(fin(4, 2880.4), e, 3000, { ended: true })!;
      // Each series is read from the 2520.4 capture (2520 * k views) to its own last capture (end * k).
      const theirs = [1, 2, 3].map((k, i) => k * ([2880.1, 2880.3, 2880.4][i] - 2520)).sort((a, b) => a - b);
      expect(p.usual).toBeCloseTo(theirs[1]);
      expect(p.ratio).not.toBeNull();
      expect(p.ratio!).toBeCloseTo(p.mine / theirs[1]);
    });
    it('excludes an earlier post that ended 2 h short of a final one', () => {
      const e = [fin(1, 2880.1), fin(2, 2880.3), fin(3, 2760)];
      const p = pace(fin(4, 2880.4), e, 3000, { ended: true })!;
      expect(p.usual).toBeNull();
      expect(p.ratio).toBeNull();
    });
    it('keeps the strict rule for a post that is still tracking', () => {
      const e = [fin(1, 2880.1), fin(2, 2880.3), fin(3, 2880.4)];
      const p = pace(fin(4, 2880.4), e, 2880.4)!;
      expect(p.final).toBe(false);
      expect(p.usual).toBeNull();
      expect(p.ratio).toBeNull();
    });
  });
  it('freezes a legacy post captured to 3600 at 3600 when it has ended', () => {
    const legacy = (k: number) => [...pts([1, k], [2520, 2520 * k], [2880, 2880 * k]), { ageMin: 3240, views: 3240 * k }, { ageMin: 3600, views: 3600 * k }];
    const e = [1, 2, 3].map(legacy);
    const p = pace(legacy(4), e, 3600, { ended: true })!;
    expect(p.atAgeMin).toBe(3600);
    expect(p.final).toBe(true);
    expect(p.mine).toBeCloseTo(360 * 4);
    expect(p.ratio).toBeCloseTo(2);
  });
  it('uses the last capture as now during a live gap', () => {
    expect(pace(lin(1, 30), earlier, 90)!.atAgeMin).toBe(30);
  });
  it('has no verdict with fewer than 3 earlier posts reaching the stretch end', () => {
    const p = pace(lin(4, 30), [lin(1, 100), lin(2, 100), lin(3, 20)], 30)!;
    expect(p.ratio).toBeNull();
    expect(p.usual).toBeNull();
    expect(p.mine).toBeCloseTo(60);
  });
  it('is null without captures and has a null ratio when the usual gain is 0', () => {
    expect(pace([], earlier, 30)).toBeNull();
    const flat = [0, 0, 0].map(() => lin(0, 100));
    expect(pace(lin(4, 30), flat, 30)!.ratio).toBeNull();
  });
});

describe('finalUsualRatios', () => {
  const H = 3_600_000;
  const END_MS = 96 * H;
  const now = 1_000 * END_MS;
  /** A post of `ageMs` whose last capture is at `lastMin` (default: its own age, capped at 96 h). */
  const post = (i: number, ageMs: number, views: number | null, opts: { status?: 'tracking' | 'complete'; lastMin?: number } = {}): PostSummary => {
    const postedAt = now - ageMs;
    const lastMin = opts.lastMin ?? Math.min(ageMs, END_MS) / 60_000;
    return {
      id: `p${i}`,
      caption: null,
      permalink: null,
      thumbnailUrl: null,
      mediaProductType: null,
      postedAt,
      status: opts.status ?? 'complete',
      captureCount: 1,
      gapCount: 0,
      latest: views === null ? null : ({ views, t: postedAt + lastMin * 60_000 } as PostSummary['latest']),
    };
  };
  it('a 96 h post is compared with earlier posts that also ran to 96 h', () => {
    const posts = [post(0, 100 * H, 200), post(1, 200 * H, 100), post(2, 300 * H, 100), post(3, 400 * H, 100)];
    expect(finalUsualRatios(posts, now)[0]).toBeCloseTo(2);
  });
  it('is null when the earlier posts ended at 48 h and this one ran to 96 h', () => {
    const old = (i: number) => post(i, (100 + i * 100) * H, 100, { lastMin: 2880 });
    const posts = [post(0, 100 * H, 200), old(1), old(2), old(3)];
    expect(finalUsualRatios(posts, now)[0]).toBeNull();
  });
  it('a complete 48 h-era post is compared with other 48 h-era posts', () => {
    const old = (i: number) => post(i, (100 + i * 100) * H, 100, { lastMin: 2880 });
    const posts = [old(0), old(1), old(2), old(3)];
    posts[0] = post(0, 100 * H, 200, { lastMin: 2880 });
    expect(finalUsualRatios(posts, now)[0]).toBeCloseTo(2);
  });
  it('a post still tracking at 50 h has no ratio, and a 96 h-old post counts even if still marked tracking', () => {
    const rest = [1, 2, 3].map((i) => post(i, (100 + i * 100) * H, 100));
    expect(finalUsualRatios([post(0, 50 * H, 999, { status: 'tracking' }), ...rest], now)[0]).toBeNull();
    expect(finalUsualRatios([post(0, 97 * H, 200, { status: 'tracking' }), ...rest], now)[0]).toBeCloseTo(2);
  });
  it('earlier posts without views do not count', () => {
    const posts = [post(0, 100 * H, 200), post(1, 200 * H, 100), post(2, 300 * H, 100), post(3, 400 * H, null)];
    expect(finalUsualRatios(posts, now)[0]).toBeNull();
  });
});

describe('formatUsual', () => {
  it('takes the tone from the rounded value', () => {
    expect(formatUsual(0.96)).toEqual({ text: '1.0×', atOrAbove: true });
    expect(formatUsual(0.94)).toEqual({ text: '0.9×', atOrAbove: false });
    expect(formatUsual(1.234)).toEqual({ text: '1.2×', atOrAbove: true });
  });
});
