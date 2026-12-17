import { clampToCaptureEnd } from './captureEnd';
import { CAPTURE_END_MIN, mediaIntervalMinutes } from './schedule';
import type { MediaPoint, MinuteRow, SplitInterval } from './types';

export type WindowKey = '15m' | '1h' | '6h' | '12h' | '48h' | '96h';
export type ChartView = 'all' | 'split';

export const WINDOW_ORDER: WindowKey[] = ['15m', '1h', '6h', '12h', '48h', '96h'];

export const WINDOWS: Record<WindowKey, { maxMin: number; stepMin: number; unlockMin: number; ticks: { at: number; label: string }[] }> = {
  '15m': { maxMin: 15, stepMin: 1, unlockMin: 0, ticks: [{ at: 0, label: '0' }, { at: 5, label: '5m' }, { at: 10, label: '10m' }, { at: 15, label: '15m' }] },
  '1h': { maxMin: 60, stepMin: 3, unlockMin: 15, ticks: [{ at: 0, label: '0' }, { at: 15, label: '15m' }, { at: 30, label: '30m' }, { at: 45, label: '45m' }, { at: 60, label: '1h' }] },
  '6h': { maxMin: 360, stepMin: 15, unlockMin: 60, ticks: [{ at: 0, label: '0' }, { at: 120, label: '2h' }, { at: 240, label: '4h' }, { at: 360, label: '6h' }] },
  '12h': { maxMin: 720, stepMin: 30, unlockMin: 360, ticks: [{ at: 0, label: '0' }, { at: 240, label: '4h' }, { at: 480, label: '8h' }, { at: 720, label: '12h' }] },
  '48h': { maxMin: 2880, stepMin: 120, unlockMin: 720, ticks: [{ at: 0, label: '0' }, { at: 720, label: '12h' }, { at: 1440, label: '24h' }, { at: 2160, label: '36h' }, { at: 2880, label: '48h' }] },
  '96h': { maxMin: 5760, stepMin: 240, unlockMin: 2880, ticks: [{ at: 0, label: '0' }, { at: 1440, label: '24h' }, { at: 2880, label: '48h' }, { at: 4320, label: '72h' }, { at: 5760, label: '96h' }] },
};

/** One cumulative capture. `follower` / `nonFollower` are running sums of the per-minute estimates, so each only grows; their sum can be below `views` when early minutes have no split. */
export interface Capture {
  ageMin: number;
  t: number;
  views: number;
  follower: number | null;
  nonFollower: number | null;
  projected: boolean;
  splitUpdateAt: number | null;
}

const MIN_MS = 60_000;
const SPLIT_MAX_MIN = 60;
const GAP_FACTOR = 1.5;
/** A post normally has its first split within this many minutes of posting; later than that is a gap. */
const FIRST_SPLIT_MAX_AGE_MIN = 1.5;

/** Cumulative captures to the post's 96 h point (later ones are ignored): running-high views, plus follower/non-follower running totals (plain sums of the per-minute estimates, not scaled to the views). Past the first hour the totals keep growing by the `later` interval estimates; a capture whose own interval has no estimate has a null split. */
export function captures(points: MediaPoint[], rows: MinuteRow[], postedAt: number, later: SplitInterval[] = []): Capture[] {
  const sorted = [...points].sort((a, b) => a.t - b.t);
  const rs = [...rows].sort((a, b) => a.minute - b.minute);
  const out: Capture[] = [];
  let high = 0;
  const ls = [...later].sort((a, b) => a.toT - b.toT);
  let ri = 0;
  let li = 0;
  let cf = 0;
  let cn = 0;
  let hasEstimate = false;
  let latest: MinuteRow | null = null;
  for (const p of sorted) {
    if (p.views === null) continue;
    high = Math.max(high, p.views);
    const ageMin = (p.t - postedAt) / MIN_MS;
    const upto = Math.ceil(ageMin);
    while (ri < rs.length && rs[ri].minute < upto) {
      const r = rs[ri++];
      latest = r;
      if (r.estFollower === null && r.estNonFollower === null) continue;
      hasEstimate = true;
      cf += r.estFollower ?? 0;
      cn += r.estNonFollower ?? 0;
    }
    let follower: number | null = null;
    let nonFollower: number | null = null;
    let projected = false;
    let updateAt: number | null = null;
    if (ageMin <= SPLIT_MAX_MIN) {
      projected = latest?.split === 'projected';
      updateAt = projected ? latest!.splitUpdateAt : null;
      if (hasEstimate && cf + cn > 0) {
        follower = cf;
        nonFollower = cn;
      }
    } else {
      let own: SplitInterval | null = null;
      while (li < ls.length && ls[li].toT <= p.t) {
        const iv = ls[li++];
        if (iv.estFollower !== null || iv.estNonFollower !== null) {
          hasEstimate = true;
          cf += iv.estFollower ?? 0;
          cn += iv.estNonFollower ?? 0;
        }
        if (iv.toT === p.t) own = iv;
      }
      if (own && own.estFollower !== null && own.estNonFollower !== null && hasEstimate && cf + cn > 0) {
        follower = cf;
        nonFollower = cn;
        projected = own.split === 'projected';
        updateAt = projected ? own.splitUpdateAt : null;
      }
    }
    out.push({
      ageMin,
      t: p.t,
      views: high,
      follower,
      nonFollower,
      projected,
      splitUpdateAt: updateAt,
    });
  }
  return clampToCaptureEnd(out);
}

export interface Gap {
  fromMin: number;
  toMin: number;
  live: boolean;
}

/** Gaps by the timing rule: interval > 1.5x the expected interval at the later age. A post that `ended` (status complete) has no live gap: its line stops because tracking stopped, not because data is missing. */
export function findGaps(caps: Capture[], nowAgeMin: number, opts?: { ended?: boolean }): Gap[] {
  const gaps: Gap[] = [];
  for (let i = 1; i < caps.length; i++) {
    const m = mediaIntervalMinutes(caps[i].ageMin);
    if (m === null) continue;
    const expected = m === 'final' ? 60 : m;
    if (caps[i].ageMin - caps[i - 1].ageMin > GAP_FACTOR * expected) {
      gaps.push({ fromMin: caps[i - 1].ageMin, toMin: caps[i].ageMin, live: false });
    }
  }
  const last = caps[caps.length - 1];
  if (last && !opts?.ended && last.ageMin < CAPTURE_END_MIN) {
    const expected = mediaIntervalMinutes(last.ageMin);
    if (typeof expected === 'number' && nowAgeMin - last.ageMin > GAP_FACTOR * expected) {
      gaps.push({ fromMin: last.ageMin, toMin: nowAgeMin, live: true });
    }
  }
  return gaps;
}

/**
 * The stretch from posting to the first capture with a follower split, when Meta's counts didn't cover it. Only the first hour counts.
 * Live while the post is still inside that hour with no split yet; past once a split arrived or the hour is over.
 */
export function splitGap(caps: Capture[], nowAgeMin: number): Gap | null {
  const inWindow = caps.filter((c) => c.ageMin <= SPLIT_MAX_MIN);
  const first = inWindow.find((c) => c.follower !== null);
  if (first) return first.ageMin > FIRST_SPLIT_MAX_AGE_MIN ? { fromMin: 0, toMin: first.ageMin, live: false } : null;
  if (caps.length === 0 || nowAgeMin <= FIRST_SPLIT_MAX_AGE_MIN) return null;
  return { fromMin: 0, toMin: Math.min(nowAgeMin, SPLIT_MAX_MIN), live: nowAgeMin <= SPLIT_MAX_MIN };
}

/** One capture per step on the window's grid, plus the newest and the real captures either side of each gap. */
export function resample(caps: Capture[], win: WindowKey): Capture[] {
  if (caps.length === 0) return [];
  const { maxMin, stepMin } = WINDOWS[win];
  const keep = new Set<Capture>();
  const byStep = new Map<number, Capture>();
  for (const c of caps) {
    if (c.ageMin < 0 || c.ageMin > maxMin) continue;
    // The grid step nearest this capture; each step keeps the real capture closest to it (within half a step).
    const r = Math.round(c.ageMin / stepMin) * stepMin;
    if (r > maxMin) continue;
    const prev = byStep.get(r);
    if (!prev || Math.abs(c.ageMin - r) < Math.abs(prev.ageMin - r)) byStep.set(r, c);
  }
  byStep.forEach((c) => keep.add(c));
  const inWindow = caps.filter((c) => c.ageMin <= maxMin);
  if (inWindow.length > 0) keep.add(inWindow[inWindow.length - 1]);
  const newest = caps[caps.length - 1];
  for (const g of findGaps(caps, newest.ageMin)) {
    for (const c of caps) {
      if (c.ageMin <= maxMin && (c.ageMin === g.fromMin || c.ageMin === g.toMin)) keep.add(c);
    }
  }
  return [...keep].sort((a, b) => a.ageMin - b.ageMin);
}

export function unlockedWindows(ageMin: number, _view: ChartView): WindowKey[] {
  return WINDOW_ORDER.filter((k) => ageMin >= WINDOWS[k].unlockMin);
}

/** The smallest window that holds the post's current age. */
export function defaultWindow(ageMin: number): WindowKey {
  return WINDOW_ORDER.find((k) => ageMin < WINDOWS[k].maxMin) ?? '96h';
}
