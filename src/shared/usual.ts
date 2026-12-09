import type { PostSummary } from './api-types';
import { clampToCaptureEnd } from './captureEnd';
import { CAPTURE_END_MIN } from './schedule';

/** Minimum number of earlier posts needed before "your usual" means anything. */
export const USUAL_MIN = 3;
/** A post counts as "final" for the Posts list once it is this old. */
export const FINAL_AGE_MS = 48 * 3_600_000;

/** views / mean of the non-null previous values. Null if views is null, fewer than 3 valid values, or mean is 0. */
export function usualRatio(
  views: number | null | undefined,
  previousViews: (number | null)[],
): number | null {
  if (views === null || views === undefined) return null;
  const valid = previousViews.filter((v): v is number => v !== null);
  if (valid.length < USUAL_MIN) return null;
  const mean = valid.reduce((a, b) => a + b, 0) / valid.length;
  return mean === 0 ? null : views / mean;
}

export const USUAL_MAX = 10;

interface AgePoint {
  ageMin: number;
  views: number;
}

/** Views at an age, linear between the two captures around it. Null before the first / after the last capture. */
export function viewsAtAge(points: AgePoint[], ageMin: number): number | null {
  if (points.length === 0 || ageMin < points[0].ageMin || ageMin > points[points.length - 1].ageMin) return null;
  for (let i = 0; i < points.length; i++) {
    const b = points[i];
    if (b.ageMin === ageMin) return b.views;
    if (b.ageMin > ageMin) {
      const a = points[i - 1];
      return a.views + ((b.views - a.views) * (ageMin - a.ageMin)) / (b.ageMin - a.ageMin);
    }
  }
  return null;
}

/** Every series has an implicit origin (age 0, 0 views) before its first capture. */
function withOrigin(points: AgePoint[]): AgePoint[] {
  return points.length && points[0].ageMin > 0 ? [{ ageMin: 0, views: 0 }, ...points] : points;
}

/** An earlier post's capture series, clamped to its 48 h point (see clampToCaptureEnd). */
export function clampEarlier(points: AgePoint[]): AgePoint[] {
  return clampToCaptureEnd(points);
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * Median cumulative views per age over the earlier posts that have data at that age (first capture <= age <= last).
 * Every post has an implicit origin (age 0, 0 views), so a post first captured after minute 1 still counts. The curve stops at the first age with fewer than
 * USUAL_MIN posts; the result covers the leading `ages` only. Null if it would be empty.
 */
export function usualCurve(earlier: AgePoint[][], ages: number[]): number[] | null {
  const out: number[] = [];
  for (const a of ages) {
    const vs: number[] = [];
    for (const post of earlier) {
      const v = a === 0 ? 0 : viewsAtAge(withOrigin(post), a);
      if (v !== null) vs.push(v);
    }
    if (vs.length < USUAL_MIN) break;
    out.push(median(vs));
  }
  return out.length ? out : null;
}

export interface Pace {
  ratio: number | null;
  stretchMin: number;
  mine: number;
  usual: number | null;
  atAgeMin: number;
  final: boolean;
}

/** Stretch length by post age: 15 min under 1 h, 1 h from 1 h up to (not including) 12 h, 6 h from 12 h on. */
export function paceStretch(ageMin: number): 15 | 60 | 360 {
  return ageMin < 60 ? 15 : ageMin < 720 ? 60 : 360;
}

/** Views gained between two ages. Every series has an implicit origin (age 0, 0 views) before its first capture. Null past the last capture. */
function gain(points: AgePoint[], from: number, to: number): number | null {
  const pts = withOrigin(points);
  const end = viewsAtAge(pts, to);
  const start = viewsAtAge(pts, from);
  return end === null || start === null ? null : end - start;
}

/** Latest-stretch gain vs the median gain of earlier posts in that stretch. Null when `mine` is empty. */
export function pace(mineRaw: AgePoint[], earlierRaw: AgePoint[][], nowAgeMin: number): Pace | null {
  if (mineRaw.length === 0) return null;
  // Everything is read at or before the 48 h point; a finished or legacy post freezes at exactly 48 h.
  const mine = clampToCaptureEnd(mineRaw);
  const earlier = earlierRaw.map(clampToCaptureEnd);
  const last = mine[mine.length - 1].ageMin;
  const atAgeMin = Math.min(nowAgeMin, last, CAPTURE_END_MIN);
  const stretchMin = paceStretch(atAgeMin);
  const start = Math.max(0, atAgeMin - stretchMin);
  const gained = gain(mine, start, atAgeMin);
  if (gained === null) return null;
  const theirs = earlier.flatMap((p) => {
    const g = gain(p, start, atAgeMin);
    return g === null ? [] : [g];
  });
  const usual = theirs.length < USUAL_MIN ? null : median(theirs);
  return {
    ratio: usual !== null && usual > 0 ? gained / usual : null,
    stretchMin,
    mine: gained,
    usual,
    atAgeMin,
    final: last >= CAPTURE_END_MIN,
  };
}

/** Aligned with posts (newest first). Final ratio for posts aged 48h or more, else null. */
export function finalUsualRatios(posts: PostSummary[], now: number): (number | null)[] {
  return posts.map((p, i) => {
    const views = p.latest?.views ?? null;
    if (now - p.postedAt < FINAL_AGE_MS || views === null) return null;
    return usualRatio(
      views,
      posts.slice(i + 1, i + 16).map((q) => q.latest?.views ?? null),
    );
  });
}

/** Printed form of a ratio, and whether it reads as at-or-above usual. Tone follows the rounded number so colour never contradicts the text. */
export function formatUsual(ratio: number): { text: string; atOrAbove: boolean } {
  const rounded = Number(ratio.toFixed(1));
  return { text: `${rounded.toFixed(1)}×`, atOrAbove: rounded >= 1 };
}
