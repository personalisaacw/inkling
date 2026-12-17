import type { Capture, ChartView, Gap } from '../../shared/viewsSeries';
import { CAPTURE_END_MIN } from '../../shared/schedule';
import { formatEstimate } from '../format';
import { clockTime } from './splitSource';

export type Readout =
  | { kind: 'idle-all'; views: number; ageMin: number; ratio: number | null }
  | { kind: 'idle-split'; nonFollowerPct: number | null; ageMin: number; follower: string; nonFollower: string }
  | { kind: 'point'; ageMin: number; t: number; views: number; follower: string; nonFollower: string; usual: number | null; note: string | null; showParts: boolean }
  | { kind: 'gap'; fromMin: number; toMin: number; a: number; b: number }
  | { kind: 'split-gap'; fromMin: number; toMin: number };

type UsualAt = (age: number) => number | null;

/** "42 min", "1 h", "6 h 30 min". */
export function formatAge(min: number): string {
  if (min < 60) return `${Math.round(min)} min`;
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return m ? `${h} h ${m} min` : `${h} h`;
}

/**
 * The age a series ended at, for notes. Real final captures land a fraction of a minute past the round mark (2880.6),
 * so floor to whole minutes, and from 12 h to the whole hour; "48 h 1 min" would read as a wrong end.
 */
export function formatEndAge(min: number): string {
  const whole = Math.floor(min);
  return formatAge(whole >= 720 ? Math.floor(whole / 60) * 60 : whole);
}

/** "Tracking ended at 60 h for this post." for a finished post whose line stops before the chart's window (and before 96 h); else null. */
export function endedEarlyNote(ended: boolean, lastAgeMin: number | null, windowMaxMin: number): string | null {
  if (!ended || lastAgeMin === null || lastAgeMin >= CAPTURE_END_MIN || windowMaxMin <= lastAgeMin) return null;
  return `Tracking ended at ${formatEndAge(lastAgeMin)} for this post.`;
}

/** Non-follower share of the estimated split (the two running totals need not add up to the views). */
function splitShare(c: Capture): number | null {
  if (c.follower === null || c.nonFollower === null) return null;
  const sum = c.follower + c.nonFollower;
  return sum <= 0 ? null : Math.round((c.nonFollower / sum) * 100);
}

/** The slot's resting state: the newest plotted capture. The caller passes at least one capture. */
export function idleReadout(view: ChartView, caps: Capture[], usualAt: UsualAt): Readout {
  const last = caps[caps.length - 1];
  if (!last) return { kind: 'idle-all', views: 0, ageMin: 0, ratio: null };
  if (view === 'split') {
    return {
      kind: 'idle-split',
      nonFollowerPct: splitShare(last),
      ageMin: last.ageMin,
      follower: formatEstimate(last.follower),
      nonFollower: formatEstimate(last.nonFollower),
    };
  }
  const usual = usualAt(last.ageMin);
  return { kind: 'idle-all', views: last.views, ageMin: last.ageMin, ratio: usual && usual > 0 ? last.views / usual : null };
}

function projectedNote(at: number | null): string {
  if (at === null) return 'Projected from the latest update';
  return `Projected from the ${clockTime(at)} update`;
}

export function pointReadout(view: ChartView, pt: Capture, usualAt: UsualAt): Readout {
  const hasSplit = pt.follower !== null;
  // The split view always shows the parts (dashes before a split exists); All shows them only when there is a split.
  const showParts = hasSplit || view === 'split';
  let note: string | null = null;
  // "No follower split yet" belongs to the split view; on All, a point without a split just leaves the parts out.
  if (!hasSplit) note = view === 'split' ? (pt.ageMin <= 60 ? 'No follower split yet' : 'No follower split for this stretch') : null;
  else if (pt.projected) note = projectedNote(pt.splitUpdateAt);
  return {
    kind: 'point',
    ageMin: pt.ageMin,
    t: pt.t,
    views: pt.views,
    follower: formatEstimate(pt.follower),
    nonFollower: formatEstimate(pt.nonFollower),
    usual: view === 'all' ? usualAt(pt.ageMin) : null,
    note,
    showParts,
  };
}

/**
 * Snaps to the nearest plotted capture, except strictly inside a past gap, where it returns the gap and its edges,
 * and (split view) inside the late-start split gap, where it returns that gap.
 */
export function nearest(caps: Capture[], ageMin: number, gaps: Gap[], splitGap: Gap | null = null): { cap: Capture } | { gap: Gap; a: Capture; b: Capture } | { split: Gap } {
  for (const gap of gaps) {
    if (gap.live || !(ageMin > gap.fromMin && ageMin < gap.toMin)) continue;
    const a = caps.find((c) => c.ageMin === gap.fromMin);
    const b = caps.find((c) => c.ageMin === gap.toMin);
    if (a && b) return { gap, a, b };
  }
  if (splitGap && ageMin >= splitGap.fromMin && ageMin < splitGap.toMin) return { split: splitGap };
  let best = caps[0];
  for (const c of caps) if (Math.abs(c.ageMin - ageMin) < Math.abs(best.ageMin - ageMin)) best = c;
  return { cap: best };
}
