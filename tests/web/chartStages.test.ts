import { describe, expect, it } from 'vitest';
import type { Bucket, MinuteRow } from '../../src/shared/types';
import { bucketSeries, minuteSeries } from '../../src/shared/metrics';
import type { MediaPoint } from '../../src/shared/types';
import { mediaIntervalMinutes } from '../../src/shared/schedule';
import { STAGES, STAGE_ORDER, autoStage, reachedStages, stagePoints, stepLabel, type Stage } from '../../src/web/chartStages';

const m = (minute: number, over: Partial<MinuteRow> = {}): MinuteRow => ({
  minute,
  dViews: 2,
  dReach: 0,
  dInteractions: 0,
  dSharesSaves: 0,
  estFollower: 1,
  estNonFollower: 1,
  quality: 'ok',
  split: 'measured',
  splitUpdateAt: null,
  ...over,
});
const rows = (n: number, over: Partial<MinuteRow> = {}) => Array.from({ length: n }, (_, i) => m(i, over));
const b = (start: number, size: number, dViews: number): Bucket => ({ start, size, dViews, dReach: 0, dInteractions: 0 });
const none = { minute: [], fiveMin: [], hourly: [] };
/** Snapshot ages (mid-minute) for hand-built fixtures: one per minute row. */
const ages = (n: number) => Array.from({ length: n }, (_, i) => i + 0.5);

describe('stage selection', () => {
  it('orders the stages', () => expect(STAGE_ORDER).toEqual(['15m', '1h', '12h', '60h']));
  it('autoStage follows age', () => {
    expect([0, 14.9, 15, 59.9, 60, 719, 720, 5000].map(autoStage)).toEqual(['15m', '15m', '1h', '1h', '12h', '12h', '60h', '60h']);
  });
  it('reachedStages', () => {
    expect(reachedStages(9)).toEqual(['15m']);
    expect(reachedStages(38)).toEqual(['15m', '1h']);
    expect(reachedStages(440)).toEqual(['15m', '1h', '12h']);
    expect(reachedStages(2460)).toEqual(['15m', '1h', '12h', '60h']);
  });
  it('tick labels', () => {
    expect(STAGES['1h'].ticks.map((t) => t.label)).toEqual(['0', '15 min', '30 min', '45 min', '60 min']);
    expect(STAGES['60h'].ticks.map((t) => t.label)).toEqual(['0', '12 h', '24 h', '36 h', '48 h', '60 h']);
  });
});

describe('stagePoints split stages', () => {
  it('1h: 12 points of 5 minutes', () => {
    const pts = stagePoints('1h', { ...none, minute: rows(60) }, 200, ages(60));
    expect(pts).toHaveLength(12);
    expect(pts[0]).toEqual({
      from: 0,
      to: 5,
      x: 2.5,
      follower: 5,
      nonFollower: 5,
      total: 10,
      rawTotal: 10,
      partial: false,
      flagged: false,
      split: 'measured',
      mix: { measured: 5, projected: 0, none: 0, unavailable: 0 },
      splitUpdateAt: null,
    });
    expect(pts[11]).toMatchObject({ from: 55, to: 60, x: 57.5 });
  });
  it('1h: partial last step is scaled', () => {
    const pts = stagePoints('1h', { ...none, minute: rows(38) }, 38.7, ages(38));
    expect(pts).toHaveLength(8);
    const last = pts[7];
    expect(last).toMatchObject({ from: 35, to: 40, x: 37.5, partial: true });
    expect(last.follower).toBeCloseTo(5);
    expect(last.nonFollower).toBeCloseTo(5);
    expect(last.total).toBeCloseTo(10);
  });
  it('1h: a partial step keeps the unscaled rawTotal next to the scaled total', () => {
    // 27 whole minutes captured: step 25-30 holds 2 minutes of 2 views, scaled x2.5.
    const pts = stagePoints('1h', { ...none, minute: rows(27) }, 27.2, ages(27));
    const last = pts[pts.length - 1];
    expect(last).toMatchObject({ from: 25, partial: true });
    expect(last.rawTotal).toBe(4);
    expect(last.total).toBeCloseTo(10);
    expect(pts[0].rawTotal).toBe(10);
    expect(pts[0].total).toBe(10);
  });
  it('15m: whole minutes', () => {
    const pts = stagePoints('15m', { ...none, minute: rows(9) }, 9.5, ages(9));
    expect(pts).toHaveLength(9);
    expect(pts.every((p) => !p.partial && p.total === 2)).toBe(true);
    expect(pts[0].x).toBe(0.5);
  });
  it('15m: capped at the window', () => {
    expect(stagePoints('15m', { ...none, minute: rows(60) }, 300, ages(60))).toHaveLength(15);
  });
  it('null split when no estimates', () => {
    const minute = rows(60).map((r) => (r.minute < 5 ? { ...r, estFollower: null, estNonFollower: null } : r));
    const [first, second] = stagePoints('1h', { ...none, minute }, 200, ages(60));
    expect(first).toMatchObject({ follower: null, nonFollower: null, total: 10 });
    expect(second.follower).toBe(5);
  });
  it('a gap minute flags the step and drops its views', () => {
    const minute = rows(60).map((r) => (r.minute === 2 ? { ...r, quality: 'gap' as const } : r));
    const [first, second] = stagePoints('1h', { ...none, minute }, 200, ages(60));
    expect(first).toMatchObject({ flagged: true, total: 8 });
    expect(second.flagged).toBe(false);
  });
});

describe('stagePoints split source', () => {
  const mixed = (): MinuteRow[] => [
    ...rows(5, { split: 'measured', splitUpdateAt: 111 }),
    ...[5, 6, 7].map((i) => m(i, { split: 'measured', splitUpdateAt: 222 })),
    ...[8, 9].map((i) => m(i, { split: 'projected', splitUpdateAt: 222 })),
  ];
  it('1h: a step with 3 measured and 2 projected minutes is mixed', () => {
    const pts = stagePoints('1h', { ...none, minute: mixed() }, 10, ages(10));
    expect(pts[0].split).toBe('measured');
    expect(pts[0].mix).toEqual({ measured: 5, projected: 0, none: 0, unavailable: 0 });
    expect(pts[0].splitUpdateAt).toBe(111);
    expect(pts[1].split).toBe('mixed');
    expect(pts[1].mix).toEqual({ measured: 3, projected: 2, none: 0, unavailable: 0 });
    expect(pts[1].splitUpdateAt).toBe(222);
  });
  it('15m: each minute carries its own source', () => {
    const pts = stagePoints('15m', { ...none, minute: mixed() }, 10, ages(10));
    expect(pts.map((p) => p.split)).toEqual([...Array(8).fill('measured'), 'projected', 'projected']);
  });
  it('all measured is measured', () => {
    const pts = stagePoints('1h', { ...none, minute: rows(10) }, 10, ages(10));
    expect(pts.map((p) => p.split)).toEqual(['measured', 'measured']);
  });
  it('only minutes the post has reached are counted', () => {
    const minute = [...rows(7), ...[7, 8, 9].map((i) => m(i, { split: 'projected' }))];
    const pts = stagePoints('1h', { ...none, minute }, 7, ages(7));
    expect(pts[1].mix).toEqual({ measured: 2, projected: 0, none: 0, unavailable: 0 });
    expect(pts[1].split).toBe('measured');
  });
});

describe('stagePoints all-views stages', () => {
  const fiveMin = Array.from({ length: 24 }, (_, i) => b(60 + i * 5, 5, 10));
  const data = { minute: rows(60), fiveMin, hourly: [] };
  const snaps = [...ages(60), ...fiveMin.map((x) => x.start + 0.5)];
  it('12h: one point per hour', () => {
    const pts = stagePoints('12h', data, 180, snaps);
    expect(pts.map((p) => p.x)).toEqual([30, 90, 150]);
    expect(pts.map((p) => p.total)).toEqual([120, 120, 120]);
    expect(pts.map((p) => p.partial)).toEqual([false, false, true]);
    expect(pts.every((p) => p.follower === null && p.nonFollower === null)).toBe(true);
  });
  it('12h: partial last step', () => {
    const part = { ...data, fiveMin: fiveMin.filter((x) => x.start <= 150) };
    const pts = stagePoints('12h', part, 150, [...ages(60), ...part.fiveMin.map((x) => x.start + 0.5)]);
    expect(pts).toHaveLength(3);
    expect(pts[2]).toMatchObject({ from: 120, to: 180, partial: true });
    expect(pts[2].total).toBeCloseTo(120);
  });
  it('60h: six-hour steps', () => {
    const hourly = Array.from({ length: 29 }, (_, i) => b(720 + i * 60, 60, 6));
    const pts = stagePoints('60h', { minute: [], fiveMin: [], hourly }, 2460, hourly.map((x) => x.start + 0.5));
    expect(pts).toHaveLength(7);
    expect(pts[2]).toMatchObject({ from: 720, total: 36 });
    expect(pts[6]).toMatchObject({ from: 2160, to: 2520, partial: true });
    expect(pts[6].total).toBeCloseTo(36);
  });
  it('empty data and age 0 give no points', () => {
    for (const s of STAGE_ORDER) expect(stagePoints(s, none, 0, [])).toEqual([]);
  });
});

const MIN = 60_000;
const P = 1_000_000 * MIN;

/** Snapshot ages at the collector's real cadence: a tick every minute at phase f, capturing once the interval for the current age has elapsed. */
function collectorAges(f: number, clock: number): number[] {
  const out: number[] = [];
  let prev: number | null = null;
  for (let a = f; a <= clock; a += 1) {
    const iv = mediaIntervalMinutes(a);
    if (iv === null || iv === 'final') break;
    if (prev === null || a - prev >= iv - 0.25) {
      out.push(a);
      prev = a;
    }
  }
  return out;
}

/** Steady 10 views/min post: cumulative views = 10 x age, run through the same helpers as src/worker/api.ts. */
function build(snapAges: number[], clock: number) {
  const media: MediaPoint[] = snapAges.map((a) => ({
    t: P + a * MIN, views: 10 * a, reach: 0, likes: 0, comments: 0, shares: 0, saved: 0, totalInteractions: 0, follows: 0, profileVisits: 0,
  }));
  const started = (x: { start: number }) => x.start < clock;
  return {
    minute: minuteSeries(P, media, [], null, null, P),
    fiveMin: bucketSeries(P, media, 60, 720, 5).filter(started),
    hourly: bucketSeries(P, media, 720, 3600, 60).filter(started),
  };
}

describe('in-progress steps follow the real snapshot spacing', () => {
  const cases: [Stage, number, number][] = [
    ...[61, 64, 66, 69.9, 119.5, 125].map((c): [Stage, number, number] => ['12h', c, 600]),
    ...[725, 779, 781, 900, 1070].map((c): [Stage, number, number] => ['60h', c, 3600]),
  ];
  for (const f of [0, 0.5]) {
    for (const [stage, clock, truth] of cases) {
      it(`${stage} at clock ${clock}, phase ${f}`, () => {
        const snaps = collectorAges(f, clock);
        const pts = stagePoints(stage, build(snaps, clock), clock, snaps);
        for (const p of pts) expect(p.total).toBeLessThanOrEqual(truth * 1.02);
        const end = pts[pts.length - 1];
        if (end.partial) expect(Math.abs(end.total - truth)).toBeLessThanOrEqual(truth * 0.01);
        else expect(Math.abs(end.total - truth)).toBeLessThanOrEqual(truth * 0.02);
      });
    }
  }
  it('12h: a 5-minute snapshot 2 minutes late', () => {
    const snaps = collectorAges(0, 72).map((a) => (a === 69 ? 71 : a));
    const pts = stagePoints('12h', build(snaps, 72), 72, snaps);
    const end = pts[pts.length - 1];
    expect(end.partial).toBe(true);
    expect(Math.abs(end.total - 600)).toBeLessThanOrEqual(6);
  });
  it('60h: a missed hourly snapshot', () => {
    const snaps = collectorAges(0, 905).filter((a) => a !== 839);
    const pts = stagePoints('60h', build(snaps, 905), 905, snaps);
    const end = pts[pts.length - 1];
    expect(end.partial).toBe(true);
    expect(Math.abs(end.total - 3600)).toBeLessThanOrEqual(36);
  });
  it('1h: minutes without captured data are not counted', () => {
    const snaps = collectorAges(0, 35);
    const pts = stagePoints('1h', build(snaps, 38.7), 38.7, snaps);
    const end = pts[pts.length - 1];
    expect(end).toMatchObject({ from: 35, partial: true });
    expect(Math.abs(end.total - 50)).toBeLessThanOrEqual(1);
  });
  it('no snapshots gives no points, even with minute rows', () => {
    for (const s of STAGE_ORDER) expect(stagePoints(s, { ...none, minute: rows(60) }, 500, [])).toEqual([]);
  });
});

describe('stepLabel', () => {
  it('labels', () => {
    expect(stepLabel('15m', { from: 3, to: 4 })).toBe('Minute 4');
    expect(stepLabel('1h', { from: 10, to: 15 })).toBe('Minutes 10 to 15');
    expect(stepLabel('12h', { from: 120, to: 180 })).toBe('Hour 3');
    expect(stepLabel('60h', { from: 720, to: 1080 })).toBe('Hours 12 to 18');
  });
});
