import { describe, expect, it } from 'vitest';
import { BREAKOUT_MULTIPLIER, bucketSeries, computeBaseline, laterSplit, metaUpdates, minuteSeries, traction, withShares } from '../../src/shared/metrics';
import type { AccountPoint, MediaPoint, MetaUpdate, MinuteRow } from '../../src/shared/types';
import poll from '../fixtures/poll-2026-12-06.json';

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
function nullAp(t: number, windowSince: number): AccountPoint {
  return { t, windowSince, follower: null, nonFollower: null };
}
function row(minute: number, dViews: number, extra: Partial<MinuteRow> = {}): MinuteRow {
  return {
    minute, dViews, dReach: 0, dInteractions: 0, dSharesSaves: 0,
    estFollower: null, estNonFollower: null, quality: 'ok', split: 'none', splitUpdateAt: null, ...extra,
  };
}

describe('metaUpdates', () => {
  const D = 1_800_000 * MIN;
  it('real poll fixture: one update with from = first poll', () => {
    const pts = poll.polls.map((p) => ap(p.t, p.follower, p.nonFollower, poll.windowSince));
    expect(metaUpdates(pts)).toEqual([
      { t: Date.parse('2026-12-06T07:51:46Z'), from: Date.parse('2026-12-06T07:43:46Z'), follower: 4, nonFollower: 77 },
    ]);
  });
  it('a NULL snapshot between equal snapshots gives no update', () => {
    const pts = [ap(MIN, 10, 20, D), nullAp(2 * MIN, D), ap(3 * MIN, 10, 20, D)];
    expect(metaUpdates(pts)).toEqual([]);
  });
  it('a NULL snapshot between different snapshots: from is the first non-null observation', () => {
    const pts = [ap(MIN, 10, 20, D), nullAp(2 * MIN, D), ap(3 * MIN, 12, 25, D)];
    expect(metaUpdates(pts)).toEqual([{ t: 3 * MIN, from: MIN, follower: 2, nonFollower: 5 }]);
  });
  it('from is the t of the previous update', () => {
    const pts = [ap(MIN, 10, 20, D), ap(2 * MIN, 12, 25, D), ap(3 * MIN, 12, 25, D), ap(4 * MIN, 15, 25, D)];
    expect(metaUpdates(pts)).toEqual([
      { t: 2 * MIN, from: MIN, follower: 2, nonFollower: 5 },
      { t: 4 * MIN, from: 2 * MIN, follower: 3, nonFollower: 0 },
    ]);
  });
  it('sorts by t then windowSince', () => {
    const pts = [ap(3 * MIN, 12, 25, D), ap(MIN, 10, 20, D)];
    expect(metaUpdates(pts)).toEqual([{ t: 3 * MIN, from: MIN, follower: 2, nonFollower: 5 }]);
  });
  it('closing and new-day snapshots at the same t merge into one update', () => {
    const t = 10 * MIN;
    const pts = [ap(MIN, 90, 150, D - 1), ap(t, 5, 10, D), ap(t, 100, 200, D - 1)];
    expect(metaUpdates(pts)).toEqual([{ t, from: MIN, follower: 15, nonFollower: 60 }]);
  });
  it('without a closing snapshot the update is the new-day value, from the new midnight', () => {
    const pts = [ap(MIN, 90, 150, D - 1), ap(10 * MIN, 5, 10, D)];
    expect(metaUpdates(pts)).toEqual([{ t: 10 * MIN, from: D, follower: 5, nonFollower: 10 }]);
  });
  it('deltas are clamped at 0', () => {
    const pts = [ap(MIN, 10, 20, D), ap(2 * MIN, 8, 25, D)];
    expect(metaUpdates(pts)).toEqual([{ t: 2 * MIN, from: MIN, follower: 0, nonFollower: 5 }]);
  });
});

describe('computeBaseline and withShares', () => {
  const upd = (t: number, from: number, follower: number, nonFollower: number) => ({ t, from, follower, nonFollower });
  it('baseline averages updates in [P-120, P) over their covered minutes', () => {
    const us = [upd(P - 80 * MIN, P - 100 * MIN, 20, 40), upd(P - 60 * MIN, P - 80 * MIN, 20, 40), upd(P - 121 * MIN, P - 200 * MIN, 999, 999)];
    expect(computeBaseline(us, P)).toEqual({ followerPerMin: 1, nonFollowerPerMin: 2 });
  });
  it('baseline ignores updates at or after the post, and is null without any', () => {
    expect(computeBaseline([upd(P, P - 10 * MIN, 5, 5)], P)).toBeNull();
    expect(computeBaseline([], P)).toBeNull();
  });
  it('share subtracts the baseline over the update range', () => {
    const [u] = withShares([upd(P + 10 * MIN, P, 14, 96)], { followerPerMin: 1, nonFollowerPerMin: 2 }, P);
    expect(u.share).toBeCloseTo(0.95);
  });
  it('over-subtracted update falls back to the raw share', () => {
    const [u] = withShares([upd(P + 10 * MIN, P, 5, 10)], { followerPerMin: 1, nonFollowerPerMin: 2 }, P);
    expect(u.share).toBeCloseTo(10 / 15);
  });
  it('a 0/0 update has no share', () => {
    const [u] = withShares([upd(P + 10 * MIN, P, 0, 0)], { followerPerMin: 1, nonFollowerPerMin: 2 }, P);
    expect(u.share).toBeNull();
  });
  it('no baseline means raw ratio; only updates after the post are kept', () => {
    const out = withShares([upd(P - MIN, P - 5 * MIN, 1, 1), upd(P + MIN, P - MIN, 1, 3)], null, P);
    expect(out).toHaveLength(1);
    expect(out[0].share).toBeCloseTo(0.75);
  });
});

describe('minuteSeries split source', () => {
  const media = Array.from({ length: 60 }, (_, i) => mp(P + i * MIN + 1000, (i + 1) * 10));
  const mu = (from: number, t: number, share: number | null): MetaUpdate => ({
    from: P + from * MIN, t: P + t * MIN, follower: 1, nonFollower: 1, share,
  });
  const u1 = mu(-4, 9, 0.7);
  const u2 = mu(9, 21, 0.88);
  const series = (us: MetaUpdate[], nowMin: number, next: number | null = null) =>
    minuteSeries(P, media, us, null, next === null ? null : P + next * MIN, P + nowMin * MIN);

  it('measured inside an update, projected after the newest one', () => {
    const rows = series([u1, u2], 30);
    for (let m = 0; m <= 8; m++) expect(rows[m]).toMatchObject({ split: 'measured', splitUpdateAt: u1.t });
    for (let m = 9; m <= 20; m++) expect(rows[m]).toMatchObject({ split: 'measured', splitUpdateAt: u2.t });
    for (let m = 21; m <= 29; m++) expect(rows[m]).toMatchObject({ split: 'projected', splitUpdateAt: u2.t });
    expect(rows[0].estNonFollower).toBeCloseTo(7);
    expect(rows[0].estFollower).toBeCloseTo(3);
    expect(rows[9].estNonFollower).toBeCloseTo(8.8);
    expect(rows[25].estNonFollower).toBeCloseTo(8.8);
  });
  it('a new update revises projected minutes to measured', () => {
    const u3 = mu(21, 33, 0.96);
    const rows = series([u1, u2, u3], 40);
    for (let m = 21; m <= 29; m++) expect(rows[m]).toMatchObject({ split: 'measured', splitUpdateAt: u3.t });
    expect(rows[25].estNonFollower).toBeCloseTo(9.6);
  });
  it('a minute starting exactly at u1.t belongs to u2 only', () => {
    const rows = series([u1, u2], 30);
    expect(rows[9].splitUpdateAt).toBe(u2.t);
    expect(rows[8].splitUpdateAt).toBe(u1.t);
  });
  it('none while waiting, unavailable once 30 minutes have passed', () => {
    const early = series([], 10);
    for (let m = 0; m < 10; m++) expect(early[m]).toMatchObject({ split: 'none', splitUpdateAt: null, estFollower: null, estNonFollower: null });
    expect(series([], 90).every((r) => r.split === 'unavailable')).toBe(true);
  });
  it('unavailable 30 minutes after the last update', () => {
    const rows = series([mu(-5, 5, 0.6)], 60);
    expect(rows[34].split).toBe('projected');
    for (let m = 35; m < 60; m++) expect(rows[m]).toMatchObject({ split: 'unavailable', estNonFollower: null });
  });
  it('a zero-delta update proves Meta is alive and keeps the previous share projected', () => {
    const rows = series([u1, u2, mu(21, 33, null)], 60);
    for (let m = 21; m <= 32; m++) expect(rows[m]).toMatchObject({ split: 'projected', splitUpdateAt: u2.t });
    expect(rows[50]).toMatchObject({ split: 'projected', splitUpdateAt: u2.t });
  });
  it('overlap keeps its quality and still carries split', () => {
    const rows = series([u1, u2], 30, 20);
    expect(rows[19].quality).toBe('baseline_missing');
    expect(rows[20]).toMatchObject({ quality: 'overlap', split: 'measured', splitUpdateAt: u2.t });
    expect(rows[25]).toMatchObject({ quality: 'overlap', split: 'projected', splitUpdateAt: u2.t });
  });
  it('gap minutes get no estimate but are labelled by the same rules', () => {
    const rows = minuteSeries(P, [mp(P + 1000, 10)], [u1, u2], null, null, P + 30 * MIN);
    expect(rows[1]).toMatchObject({ quality: 'gap', estNonFollower: null, split: 'measured' });
  });
  it('baseline present keeps quality ok', () => {
    const rows = minuteSeries(P, media, [u1], { followerPerMin: 0, nonFollowerPerMin: 0 }, null, P + 30 * MIN);
    expect(rows[0].quality).toBe('ok');
  });
});

describe('null and decreasing counters', () => {
  const base = { followerPerMin: 0, nonFollowerPerMin: 0 };
  it('an intermittent null carries the last value: no negative delta, no spike', () => {
    const media = [mp(P + 10_000, 100), mp(P + MIN + 10_000, null), mp(P + 2 * MIN + 10_000, 130)];
    const rows = minuteSeries(P, media, [], base, null, P);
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
    const rows = minuteSeries(P, media, [], base, null, P);
    expect(rows[1].dSharesSaves).toBe(0);
    expect(rows[1].dInteractions).toBe(0);
  });
  it('a decreasing counter clamps to 0 and does not create a later spike', () => {
    const media = [mp(P + 10_000, 100), mp(P + MIN + 10_000, 90), mp(P + 2 * MIN + 10_000, 100)];
    const rows = minuteSeries(P, media, [], base, null, P);
    expect(rows.slice(0, 3).map((r) => r.dViews)).toEqual([100, 0, 0]);
  });
  it('nulls before the first value count as 0', () => {
    const media = [mp(P + 10_000, null), mp(P + MIN + 10_000, 40)];
    const rows = minuteSeries(P, media, [], base, null, P);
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
  it('breakout and reach per view', () => {
    const rows = Array.from({ length: 60 }, (_, i) => row(i, i === 8 ? 25 : 4));
    const t = traction(rows, mp(P, 200, { reach: 150, follows: 2 }));
    expect(t.breakoutMinute).toBe(8);
    expect(t.reachViewRatio).toBeCloseTo(0.75);
  });
  it('non-follower share and follows per 1k', () => {
    const rows = [
      row(0, 100, { dSharesSaves: 5, estFollower: 20, estNonFollower: 80 }),
      row(20, 100, { dSharesSaves: 1, estFollower: 50, estNonFollower: 50 }),
    ];
    const t = traction(rows, mp(P, 200, { reach: 100, follows: 4 }));
    expect(t.nonFollowerShare).toBeCloseTo(130 / 200);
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

describe('laterSplit', () => {
  const mu = (fromMin: number, tMin: number, share: number | null): MetaUpdate => ({
    t: P + tMin * MIN, from: P + fromMin * MIN, follower: 0, nonFollower: 0, share,
  });
  const at = (min: number, views: number) => mp(P + min * MIN, views);

  it('measured: one update covering the intervals', () => {
    const out = laterSplit(P, [at(59, 100), at(65, 160), at(70, 200)], [mu(55, 75, 0.75)]);
    expect(out).toHaveLength(2);
    expect(out[0].estFollower).toBeCloseTo(15);
    expect(out[0].estNonFollower).toBeCloseTo(45);
    expect(out[1].estFollower).toBeCloseTo(10);
    expect(out[1].estNonFollower).toBeCloseTo(30);
    expect(out.map((o) => o.split)).toEqual(['measured', 'measured']);
    expect(out[0].fromT).toBe(P + 59 * MIN);
    expect(out[0].toT).toBe(P + 65 * MIN);
  });

  it('weighted: share is the overlap-weighted mean', () => {
    const out = laterSplit(P, [at(60, 0), at(120, 100)], [mu(60, 90, 0.5), mu(90, 120, 1)]);
    expect(out).toHaveLength(1);
    expect(out[0].estNonFollower).toBeCloseTo(75);
    expect(out[0].estFollower).toBeCloseTo(25);
    expect(out[0].splitUpdateAt).toBe(P + 120 * MIN);
  });

  it('rollover: windowSince change mid-interval merges the pre-rollover delta exactly', () => {
    const W1 = P - 500 * MIN;
    const W2 = P + 90 * MIN;
    const raw = metaUpdates([
      ap(P, 0, 0, W1), ap(P + 30 * MIN, 30, 60, W1), ap(P + 60 * MIN, 60, 120, W1),
      ap(P + 90 * MIN, 90, 180, W1), ap(P + 90 * MIN, 20, 5, W2), ap(P + 120 * MIN, 80, 15, W2),
    ]);
    // rollover update: new-window totals (20/5) plus the old window's last delta (30/60)
    expect(raw[2]).toEqual({ t: P + 90 * MIN, from: P + 60 * MIN, follower: 50, nonFollower: 65 });
    expect(raw[3]).toEqual({ t: P + 120 * MIN, from: P + 90 * MIN, follower: 60, nonFollower: 10 });
    const ups = withShares(raw, null, P);
    const media = [60, 70, 80, 90, 100, 110, 120].map((m) => at(m, m * 10));
    const out = laterSplit(P, media, ups);
    expect(out).toHaveLength(6);
    out.forEach((o, i) => {
      const nf = i < 3 ? (100 * 65) / 115 : 100 / 7;
      expect(o.split).toBe('measured');
      expect(o.estNonFollower!).toBeCloseTo(nf, 6);
      expect(o.estFollower!).toBeCloseTo(100 - nf, 6);
    });
  });

  it('hole: updates stop at 90 min, later intervals are unavailable', () => {
    const media = [60, 90, 100, 119, 120, 130, 240, 360].map((m) => at(m, m));
    const out = laterSplit(P, media, [mu(60, 90, 0.5)]);
    for (const o of out) {
      const startMin = (o.fromT - P) / MIN;
      if (startMin >= 120) {
        expect(o.split).toBe('unavailable');
        expect(o.estFollower).toBeNull();
        expect(o.estNonFollower).toBeNull();
        expect(o.splitUpdateAt).toBeNull();
      } else {
        expect(o.split).not.toBe('unavailable');
      }
    }
    expect(out.some((o) => o.split === 'unavailable')).toBe(true);
    expect(out[out.length - 1].toT).toBe(P + 360 * MIN);
  });

  it('projected: just past the last update uses its share', () => {
    const out = laterSplit(P, [at(110, 0), at(115, 50)], [mu(80, 100, 0.4)]);
    expect(out).toHaveLength(1);
    expect(out[0].split).toBe('projected');
    expect(out[0].estNonFollower).toBeCloseTo(20);
    expect(out[0].splitUpdateAt).toBe(P + 100 * MIN);
  });

  it('drop: views revised down run high, never negative', () => {
    const out = laterSplit(P, [at(60, 200), at(65, 180), at(70, 220)], [mu(55, 80, 0.5)]);
    expect(out).toHaveLength(2);
    expect(out[0].estFollower! + out[0].estNonFollower!).toBeCloseTo(0);
    expect(out[1].estFollower! + out[1].estNonFollower!).toBeCloseTo(20);
    for (const o of out) {
      expect(o.estFollower!).toBeGreaterThanOrEqual(0);
      expect(o.estNonFollower!).toBeGreaterThanOrEqual(0);
    }
  });

  it('clamp: stops at the first capture at or after 96 h', () => {
    const out = laterSplit(P, [at(5759, 100), at(5760.4, 110), at(5820, 120)], [mu(5700, 5900, 0.5)]);
    expect(out).toHaveLength(1);
    expect(out[0].toT).toBe(P + 5760.4 * MIN);
  });

  it('first hour only: no intervals', () => {
    expect(laterSplit(P, [at(10, 5), at(30, 9), at(59, 20)], [mu(0, 60, 0.5)])).toEqual([]);
  });
});
