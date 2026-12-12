// Deterministic fake curves for demo mode. Pure: no Worker/D1 imports (a node script imports this too).
import type { MediaPoint } from './types';

const MIN_MS = 60_000;
const DAY_MS = 86_400_000;
const FOLLOWER_EPOCH = Date.UTC(2026, 0, 1);

/** Deterministic pseudo-random in [0,1) from (seed, salt). */
function rnd(seed: number, salt: number): number {
  let h = (Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul(salt + 1, 0x85ebca6b)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0;
  return h / 4294967296;
}

export function isBreakout(seed: number): boolean {
  return seed % 3 === 0;
}

function smoothstep(x: number): number {
  const c = Math.min(1, Math.max(0, x));
  return c * c * (3 - 2 * c);
}

/** Fast rise (exp, tau minutes) plus a slow tail; 0 at age 0, monotonic, tends to 1. */
function rise(age: number, tau: number): number {
  return 0.7 * (1 - Math.exp(-age / tau)) + 0.3 * (1 - Math.exp(-age / 900));
}

function floatSplit(seed: number, ageMin: number): { follower: number; nonFollower: number } {
  const age = Math.max(0, ageMin);
  const tau = 12 + rnd(seed, 1) * 20;
  const followerTotal = 1500 + rnd(seed, 2) * 6000;
  const follower = followerTotal * rise(age, tau);
  // Non-followers: ~25% of the follower-led curve ...
  let nonFollower = followerTotal * (0.25 / 0.75) * rise(age, tau);
  // ... plus a breakout wave kicking in around minute 15-30 for breakout posts.
  if (isBreakout(seed)) {
    const wave = followerTotal * (3 + rnd(seed, 3) * 3);
    nonFollower += wave * smoothstep((age - 10) / 30) * (0.8 + 0.2 * (1 - Math.exp(-age / 600)));
  }
  return { follower, nonFollower };
}

/** Cumulative views split by follow type at the given age; sums to demoMediaTotals(seed, ageMin).views. */
export function demoMediaSplit(seed: number, ageMin: number): { follower: number; nonFollower: number } {
  const s = floatSplit(seed, ageMin);
  return { follower: Math.floor(s.follower), nonFollower: Math.floor(s.nonFollower) };
}

/** Cumulative totals at the given age in minutes. Monotonic non-decreasing in ageMin. */
export function demoMediaTotals(seed: number, ageMin: number): Omit<MediaPoint, 't'> {
  const split = demoMediaSplit(seed, ageMin);
  const views = split.follower + split.nonFollower;
  const breakout = isBreakout(seed);
  const likes = Math.floor(views * (0.04 + rnd(seed, 4) * 0.04));
  const comments = Math.floor(views * (0.003 + rnd(seed, 5) * 0.003));
  const shares = Math.floor(views * (breakout ? 0.02 : 0.005) * (0.8 + rnd(seed, 6) * 0.4));
  const saved = Math.floor(views * (0.008 + rnd(seed, 7) * 0.01));
  return {
    views,
    reach: Math.floor(views * 0.8),
    likes,
    comments,
    shares,
    saved,
    totalInteractions: likes + comments + shares + saved,
    follows: Math.floor(split.nonFollower * 0.002),
    profileVisits: Math.floor(views * 0.01),
  };
}

/** Views by follow type over [since, until] (epoch ms): post contributions plus a 3 views/min baseline (40% follower). */
export function demoAccountViews(
  posts: { postedAt: number; seed: number }[],
  since: number,
  until: number,
): { follower: number; nonFollower: number } {
  let follower = 0;
  let nonFollower = 0;
  for (const p of posts) {
    if (until <= p.postedAt) continue;
    const from = demoMediaSplit(p.seed, (Math.max(since, p.postedAt) - p.postedAt) / MIN_MS);
    const to = demoMediaSplit(p.seed, (until - p.postedAt) / MIN_MS);
    follower += to.follower - from.follower;
    nonFollower += to.nonFollower - from.nonFollower;
  }
  const baseline = Math.max(0, ((until - since) / MIN_MS) * 3);
  follower += baseline * 0.4;
  nonFollower += baseline * 0.6;
  return { follower: Math.round(follower), nonFollower: Math.round(nonFollower) };
}

/** Reel-only metrics for a post's current totals (skip rate 0-1, watch times in ms), plus reposts for any post. */
export function demoReelExtras(
  seed: number,
  totals: { views: number | null; shares: number | null },
  reel: boolean,
): { skipRate: number | null; avgWatchMs: number | null; totalWatchMs: number | null; reposts: number } {
  const avgWatchMs = reel ? 3000 + (seed % 7) * 600 : null;
  return {
    skipRate: reel ? 0.25 + (seed % 5) * 0.05 : null,
    avgWatchMs,
    totalWatchMs: avgWatchMs === null || totals.views === null ? null : avgWatchMs * totals.views,
    reposts: Math.floor((totals.shares ?? 0) * 0.15),
  };
}

/** Length of a demo Reel in ms, always longer than its average watch time. */
export function demoReelLengthMs(seed: number): number {
  return 15_000 + (seed % 6) * 5_000;
}

/** Profile visits over [since, until]: a steady 3% of the day's views, so it stays consistent with demoAccountViews. */
export function demoProfileViews(posts: { postedAt: number; seed: number }[], since: number, until: number): number {
  const v = demoAccountViews(posts, since, until);
  return Math.round((v.follower + v.nonFollower) * 0.03);
}

/** End of the newest batch Meta has landed for a day window: batches cover 12 min and land 3 min late. Returns `since` when none has. */
export function demoBatchCutoff(since: number, until: number): number {
  const BATCH = 12 * MIN_MS;
  const LAG = 3 * MIN_MS;
  const k = Math.floor((until - LAG - since) / BATCH);
  return k >= 0 ? since + k * BATCH : since;
}

/**
 * Deterministic follower count: ~12,000 base, +8/day drift, plus for each post at or before `t` a jump of
 * 30 + (p mod 7) * 6 followers spread linearly over the 48 h after it, minus a 20-follower dip spread over a day (net about -12 that day) on
 * every 17th day since the epoch. Rounded down.
 */
export function demoFollowers(t: number, postTimes: number[]): number {
  const days = (t - FOLLOWER_EPOCH) / DAY_MS;
  let v = 12_000 + Math.max(0, days * 8);
  for (const p of postTimes) {
    if (p > t) continue;
    const jump = 30 + (p % 7) * 6;
    v += jump * Math.min(1, (t - p) / (48 * 3_600_000));
  }
  for (let k = 1; k * 17 <= days; k++) v -= 20 * Math.min(1, days - k * 17);
  return Math.floor(v);
}

const DEMO_COMMENT_TEXTS = [
  'This is exactly what I needed today',
  'Saving this for later',
  'How long did this take you?',
  'The ending got me, watched it twice',
  'Sending this to my friend right now',
  'More of this please',
] as const;
const DEMO_COMMENT_USERS = [
  'sample_user_one',
  'demo_fan_22',
  'just_browsing',
  'weekend_maker',
  'quiet_observer',
  'coffee_and_code',
] as const;

/** Deterministic fake comments visible at the given age: one more every 10 minutes (max 6), likes growing with age. */
export function demoComments(
  seed: number,
  ageMin: number,
): { id: string; text: string; username: string; likeCount: number; ageMin: number }[] {
  const out: { id: string; text: string; username: string; likeCount: number; ageMin: number }[] = [];
  for (let i = 0; i < DEMO_COMMENT_TEXTS.length; i++) {
    const appearAt = 1 + i * 10;
    if (ageMin < appearAt) break;
    const base = Math.floor(rnd(seed, 30 + i) * 40) * (isBreakout(seed) ? 3 : 1);
    out.push({
      id: `demo-${seed}-c${i + 1}`,
      text: DEMO_COMMENT_TEXTS[(seed + i) % DEMO_COMMENT_TEXTS.length]!,
      username: DEMO_COMMENT_USERS[(seed + i * 5) % DEMO_COMMENT_USERS.length]!,
      likeCount: Math.floor(base * rise(ageMin - appearAt, 120)),
      ageMin: appearAt,
    });
  }
  return out;
}
