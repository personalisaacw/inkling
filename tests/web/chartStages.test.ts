import { describe, expect, it } from 'vitest';
import type { Bucket, MinuteRow } from '../../src/shared/types';
import { bucketSeries, minuteSeries } from '../../src/shared/metrics';
import type { MediaPoint } from '../../src/shared/types';
import { STAGES, STAGE_ORDER, autoStage, reachedStages, stagePoints, stepLabel } from '../../src/web/chartStages';

const m = (minute: number, over: Partial<MinuteRow> = {}): MinuteRow => ({
  minute,
  dViews: 2,
  dReach: 0,
  dInteractions: 0,
  dSharesSaves: 0,
  estFollower: 1,
  estNonFollower: 1,
  quality: 'ok',
  ...over,
});
const rows = (n: number, over: Partial<MinuteRow> = {}) => Array.from({ length: n }, (_, i) => m(i, over));
const b = (start: number, size: number, dViews: number): Bucket => ({ start, size, dViews, dReach: 0, dInteractions: 0 });
const none = { minute: [], fiveMin: [], hourly: [] };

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
    const pts = stagePoints('1h', { ...none, minute: rows(60) }, 200, 200);
    expect(pts).toHaveLength(12);
    expect(pts[0]).toEqual({ from: 0, to: 5, x: 2.5, follower: 5, nonFollower: 5, total: 10, partial: false, flagged: false });
    expect(pts[11]).toMatchObject({ from: 55, to: 60, x: 57.5 });
  });
  it('1h: partial last step is scaled', () => {
    const pts = stagePoints('1h', { ...none, minute: rows(38) }, 38.7, 38.7);
    expect(pts).toHaveLength(8);
    const last = pts[7];
    expect(last).toMatchObject({ from: 35, to: 40, x: 37.5, partial: true });
    expect(last.follower).toBeCloseTo(5);
    expect(last.nonFollower).toBeCloseTo(5);
    expect(last.total).toBeCloseTo(10);
  });
  it('15m: whole minutes', () => {
    const pts = stagePoints('15m', { ...none, minute: rows(9) }, 9.5, 9.5);
    expect(pts).toHaveLength(9);
    expect(pts.every((p) => !p.partial && p.total === 2)).toBe(true);
    expect(pts[0].x).toBe(0.5);
  });
  it('15m: capped at the window', () => {
    expect(stagePoints('15m', { ...none, minute: rows(60) }, 300, 300)).toHaveLength(15);
  });
  it('null split when no estimates', () => {
    const minute = rows(60).map((r) => (r.minute < 5 ? { ...r, estFollower: null, estNonFollower: null } : r));
    const [first, second] = stagePoints('1h', { ...none, minute }, 200, 200);
    expect(first).toMatchObject({ follower: null, nonFollower: null, total: 10 });
    expect(second.follower).toBe(5);
  });
  it('a gap minute flags the step and drops its views', () => {
    const minute = rows(60).map((r) => (r.minute === 2 ? { ...r, quality: 'gap' as const } : r));
    const [first, second] = stagePoints('1h', { ...none, minute }, 200, 200);
    expect(first).toMatchObject({ flagged: true, total: 8 });
    expect(second.flagged).toBe(false);
  });
});

describe('stagePoints all-views stages', () => {
  const fiveMin = Array.from({ length: 24 }, (_, i) => b(60 + i * 5, 5, 10));
  const data = { minute: rows(60), fiveMin, hourly: [] };
  it('12h: one point per hour', () => {
    const pts = stagePoints('12h', data, 180, 180);
    expect(pts.map((p) => p.x)).toEqual([30, 90, 150]);
    expect(pts.map((p) => p.total)).toEqual([120, 120, 120]);
    expect(pts.every((p) => p.follower === null && p.nonFollower === null && !p.partial)).toBe(true);
  });
  it('12h: partial last step', () => {
    const pts = stagePoints('12h', data, 150, 150);
    expect(pts).toHaveLength(3);
    expect(pts[2]).toMatchObject({ from: 120, to: 180, partial: true });
    expect(pts[2].total).toBeCloseTo(120);
  });
  it('60h: six-hour steps', () => {
    const hourly = Array.from({ length: 29 }, (_, i) => b(720 + i * 60, 60, 6));
    const pts = stagePoints('60h', { minute: [], fiveMin: [], hourly }, 2460, 2400);
    expect(pts).toHaveLength(7);
    expect(pts[2]).toMatchObject({ from: 720, total: 36 });
    expect(pts[6]).toMatchObject({ from: 2160, to: 2520, partial: true });
    expect(pts[6].total).toBeCloseTo(36);
  });
  it('empty data and age 0 give no points', () => {
    for (const s of STAGE_ORDER) expect(stagePoints(s, none, 0, null)).toEqual([]);
  });
});

const MIN = 60_000;
const P = 1_000_000 * MIN;
/** Steady 10 views/min post, snapshotted at the collector's cadence (every minute to 60, every 5 min to 720, hourly after) up to `lastSnap`. */
function steady(lastSnap: number, offset = 0) {
  const times: number[] = [];
  for (let t = 0; t < 60; t += 1) times.push(t);
  for (let t = 60; t < 720; t += 5) times.push(t);
  for (let t = 720; t <= 3600; t += 60) times.push(t);
  const media: MediaPoint[] = times
    .filter((t) => t <= lastSnap)
    .map((t) => ({ t: P + (t + offset) * MIN, views: 10 * (t + offset + 1), reach: 0, likes: 0, comments: 0, shares: 0, saved: 0, totalInteractions: 0, follows: 0, profileVisits: 0 }));
  return {
    minute: minuteSeries(P, media, [], null, null),
    fiveMin: bucketSeries(P, media, 60, 720, 5),
    hourly: bucketSeries(P, media, 720, 3600, 60),
  };
}

describe('in-progress steps are scaled by captured data, not the clock', () => {
  it('12h: clock 64, latest snapshot at 60: no partial hour 2, hour 1 is whole', () => {
    const pts = stagePoints('12h', steady(60), 64, 60);
    expect(pts).toHaveLength(1);
    expect(pts[0]).toMatchObject({ from: 0, partial: false });
    expect(Math.abs(pts[0].total - 600)).toBeLessThanOrEqual(1);
  });
  it('12h: clock 69.9, latest snapshot at 65: hour 2 is partial and about 600', () => {
    const pts = stagePoints('12h', steady(65), 69.9, 65);
    expect(pts).toHaveLength(2);
    expect(pts[1]).toMatchObject({ from: 60, partial: true });
    expect(Math.abs(pts[1].total - 600)).toBeLessThanOrEqual(1);
  });
  it('12h: a later hour is also steady', () => {
    const pts = stagePoints('12h', steady(125), 129, 125);
    expect(pts[2]).toMatchObject({ from: 120, partial: true });
    expect(Math.abs(pts[2].total - 600)).toBeLessThanOrEqual(1);
  });
  it('60h: clock 779, latest snapshot at 720: no partial step at 720', () => {
    const pts = stagePoints('60h', steady(720), 779, 720);
    expect(pts.some((p) => p.from === 720)).toBe(false);
  });
  it('60h: clock 781, latest snapshot at 780: step at 720 is partial and about 3600', () => {
    const pts = stagePoints('60h', steady(780), 781, 780);
    const last = pts.find((p) => p.from === 720)!;
    expect(last.partial).toBe(true);
    expect(Math.abs(last.total - 3600)).toBeLessThanOrEqual(1);
  });
  it('1h: minutes without captured data are not counted', () => {
    const pts = stagePoints('1h', steady(35), 38.7, 35);
    const last = pts[pts.length - 1];
    expect(last).toMatchObject({ from: 35, partial: true });
    expect(Math.abs(last.total - 50)).toBeLessThanOrEqual(1);
  });
  it('null data age with no data gives no points', () => {
    for (const s of STAGE_ORDER) expect(stagePoints(s, none, 500, null)).toEqual([]);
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
