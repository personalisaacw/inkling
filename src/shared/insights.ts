import type { Estimate, PostInsight } from './api-types';
import { pacificMidnight } from './schedule';
import { USUAL_MAX, USUAL_MIN, viewsAtAge } from './usual';

const MIN_MS = 60_000;

/** How long after posting an estimate keeps counting (and how long it stays "so far"). */
export const ESTIMATE_WINDOW_MIN = 2880;
/** Share of a span that slices must cover before their total is trusted (and before an estimate stops being partial). */
export const MIN_COVERAGE = 0.9;

/** Epoch ms; account = the account total's change across the slice (null when unknown). */
export interface Slice { from: number; to: number; account: number | null }

function clip(slices: Slice[], from: number, to: number): Slice[] {
  const out: Slice[] = [];
  for (const s of slices) {
    const a = Math.max(s.from, from);
    const b = Math.min(s.to, to);
    if (b <= a) continue;
    out.push({ from: a, to: b, account: s.account === null ? null : (s.account * (b - a)) / (s.to - s.from) });
  }
  return out;
}

function nextMidnight(windowSince: number): number {
  return pacificMidnight(windowSince + 30 * 3_600_000);
}

/**
 * Account totals that run from Pacific midnight (window_since) become slices between consecutive captures of one
 * window; the first runs from midnight (total 0). NULL rows are skipped and the slice merges across them. A window's
 * last slice (its closing-day row is captured just after the rollover) ends at the next midnight. Clipped to [from, to].
 */
export function slicesFromRunningTotals(
  rows: { capturedAt: number; windowSince: number; value: number | null }[],
  from: number,
  to: number,
): Slice[] {
  const windows = new Map<number, { capturedAt: number; value: number }[]>();
  for (const r of [...rows].sort((a, b) => a.capturedAt - b.capturedAt)) {
    if (r.value === null) continue;
    const w = windows.get(r.windowSince) ?? [];
    w.push({ capturedAt: r.capturedAt, value: r.value });
    windows.set(r.windowSince, w);
  }
  const out: Slice[] = [];
  for (const [ws, rs] of windows) {
    const end = nextMidnight(ws);
    let prev = { t: ws, v: 0 };
    for (const r of rs) {
      const t = Math.min(r.capturedAt, end);
      if (t > prev.t) out.push({ from: prev.t, to: t, account: Math.max(0, r.value - prev.v) });
      prev = { t: Math.max(prev.t, r.capturedAt), v: r.value };
    }
  }
  return clip(out.sort((a, b) => a.from - b.from), from, to);
}

/** Slices between consecutive readings of a level (e.g. follower count); the change may be negative. Clipped to [from, to]. */
export function slicesFromLevels(points: { t: number; value: number }[], from: number, to: number): Slice[] {
  const p = [...points].sort((a, b) => a.t - b.t);
  const out: Slice[] = [];
  for (let i = 1; i < p.length; i++) out.push({ from: p[i - 1].t, to: p[i].t, account: p[i].value - p[i - 1].value });
  return clip(out, from, to);
}

/** A not-yet-captured stretch this long at the end is forgiven: one hourly cadence plus slack. */
const TAIL_FORGIVEN_MS = 70 * MIN_MS;

/** Share of [from, to] the slices cover, ignoring a trailing stretch of up to 70 min that has no slice yet. */
function coverage(slices: Slice[], from: number, to: number): number {
  const latestEnd = slices.reduce((m, x) => Math.max(m, x.to), 0);
  const end = Math.min(to, Math.max(latestEnd, to - TAIL_FORGIVEN_MS));
  return end <= from ? 0 : slices.reduce((t, x) => t + (x.to - x.from), 0) / (end - from);
}

/** Sum of the slices' change over [from, to] (pro rata at the edges); null when the slices cover too little of it. */
export function gainIn(slices: Slice[], from: number, to: number): number | null {
  const s = clip(slices, from, to);
  const covered = s.reduce((t, x) => t + (x.to - x.from), 0);
  if (to <= from || covered < (to - from) * MIN_COVERAGE) return null;
  return s.reduce((t, x) => t + (x.account ?? 0), 0);
}

/**
 * Σ slice.account × (post's gain ÷ account's gain) over the slices. A slice missing any input contributes nothing
 * and marks the result partial. The share is capped at 1, a negative slice change is kept, and the total is clamped at 0.
 * Meta's account totals land in batches, so a slice where the account gained nothing is not missing data: it is carried
 * into the next contiguous slice. A carry that never resolves marks partial only when it is not just the recent tail
 * (older than 70 min before `wTo`) and its change is not zero.
 */
export function splitByShare(
  slices: Slice[],
  postGainIn: (from: number, to: number) => number | null,
  accountGainIn: (from: number, to: number) => number | null,
  wTo: number = slices.reduce((m, s) => Math.max(m, s.to), 0),
): { value: number; partial: boolean } {
  let total = 0;
  let partial = false;
  let carry = null as { from: number; to: number; account: number } | null;
  const flush = () => {
    if (carry && carry.account !== 0 && carry.from < wTo - TAIL_FORGIVEN_MS) partial = true;
    carry = null;
  };
  for (const s of slices) {
    if (carry && carry.to !== s.from) flush();
    const from = carry ? carry.from : s.from;
    const account = s.account === null ? null : s.account + (carry ? carry.account : 0);
    const post = postGainIn(from, s.to);
    const acct = accountGainIn(from, s.to);
    if (acct === null && account !== null && s.to > wTo - TAIL_FORGIVEN_MS) {
      // the account total for this recent slice has not landed yet: forgiven like an uncaptured tail
      flush();
      continue;
    }
    if (account === null || post === null || acct === null) {
      partial = true;
      carry = null;
      continue;
    }
    if (acct <= 0) {
      carry = { from, to: s.to, account };
      continue;
    }
    total += account * Math.min(1, Math.max(0, post) / acct);
    carry = null;
  }
  flush();
  return { value: Math.max(0, total), partial };
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Median of the first 10 values (newest posts first); null with fewer than `min` (3 by default). */
function usualOf(vals: (number | null)[], min: number = USUAL_MIN): number | null {
  const used = vals.filter((v): v is number => v !== null).slice(0, USUAL_MAX);
  return used.length < min ? null : median(used);
}

export interface InsightSnap {
  t: number;
  views: number | null;
  reach: number | null;
  shares: number | null;
  reposts: number | null;
  totalInteractions: number | null;
  skipRate: number | null;
  avgWatchMs: number | null;
  profileVisits: number | null;
  follows: number | null;
}
export interface EarlierInsightValues {
  isReel: boolean;
  views: number | null;
  reach: number | null;
  shares: number | null;
  totalInteractions: number | null;
  skipRate: number | null;
  avgWatchMs: number | null;
  /** The earlier Reel's stored length (ms). */
  lengthMs?: number | null;
}
export interface InsightInput {
  postedAt: number;
  now: number;
  isReel: boolean;
  lengthMs: number | null;
  lengthSource?: 'file' | 'manual' | null;
  /** Oldest first. */
  snaps: InsightSnap[];
  profileRows: { capturedAt: number; windowSince: number; value: number | null }[];
  viewRows: { capturedAt: number; windowSince: number; follower: number | null; nonFollower: number | null }[];
  /** Recorded follower_hour rows. */
  followerHours: { hour: number; followers: number }[];
  nonFollowerShare: number | null;
  /** Earlier posts read at about this post's age, newest first. */
  earlier: EarlierInsightValues[];
  /** The post has finished tracking. */
  ended?: boolean;
  /** The one-time watch-time fetch for a finished Reel (media.backfill_*); used only where no snapshot has the value. */
  backfill?: { skipRate: number | null; avgWatchMs: number | null; at: number | null; attempts: number } | null;
}

const ratio = (a: number | null, b: number | null): number | null => (a === null || b === null || b <= 0 ? null : a / b);

export function buildInsight(i: InsightInput): PostInsight {
  const latest = <K extends keyof InsightSnap>(k: K): InsightSnap[K] | null => {
    for (let n = i.snaps.length - 1; n >= 0; n--) if (i.snaps[n][k] !== null) return i.snaps[n][k];
    return null;
  };
  const views = latest('views');
  const reach = latest('reach');

  const wFrom = i.postedAt;
  const wTo = Math.min(i.now, i.postedAt + ESTIMATE_WINDOW_MIN * MIN_MS);
  const soFar = i.now - i.postedAt < ESTIMATE_WINDOW_MIN * MIN_MS;

  // The post's cumulative views by age, with an implicit origin (age 0, 0 views).
  const pts = i.snaps.filter((s) => s.views !== null).map((s) => ({ ageMin: (s.t - i.postedAt) / MIN_MS, views: s.views as number }));
  if (pts.length && pts[0].ageMin > 0) pts.unshift({ ageMin: 0, views: 0 });
  const last = pts.length ? pts[pts.length - 1].ageMin : 0;
  const postGain = (from: number, to: number): number | null => {
    if (pts.length === 0 || last <= 0) return null;
    const a = Math.min(Math.max(0, (from - i.postedAt) / MIN_MS), last);
    const b = Math.min(Math.max(0, (to - i.postedAt) / MIN_MS), last);
    const va = viewsAtAge(pts, a);
    const vb = viewsAtAge(pts, b);
    return va === null || vb === null ? null : Math.max(0, vb - va);
  };

  const totalViews = slicesFromRunningTotals(
    i.viewRows.map((r) => ({ capturedAt: r.capturedAt, windowSince: r.windowSince, value: r.follower !== null && r.nonFollower !== null ? r.follower + r.nonFollower : null })),
    wFrom, wTo,
  );
  const nonFollowerViews = slicesFromRunningTotals(
    i.viewRows.map((r) => ({ capturedAt: r.capturedAt, windowSince: r.windowSince, value: r.nonFollower })),
    wFrom, wTo,
  );

  let profileVisits: Estimate | null = null;
  if (i.profileRows.some((r) => r.value !== null)) {
    const slices = slicesFromRunningTotals(i.profileRows, wFrom, wTo);
    const r = splitByShare(slices, postGain, (a, b) => gainIn(totalViews, a, b), wTo);
    profileVisits = { value: r.value, partial: r.partial || coverage(slices, wFrom, wTo) < MIN_COVERAGE, soFar };
  }

  let newFollowers: Estimate | null = null;
  if (i.followerHours.length >= 2 && nonFollowerViews.length > 0) {
    const slices = slicesFromLevels(i.followerHours.map((h) => ({ t: h.hour, value: h.followers })), wFrom, wTo);
    const postNonFollower = (a: number, b: number): number | null => {
      const g = postGain(a, b);
      if (g === null) return null;
      let share = i.nonFollowerShare;
      if (share === null) {
        const nf = gainIn(nonFollowerViews, a, b);
        const all = gainIn(totalViews, a, b);
        share = nf === null || all === null ? null : all <= 0 ? 0 : Math.min(1, nf / all);
      }
      return share === null ? null : g * share;
    };
    const r = splitByShare(slices, postNonFollower, (a, b) => gainIn(nonFollowerViews, a, b), wTo);
    newFollowers = { value: r.value, partial: r.partial || coverage(slices, wFrom, wTo) < MIN_COVERAGE, soFar };
  }

  const reels = i.earlier.filter((e) => e.isReel);
  const usual = {
    hook: i.isReel ? usualOf(reels.map((e) => (e.skipRate === null ? null : 1 - e.skipRate))) : null,
    watch: i.isReel ? usualOf(reels.map((e) => e.avgWatchMs)) : null,
    watchShare: i.isReel ? usualOf(reels.map((e) => (e.avgWatchMs === null || !e.lengthMs || e.lengthMs <= 0 ? null : e.avgWatchMs / e.lengthMs)), 1) : null,
    viewsPerAccount: i.isReel ? usualOf(reels.map((e) => ratio(e.views, e.reach))) : null,
    sharesPerReach: usualOf(i.earlier.map((e) => ratio(e.shares, e.reach))),
    interactionsPerReach: usualOf(i.earlier.map((e) => ratio(e.totalInteractions, e.reach))),
  };

  const snapSkip = latest('skipRate');
  const snapAvg = latest('avgWatchMs');
  const fetched = i.backfill ?? null;
  const skipRate = snapSkip ?? fetched?.skipRate ?? null;
  const avgWatchMs = snapAvg ?? fetched?.avgWatchMs ?? null;
  const usedBackfill = (snapSkip === null && fetched?.skipRate != null) || (snapAvg === null && fetched?.avgWatchMs != null);
  let watchSource: PostInsight['watchSource'] = null;
  if (i.isReel) {
    if (usedBackfill) watchSource = 'backfill';
    else if (!i.ended || skipRate !== null || avgWatchMs !== null) watchSource = 'tracked';
    else watchSource = fetched && fetched.at === null && fetched.attempts >= 3 ? 'notShared' : 'notCollected';
  }

  return {
    isReel: i.isReel,
    skipRate,
    avgWatchMs,
    watchSource,
    backfillAt: usedBackfill ? fetched!.at : null,
    lengthMs: i.lengthMs,
    lengthSource: i.lengthMs === null ? null : (i.lengthSource ?? null),
    views,
    reach,
    shares: latest('shares'),
    reposts: latest('reposts'),
    totalInteractions: latest('totalInteractions'),
    profileVisits,
    newFollowers,
    profileVisitsCount: latest('profileVisits'),
    followsCount: latest('follows'),
    usual,
  };
}
