import type { Bucket, MinuteRow, SplitSource } from '../shared/types';

export type Stage = '15m' | '1h' | '12h' | '60h';
export const STAGE_ORDER: Stage[] = ['15m', '1h', '12h', '60h'];

const tick = (windowMin: number, labels: string[]) => labels.map((label, i) => ({ at: (i / (labels.length - 1)) * windowMin, label }));

export const STAGES: Record<Stage, { stepMin: number; windowMin: number; split: boolean; ticks: { at: number; label: string }[] }> = {
  '15m': { stepMin: 1, windowMin: 15, split: true, ticks: tick(15, ['0', '5 min', '10 min', '15 min']) },
  '1h': { stepMin: 5, windowMin: 60, split: true, ticks: tick(60, ['0', '15 min', '30 min', '45 min', '60 min']) },
  '12h': { stepMin: 60, windowMin: 720, split: false, ticks: tick(720, ['0', '3 h', '6 h', '9 h', '12 h']) },
  '60h': { stepMin: 360, windowMin: 3600, split: false, ticks: tick(3600, ['0', '12 h', '24 h', '36 h', '48 h', '60 h']) },
};

/** Age (minutes) at which each stage becomes available. */
const REACHED_AT: Record<Stage, number> = { '15m': 0, '1h': 15, '12h': 60, '60h': 720 };

export function autoStage(ageMin: number): Stage {
  if (ageMin < 15) return '15m';
  if (ageMin < 60) return '1h';
  if (ageMin < 720) return '12h';
  return '60h';
}

export function reachedStages(ageMin: number): Stage[] {
  return STAGE_ORDER.filter((s) => ageMin >= REACHED_AT[s]);
}

export interface StagePoint {
  from: number;
  to: number;
  x: number;
  follower: number | null;
  nonFollower: number | null;
  /** Plotted views: scaled up to a full step when the step is still in progress. */
  total: number;
  /** The step's real views, never scaled. */
  rawTotal: number;
  partial: boolean;
  flagged: boolean;
  /** Split source of the minutes in the step; 'mixed' when they differ. All-views stages report 'measured'. */
  split: SplitSource | 'mixed';
  mix: { measured: number; projected: number; none: number; unavailable: number };
  /** `splitUpdateAt` of the first minute in the step. */
  splitUpdateAt: number | null;
}

/**
 * `ageMin` is the clock age; `snapshotAges` are the ages (minutes since posting) of every snapshot, ascending.
 *
 * A snapshot's whole delta lands in the minute or bucket it was taken in (see `mediaDeltas` in shared/metrics.ts:
 * minute floor(age)), and reaches back to the previous snapshot. So a step still in progress covers the time from
 * the latest snapshot of an earlier step (0 if none) to the latest snapshot, and is scaled by that, not by the clock.
 */
export function stagePoints(
  stage: Stage,
  data: { minute: MinuteRow[]; fiveMin: Bucket[]; hourly: Bucket[] },
  ageMin: number,
  snapshotAges: number[],
): StagePoint[] {
  const { stepMin, windowMin, split } = STAGES[stage];
  if (snapshotAges.length === 0) return [];
  const dataAge = snapshotAges[snapshotAges.length - 1];
  // Split stages count whole captured minutes: minute m is captured once a snapshot at or after m exists.
  const covered = split ? Math.min(Math.floor(ageMin), Math.floor(dataAge) + 1, windowMin) : Math.min(dataAge, windowMin);
  const out: StagePoint[] = [];
  for (let from = 0; from < covered; from += stepMin) {
    const to = from + stepMin;
    const end = Math.min(to, covered);
    const partial = split ? end < to : dataAge < to;
    let scale = 1;
    if (partial) {
      if (split) scale = stepMin / (end - from);
      else {
        const inStep = snapshotAges.some((a) => Math.floor(a) >= from && Math.floor(a) < to);
        if (!inStep) continue;
        const before = snapshotAges.filter((a) => Math.floor(a) < from);
        const prev = before.length ? before[before.length - 1] : 0;
        if (dataAge - prev <= 0) continue;
        scale = stepMin / (dataAge - prev);
      }
    }
    let follower: number | null = null;
    let nonFollower: number | null = null;
    let total = 0;
    let flagged = false;
    const mix = { measured: 0, projected: 0, none: 0, unavailable: 0 };
    let splitUpdateAt: number | null = null;
    let firstMinute = true;
    if (split) {
      for (const r of data.minute) {
        if (r.minute < from || r.minute >= end) continue;
        if (r.quality !== 'gap') total += r.dViews;
        if (r.quality !== 'ok') flagged = true;
        mix[r.split] += 1;
        if (firstMinute) splitUpdateAt = r.splitUpdateAt;
        firstMinute = false;
        if (r.estFollower !== null) follower = (follower ?? 0) + r.estFollower;
        if (r.estNonFollower !== null) nonFollower = (nonFollower ?? 0) + r.estNonFollower;
      }
    } else {
      const inRange = (start: number) => start >= from && start < to;
      for (const r of data.minute) if (inRange(r.minute)) total += r.dViews;
      for (const k of [data.fiveMin, data.hourly]) for (const bk of k) if (inRange(bk.start)) total += bk.dViews;
    }
    const kinds = (Object.keys(mix) as SplitSource[]).filter((k) => mix[k] > 0);
    out.push({
      split: kinds.length === 0 ? 'measured' : kinds.length === 1 ? kinds[0] : 'mixed',
      mix,
      splitUpdateAt,
      from,
      to,
      x: (from + to) / 2,
      follower: follower === null ? null : follower * scale,
      nonFollower: nonFollower === null ? null : nonFollower * scale,
      total: total * scale,
      rawTotal: total,
      partial,
      flagged,
    });
  }
  return out;
}

export function stepLabel(stage: Stage, p: { from: number; to: number }): string {
  switch (stage) {
    case '15m':
      return `Minute ${p.from + 1}`;
    case '1h':
      return `Minutes ${p.from} to ${p.to}`;
    case '12h':
      return `Hour ${p.from / 60 + 1}`;
    case '60h':
      return `Hours ${p.from / 60} to ${p.to / 60}`;
  }
}
