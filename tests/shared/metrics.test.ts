import { describe, expect, it } from 'vitest';
import { BREAKOUT_MULTIPLIER, bucketSeries, computeBaseline, minuteSeries, traction } from '../../src/shared/metrics';
import type { AccountPoint, MediaPoint, MinuteRow } from '../../src/shared/types';

const MIN = 60_000;
const P = 1_000_000 * MIN;

function mp(t: number, views: number | null, extra: Partial<MediaPoint> = {}): MediaPoint {
  return {
    t, views, reach: views, likes: 0, comments: 0, shares: 0, saved: 0,
    totalInteractions: 0, follows: 0, profileVisits: 0, ...extra,
  };
}
function ap(t: number, f: number, nf: number, windowSince = P): AccountPoint {
  return { t, windowSince, follower: f, nonFollower: nf };
}
function row(minute: number, dViews: number, extra: Partial<MinuteRow> = {}): MinuteRow {
  return {
    minute, dViews, dReach: 0, dInteractions: 0, dSharesSaves: 0,
    estFollower: null, estNonFollower: null, quality: 'ok', ...extra,
  };
}

describe('computeBaseline', () => {
  it('averages per-minute rates over same-window pairs before the post', () => {
    const w = P - 100 * MIN;
    const pts = [ap(P - 30 * MIN, 100, 200, w), ap(P - 25 * MIN, 150, 300, w), ap(P - 20 * MIN, 200, 400, w)];
    expect(computeBaseline(pts, P)).toEqual({ followerPerMin: 10, nonFollowerPerMin: 20 });
  });
  it('ignores pairs across windowSince changes and returns null without pairs', () => {
    const pts = [ap(P - 30 * MIN, 100, 200, 1), ap(P - 25 * MIN, 150, 300, 2)];
    expect(computeBaseline(pts, P)).toBeNull();
    expect(computeBaseline([], P)).toBeNull();
  });
});

describe('minuteSeries', () => {
  const base = { followerPerMin: 5, nonFollowerPerMin: 5 };
  it('follower split math', () => {
    const media = [mp(P + 30_000, 45)];
    const acct = [ap(P - MIN + 10_000, 100, 100), ap(P + 20_000, 130, 170)];
    const r = minuteSeries(P, media, acct, base, null)[0];
    expect(r.dViews).toBe(45);
    expect(r.estFollower).toBeCloseTo(12.5);
    expect(r.estNonFollower).toBeCloseTo(32.5);
    expect(r.quality).toBe('ok');
  });
  it('baseline missing', () => {
    const media = [mp(P + 30_000, 50)];
    const acct = [ap(P - MIN + 10_000, 100, 100), ap(P + 20_000, 130, 170)];
    const r = minuteSeries(P, media, acct, null, null)[0];
    expect(r.estFollower).toBeCloseTo(15);
    expect(r.estNonFollower).toBeCloseTo(35);
    expect(r.quality).toBe('baseline_missing');
  });
  it("windowSince change not at the post breaks delta", () => {
    const media = [mp(P + 30_000, 50)];
    const acct = [ap(P - MIN, 100, 100, P - 1), ap(P + 20_000, 130, 170, P - 1 + 2 * MIN)];
    const r = minuteSeries(P, media, acct, base, null)[0];
    expect(r.estFollower).toBeNull();
    expect(r.quality).toBe('no_account_data');
  });
  it('first point with windowSince === postedAt starts from zero', () => {
    const r = minuteSeries(P, [mp(P + 30_000, 20)], [ap(P + 20_000, 25, 25)], base, null)[0];
    expect(r.estFollower).toBeCloseTo(10);
    expect(r.estNonFollower).toBeCloseTo(10);
  });
  it('est sum zero with views gives no_account_data', () => {
    const acct = [ap(P - MIN, 100, 100), ap(P + 20_000, 102, 102)];
    const r = minuteSeries(P, [mp(P + 30_000, 20)], acct, base, null)[0];
    expect(r.estFollower).toBeNull();
    expect(r.quality).toBe('no_account_data');
  });
  it('gap minute flagged and deltas use last cumulative before', () => {
    const media = [mp(P + 30_000, 10), mp(P + 2 * MIN + 5_000, 40)];
    const rows = minuteSeries(P, media, [], base, null);
    expect(rows).toHaveLength(60);
    expect(rows[1]).toMatchObject({ dViews: 0, quality: 'gap' });
    expect(rows[2].dViews).toBe(30);
  });
  it('overlap flag', () => {
    const media = Array.from({ length: 60 }, (_, i) => mp(P + i * MIN + 1000, (i + 1) * 10));
    const rows = minuteSeries(P, media, [], base, P + 20 * MIN);
    expect(rows[19].quality).not.toBe('overlap');
    for (let i = 20; i < 60; i++) expect(rows[i].quality).toBe('overlap');
  });
  it('first anchored minute uses window restart', () => {
    const media = [mp(P + 30_000, 50)];
    const hourFloor = P - 17 * MIN;
    const acct = [ap(P - MIN + 10_000, 900, 900, hourFloor), ap(P + 30_000, 30, 70, P)];
    const r = minuteSeries(P, media, acct, base, null)[0];
    expect(r.quality).not.toBe('no_account_data');
    expect(r.estFollower).not.toBeNull();
    expect(r.estNonFollower).not.toBeNull();
  });
  it('mismatched windows without a restart at the post stay no_account_data', () => {
    const media = [mp(P + 30_000, 50)];
    const acct = [ap(P - MIN + 10_000, 900, 900, P - 17 * MIN), ap(P + 30_000, 30, 70, P - 5 * MIN)];
    expect(minuteSeries(P, media, acct, base, null)[0].quality).toBe('no_account_data');
  });
});

describe('null and decreasing counters', () => {
  const base = { followerPerMin: 0, nonFollowerPerMin: 0 };
  it('an intermittent null carries the last value: no negative delta, no spike', () => {
    const media = [mp(P + 10_000, 100), mp(P + MIN + 10_000, null), mp(P + 2 * MIN + 10_000, 130)];
    const rows = minuteSeries(P, media, [], base, null);
    expect(rows[0].dViews).toBe(100);
    expect(rows[1].dViews).toBe(0);
    expect(rows[2].dViews).toBe(30);
    expect(rows.every((r) => r.dViews >= 0)).toBe(true);
  });
  it('null shares/saved/interactions carry forward independently', () => {
    const media = [
      mp(P + 10_000, 10, { shares: 4, saved: 6, totalInteractions: 20 }),
      mp(P + MIN + 10_000, 20, { shares: null, saved: 6, totalInteractions: null }),
    ];
    const rows = minuteSeries(P, media, [], base, null);
    expect(rows[1].dSharesSaves).toBe(0);
    expect(rows[1].dInteractions).toBe(0);
  });
  it('a decreasing counter clamps to 0 and does not create a later spike', () => {
    const media = [mp(P + 10_000, 100), mp(P + MIN + 10_000, 90), mp(P + 2 * MIN + 10_000, 100)];
    const rows = minuteSeries(P, media, [], base, null);
    expect(rows.slice(0, 3).map((r) => r.dViews)).toEqual([100, 0, 0]);
  });
  it('nulls before the first value count as 0', () => {
    const media = [mp(P + 10_000, null), mp(P + MIN + 10_000, 40)];
    const rows = minuteSeries(P, media, [], base, null);
    expect(rows[0].dViews).toBe(0);
    expect(rows[1].dViews).toBe(40);
  });
  it('bucketSeries clamps too', () => {
    const media = [mp(P + 10_000, 100), mp(P + 61 * MIN, 80)];
    const b = bucketSeries(P, media, 0, 120, 60);
    expect(b[0].dViews).toBe(100);
    expect(b[1].dViews).toBe(0);
  });
});

describe('bucketSeries', () => {
  it('sums minute deltas into buckets', () => {
    const media = [0, 5, 10, 15].map((m, i) => mp(P + m * MIN, [0, 10, 25, 45][i]));
    const b = bucketSeries(P, media, 0, 20, 5);
    expect(b.map((x) => x.dViews)).toEqual([0, 10, 15, 20]);
    expect(b[1]).toMatchObject({ start: 5, size: 5 });
  });
});

describe('traction', () => {
  it('breakout, ratios and velocity', () => {
    const rows = Array.from({ length: 60 }, (_, i) => row(i, i === 8 ? 25 : 4));
    const t = traction(rows, mp(P, 200, { reach: 150, follows: 2 }));
    expect(t.breakoutMinute).toBe(8);
    expect(t.reachViewRatio).toBeCloseTo(0.75);
    expect(t.velocityPerMin).toBeCloseTo((25 + 4 * 59) / 60);
  });
  it('share and per-100 metrics', () => {
    const rows = [
      row(0, 100, { dSharesSaves: 5, estFollower: 20, estNonFollower: 80 }),
      row(20, 100, { dSharesSaves: 1, estFollower: 50, estNonFollower: 50 }),
    ];
    const t = traction(rows, mp(P, 200, { reach: 100, follows: 4 }));
    expect(t.nonFollowerShare).toBeCloseTo(130 / 200);
    expect(t.sharesSavesPer100Early).toBeCloseTo(5);
    expect(t.sharesSavesPer100Late).toBeCloseTo(1);
    expect(t.followsPer1kNonFollower).toBeCloseTo((4 / 130) * 1000);
  });
  it('breakout ignores gaps', () => {
    const mk = (withBreakout: boolean) =>
      Array.from({ length: 30 }, (_, i) => {
        if (i >= 10 && i <= 12) return row(i, 0, { quality: 'gap' });
        if (i === 13) return row(i, 20);
        if (i === 20 && withBreakout) return row(i, 40);
        return row(i, 5);
      });
    expect(traction(mk(false), null).breakoutMinute).toBeNull();
    expect(traction(mk(true), null).breakoutMinute).toBe(20);
  });
  it('breakout needs history', () => {
    const startup = [row(0, 0), row(1, 120), ...Array.from({ length: 10 }, (_, i) => row(i + 2, 100))];
    expect(traction(startup, null).breakoutMinute).toBeNull();
    const steady = Array.from({ length: 30 }, (_, i) => row(i, i === 12 ? 90 : 20));
    expect(traction(steady, null).breakoutMinute).toBe(12);
  });
  it('detects a gradual ramp but not a 1.4x bump', () => {
    expect(BREAKOUT_MULTIPLIER).toBe(1.5);
    const ramp = [...Array(8).fill(68), 82, 115, 147, 173, 200].map((v, i) => row(i, v));
    expect(traction(ramp, null).breakoutMinute).toBe(9);
    const bump = [...Array(10).fill(20), 28, 28].map((v, i) => row(i, v));
    expect(traction(bump, null).breakoutMinute).toBeNull();
  });
  it('nulls on missing input', () => {
    const t = traction([], null);
    expect(Object.values(t).every((v) => v === null)).toBe(true);
  });
});
