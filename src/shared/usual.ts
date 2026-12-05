import type { PostSummary } from './api-types';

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

/** Element-wise mean of equal-length curves. Null if fewer than 3 curves. */
export function meanCurve(curves: number[][]): number[] | null {
  if (curves.length < USUAL_MIN) return null;
  const len = curves[0].length;
  const out: number[] = [];
  for (let i = 0; i < len; i++) out.push(curves.reduce((a, c) => a + c[i], 0) / curves.length);
  return out;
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
