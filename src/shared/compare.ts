export const METRIC_KEYS = ['views', 'reach', 'likes', 'comments', 'shares', 'saved', 'follows', 'profileVisits'] as const;
export type MetricKey = (typeof METRIC_KEYS)[number];
export type MetricValues = Record<MetricKey, number | null>;
export interface Comparison { avg: number; deltaPct: number; n: number }

const MIN_MS = 60_000;

/** n = how many non-null previous values were averaged. */
export function compareMetric(value: number | null, previous: (number | null)[]): Comparison | null {
  if (value === null) return null;
  const used = previous.filter((v): v is number => v !== null);
  if (used.length === 0) return null;
  const avg = used.reduce((s, v) => s + v, 0) / used.length;
  if (avg === 0) return null;
  const deltaPct = Math.round((value / avg - 1) * 100) || 0; // `|| 0` turns -0 into 0
  return { avg, deltaPct, n: used.length };
}

/** Index = whole minute 0..uptoMin. Carries the last known views forward; 0 before the first point. */
export function viewsCurve(points: { t: number; views: number | null }[], postedAt: number, uptoMin: number): number[] {
  const known = points
    .filter((p): p is { t: number; views: number } => p.views !== null)
    .sort((a, b) => a.t - b.t);
  const curve: number[] = [];
  let i = 0;
  let last = 0;
  for (let m = 0; m <= uptoMin; m++) {
    const limit = postedAt + m * MIN_MS;
    while (i < known.length && known[i].t <= limit) last = known[i++].views;
    curve.push(last);
  }
  return curve;
}

/** Compares indices 1..n, n = min(a.length, b.length) - 1. null if n < 3 or the denominator is 0. */
export function curveMatch(a: number[], b: number[]): number | null {
  const n = Math.min(a.length, b.length) - 1;
  if (n < 3) return null;
  let diff = 0;
  let max = 0;
  for (let i = 1; i <= n; i++) {
    diff += Math.abs(a[i] - b[i]);
    max += Math.max(a[i], b[i]);
  }
  if (max === 0) return null;
  return 1 - diff / max;
}

/** Candidates must be passed newest first: the first of equally good matches wins, so the most recent post is preferred. */
export function mostSimilar(
  target: number[],
  candidates: { id: string; curve: number[] }[],
): { id: string; match: number } | null {
  let best: { id: string; match: number } | null = null;
  for (const c of candidates) {
    const match = curveMatch(target, c.curve);
    if (match !== null && (best === null || match > best.match)) best = { id: c.id, match };
  }
  return best;
}
