// DEMO ONLY (spike): synthesizes per-post watch and spread numbers from a hash of the post id plus its captured values.
import type { PostInsight } from './api-types';

export interface InsightInput {
  id: string;
  isReel: boolean;
  views: number | null;
  reach: number | null;
  shares: number | null;
  totalInteractions: number | null;
  /** Share of views from non-followers (0 to 1), when known. */
  nonFollowerShare: number | null;
  /** Minutes between posting and the latest capture. */
  ageMin: number;
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
/** Deterministic value in [lo, hi) for (id, salt). */
function rnd(id: string, salt: string, lo: number, hi: number): number {
  const h = hash(`${id}:${salt}`);
  return lo + (h / 4294967296) * (hi - lo);
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}
const medOrNull = (xs: number[]): number | null => (xs.length < 3 ? null : median(xs));

export function synthInsight(i: InsightInput): Omit<PostInsight, 'usual'> {
  const views = i.views ?? 0;
  const reach = i.reach ?? 0;
  const lengthSec = Math.round(rnd(i.id, 'len', 8, 30));
  const skipRate = i.isReel && i.ageMin >= 30 ? Math.round(rnd(i.id, 'skip', 0.2, 0.45) * 1000) / 1000 : null;
  const avgWatchSec = Math.round(lengthSec * rnd(i.id, 'watch', 0.45, 0.85) * 10) / 10;
  const nonFollowerViews = Math.round(views * (i.nonFollowerShare ?? 0.5));
  return {
    isReel: i.isReel,
    lengthSec,
    skipRate,
    avgWatchSec,
    reposts: Math.round((i.shares ?? 0) * rnd(i.id, 'repost', 0.1, 0.3)),
    profileVisitsEst: Math.round(reach * rnd(i.id, 'pv', 0.002, 0.006)),
    followsEst: Math.round(nonFollowerViews * rnd(i.id, 'follow', 0.001, 0.004)),
    nonFollowerViews,
  };
}

export interface Ratios {
  hook: number | null;
  watch: number | null;
  viewsPerPerson: number | null;
  sendsPer1k: number | null;
  interactionsPer100: number | null;
}

export function ratiosOf(i: InsightInput): Ratios {
  const s = synthInsight(i);
  const views = i.views ?? 0;
  return {
    hook: s.skipRate === null ? null : 1 - s.skipRate,
    watch: i.isReel ? s.avgWatchSec / s.lengthSec : null,
    viewsPerPerson: i.reach && views ? views / i.reach : null,
    sendsPer1k: i.reach && i.shares !== null ? (i.shares / i.reach) * 1000 : null,
    interactionsPer100: i.reach && i.totalInteractions !== null ? (i.totalInteractions / i.reach) * 100 : null,
  };
}

export function usualOf(earlier: InsightInput[]): PostInsight['usual'] {
  const rs = earlier.map(ratiosOf);
  const col = (k: keyof Ratios) => medOrNull(rs.map((r) => r[k]).filter((v): v is number => v !== null));
  return {
    hook: col('hook'),
    watch: col('watch'),
    viewsPerPerson: col('viewsPerPerson'),
    sendsPer1k: col('sendsPer1k'),
    interactionsPer100: col('interactionsPer100'),
  };
}
