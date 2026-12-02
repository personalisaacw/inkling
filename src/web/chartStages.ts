import type { Bucket, MinuteRow } from '../shared/types';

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
  total: number;
  partial: boolean;
  flagged: boolean;
}

/**
 * Snapshot cadence of the collector: every minute for the first hour, every 5 minutes to hour 12, hourly after.
 * A snapshot's whole delta lands in the bucket where it was taken, so a step still in progress is
 * scaled by the time its captured data covers: the snapshots taken in it, plus the gap before its first one.
 */
const cadenceAt = (a: number) => (a < 60 ? 1 : a < 720 ? 5 : 60);
const leadBefore = (a: number) => (a <= 0 ? 0 : a <= 60 ? 1 : a <= 720 ? 5 : 60);

/**
 * `ageMin` is the clock age; `dataAgeMin` is the age of the latest snapshot (null when there is none).
 * Steps are only as complete as the captured data, not the clock.
 */
export function stagePoints(
  stage: Stage,
  data: { minute: MinuteRow[]; fiveMin: Bucket[]; hourly: Bucket[] },
  ageMin: number,
  dataAgeMin: number | null,
): StagePoint[] {
  const { stepMin, windowMin, split } = STAGES[stage];
  if (dataAgeMin === null && data.minute.length + data.fiveMin.length + data.hourly.length === 0) return [];
  const dataAge = Math.min(dataAgeMin ?? ageMin, ageMin);
  // Split stages count whole captured minutes: minute m is captured once a snapshot at or after m exists.
  const covered = split ? Math.min(Math.floor(ageMin), Math.floor(dataAge) + 1, windowMin) : Math.min(dataAge, windowMin);
  const out: StagePoint[] = [];
  for (let from = 0; from < covered; from += stepMin) {
    const to = from + stepMin;
    const end = Math.min(to, covered);
    const partial = end < to;
    let scale = 1;
    if (partial) {
      if (split) scale = stepMin / (end - from);
      else {
        const span = from === 0 ? end : Math.floor((end - from) / cadenceAt(from)) * cadenceAt(from) + leadBefore(from);
        scale = stepMin / span;
      }
    }
    let follower: number | null = null;
    let nonFollower: number | null = null;
    let total = 0;
    let flagged = false;
    if (split) {
      for (const r of data.minute) {
        if (r.minute < from || r.minute >= end) continue;
        if (r.quality !== 'gap') total += r.dViews;
        if (r.quality !== 'ok') flagged = true;
        if (r.estFollower !== null) follower = (follower ?? 0) + r.estFollower;
        if (r.estNonFollower !== null) nonFollower = (nonFollower ?? 0) + r.estNonFollower;
      }
    } else {
      // A snapshot at or before the covered end belongs to the step; one starting exactly at `to` belongs to the next.
      const inStep = (start: number) => start >= from && start < to && start <= covered;
      for (const r of data.minute) if (inStep(r.minute)) total += r.dViews;
      for (const k of [data.fiveMin, data.hourly]) for (const bk of k) if (inStep(bk.start)) total += bk.dViews;
    }
    out.push({
      from,
      to,
      x: (from + to) / 2,
      follower: follower === null ? null : follower * scale,
      nonFollower: nonFollower === null ? null : nonFollower * scale,
      total: total * scale,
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
