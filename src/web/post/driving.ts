import type { PreviousPost } from '../../shared/api-types';
import type { MediaPoint } from '../../shared/types';
import type { Pace } from '../../shared/usual';
import { formatAge, formatEndAge } from '../charts/readout';
import { formatExact } from '../format';

export type Verdict = 'Higher' | 'Lower';
export interface RatioRow {
  value: number | null;
  verdict: Verdict | null;
}
export interface PaceRowModel {
  value: string;
  verdict: 'Faster' | 'Slower' | null;
  note: string | null;
}

interface Counts {
  views: number | null;
  reach: number | null;
  shares: number | null;
  saved: number | null;
}

const BASELINE_POSTS = 10;
const MIN_BASELINE = 3;

export function medianOf(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/** Higher / Lower against the median of the first 10 non-null earlier values; null with fewer than 3 of them. */
export function verdictFor(mine: number | null, earlier: (number | null)[]): Verdict | null {
  if (mine === null) return null;
  const used = earlier.filter((v): v is number => v !== null).slice(0, BASELINE_POSTS);
  if (used.length < MIN_BASELINE) return null;
  return mine > medianOf(used) ? 'Higher' : 'Lower';
}

function sharesSaves(v: Counts): number | null {
  if (v.views === null || v.views <= 0 || v.shares === null || v.saved === null) return null;
  return ((v.shares + v.saved) / v.views) * 100;
}

function reachPerView(v: Counts): number | null {
  if (v.views === null || v.views <= 0 || v.reach === null) return null;
  return v.reach / v.views;
}

function rowFor(
  latest: MediaPoint,
  previous: PreviousPost[],
  calc: (v: Counts) => number | null,
): RatioRow {
  const mine = calc(latest);
  return { value: mine, verdict: verdictFor(mine, previous.map((p) => calc(p.values))) };
}

/** Shares + saves per 100 views, over the post's life so far, against earlier posts at the same age. */
export function sharesSavesRow(latest: MediaPoint, previous: PreviousPost[]): RatioRow {
  return rowFor(latest, previous, sharesSaves);
}

/** Reach / views, so far, against earlier posts at the same age. */
export function ratioRow(latest: MediaPoint, previous: PreviousPost[]): RatioRow {
  return rowFor(latest, previous, reachPerView);
}

/** Pace display: "1.3×" with Faster / Slower, or the raw gain on a cold start, with "at 96 h" (or the age it ended at) once capture has ended. */
export function paceRow(pace: Pace | null): PaceRowModel {
  if (!pace) return { value: '–', verdict: null, note: null };
  const note = pace.final ? `at ${formatEndAge(pace.atAgeMin)}` : null;
  if (pace.ratio === null) {
    // The span actually covered: a post younger than its stretch has only existed for atAgeMin.
    const span = Math.min(pace.stretchMin, pace.atAgeMin - Math.max(0, pace.atAgeMin - pace.stretchMin));
    return { value: `${formatExact(Math.round(pace.mine))} views in the last ${formatAge(span)}`, verdict: null, note };
  }
  const rounded = Math.round(pace.ratio * 10) / 10;
  return { value: `${rounded.toFixed(1)}×`, verdict: rounded >= 1 ? 'Faster' : 'Slower', note };
}
