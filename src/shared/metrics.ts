import type {
  AccountPoint,
  Baseline,
  Bucket,
  MediaPoint,
  MetaUpdate,
  MinuteRow,
  Quality,
  SplitInterval,
  SplitSource,
  Traction,
} from './types';

import { CAPTURE_END_MIN } from './schedule';

const MIN_MS = 60_000;

interface Cum {
  views: number;
  reach: number;
  interactions: number;
  sharesSaves: number;
}

/**
 * Running cumulative counters. A null metric keeps its last non-null value (0 before the first one),
 * and a counter that goes down is held at its previous high, so deltas are never negative.
 */
class Cumulative {
  private last = { views: 0, reach: 0, interactions: 0, shares: 0, saved: 0 };
  private high: Cum = { views: 0, reach: 0, interactions: 0, sharesSaves: 0 };

  add(p: MediaPoint): Cum {
    const l = this.last;
    l.views = p.views ?? l.views;
    l.reach = p.reach ?? l.reach;
    l.interactions = p.totalInteractions ?? l.interactions;
    l.shares = p.shares ?? l.shares;
    l.saved = p.saved ?? l.saved;
    const h = this.high;
    h.views = Math.max(h.views, l.views);
    h.reach = Math.max(h.reach, l.reach);
    h.interactions = Math.max(h.interactions, l.interactions);
    h.sharesSaves = Math.max(h.sharesSaves, l.shares + l.saved);
    return { ...h };
  }
}

interface MediaDelta {
  dViews: number;
  dReach: number;
  dInteractions: number;
  dSharesSaves: number;
  hasPoint: boolean;
}

/** Per-minute media deltas for minutes [startMin, endMin). */
function mediaDeltas(postedAt: number, media: MediaPoint[], startMin: number, endMin: number): MediaDelta[] {
  const sorted = [...media].sort((a, b) => a.t - b.t);
  const out: MediaDelta[] = [];
  let idx = 0;
  const acc = new Cumulative();
  let prev: Cum = { views: 0, reach: 0, interactions: 0, sharesSaves: 0 };
  // advance to the last point before startMin
  const startT = postedAt + startMin * MIN_MS;
  while (idx < sorted.length && sorted[idx].t < startT) {
    prev = acc.add(sorted[idx]);
    idx++;
  }
  for (let m = startMin; m < endMin; m++) {
    const endT = postedAt + (m + 1) * MIN_MS;
    let c: Cum | null = null;
    while (idx < sorted.length && sorted[idx].t < endT) {
      c = acc.add(sorted[idx]);
      idx++;
    }
    if (!c) {
      out.push({ dViews: 0, dReach: 0, dInteractions: 0, dSharesSaves: 0, hasPoint: false });
      continue;
    }
    out.push({
      dViews: c.views - prev.views,
      dReach: c.reach - prev.reach,
      dInteractions: c.interactions - prev.interactions,
      dSharesSaves: c.sharesSaves - prev.sharesSaves,
      hasPoint: true,
    });
    prev = c;
  }
  return out;
}

type RawUpdate = Omit<MetaUpdate, 'share'>;

const BASELINE_WINDOW_MS = 120 * MIN_MS;
const STALE_MS = 30 * MIN_MS;

/** Meta batches: snapshots whose totals changed (or a day rollover), covering [from, t). */
export function metaUpdates(points: AccountPoint[]): RawUpdate[] {
  const sorted = points
    .filter((p) => p.follower !== null && p.nonFollower !== null)
    .sort((a, b) => a.t - b.t || a.windowSince - b.windowSince);
  const out: RawUpdate[] = [];
  let prev: AccountPoint | null = null;
  let fromT = 0;
  for (let i = 0; i < sorted.length; ) {
    let j = i;
    while (j < sorted.length && sorted[j].t === sorted[i].t) j++;
    const group = sorted.slice(i, j);
    i = j;
    const n = group[group.length - 1];
    if (!prev) {
      prev = n;
      fromT = n.t;
      continue;
    }
    let f: number;
    let nf: number;
    let from = fromT;
    if (n.windowSince === prev.windowSince) {
      f = Math.max(0, n.follower! - prev.follower!);
      nf = Math.max(0, n.nonFollower! - prev.nonFollower!);
      if (f + nf === 0 && n.follower === prev.follower && n.nonFollower === prev.nonFollower) continue;
    } else {
      const c = group.find((g) => g.windowSince === prev!.windowSince);
      f = n.follower! + (c ? Math.max(0, c.follower! - prev.follower!) : 0);
      nf = n.nonFollower! + (c ? Math.max(0, c.nonFollower! - prev.nonFollower!) : 0);
      if (!c) from = n.windowSince;
    }
    out.push({ t: n.t, from, follower: f, nonFollower: nf });
    prev = n;
    fromT = n.t;
  }
  return out;
}

/** Per-minute follower/non-follower view rates from updates in the 120 minutes before the post. */
export function computeBaseline(updates: RawUpdate[], postedAt: number): Baseline | null {
  let f = 0;
  let nf = 0;
  let mins = 0;
  for (const u of updates) {
    if (u.t < postedAt - BASELINE_WINDOW_MS || u.t >= postedAt || u.t <= u.from) continue;
    f += u.follower;
    nf += u.nonFollower;
    mins += (u.t - u.from) / MIN_MS;
  }
  if (mins <= 0) return null;
  return { followerPerMin: f / mins, nonFollowerPerMin: nf / mins };
}

function shareOf(u: RawUpdate, baseline: Baseline | null): number | null {
  const mins = Math.max(0, (u.t - u.from) / MIN_MS);
  const f = Math.max(0, u.follower - (baseline?.followerPerMin ?? 0) * mins);
  const nf = Math.max(0, u.nonFollower - (baseline?.nonFollowerPerMin ?? 0) * mins);
  if (f + nf > 0) return nf / (f + nf);
  const raw = u.follower + u.nonFollower;
  return raw > 0 ? u.nonFollower / raw : null;
}

/** Updates after the post, each with the non-follower share it supports. */
export function withShares(updates: RawUpdate[], baseline: Baseline | null, postedAt: number): MetaUpdate[] {
  return updates.filter((u) => u.t > postedAt).map((u) => ({ ...u, share: shareOf(u, baseline) }));
}

interface Source {
  split: SplitSource;
  share: number | null;
  at: number | null;
}

/** Where minute starting at `s` gets its split from. `ratio` is sorted by t. */
function splitFor(s: number, updates: MetaUpdate[], ratio: MetaUpdate[], lastT: number | null, now: number): Source {
  const covering = ratio.filter((u) => u.from <= s && s < u.t).pop();
  if (covering) return { split: 'measured', share: covering.share, at: covering.t };
  const before = ratio.filter((u) => u.t <= s).pop();
  if (before && lastT !== null && s < lastT + STALE_MS) return { split: 'projected', share: before.share, at: before.t };
  const waiting = ratio.length === 0 && now < s + STALE_MS;
  return { split: waiting ? 'none' : 'unavailable', share: null, at: null };
}

/**
 * Minutes 0..59 after the post: exact view deltas plus the estimated follower split.
 * `updates` come from `withShares` (only after the post). `now` decides none vs unavailable.
 */
export function minuteSeries(
  postedAt: number,
  media: MediaPoint[],
  updates: MetaUpdate[],
  baseline: Baseline | null,
  nextPostAt: number | null,
  now: number,
): MinuteRow[] {
  const deltas = mediaDeltas(postedAt, media, 0, 60);
  const sorted = [...updates].sort((a, b) => a.t - b.t);
  const ratio = sorted.filter((u) => u.share !== null);
  const lastT = sorted.length ? sorted[sorted.length - 1].t : null;
  const rows: MinuteRow[] = [];
  for (let m = 0; m < 60; m++) {
    const d = deltas[m];
    const s = postedAt + m * MIN_MS;
    const src = splitFor(s, sorted, ratio, lastT, now);
    const estimated = d.hasPoint && src.share !== null;
    let quality: Quality = 'ok';
    if (estimated && !baseline) quality = 'baseline_missing';
    if (nextPostAt !== null && s >= nextPostAt && d.hasPoint) quality = 'overlap';
    if (!d.hasPoint) quality = 'gap';
    rows.push({
      minute: m,
      dViews: d.dViews,
      dReach: d.dReach,
      dInteractions: d.dInteractions,
      dSharesSaves: d.dSharesSaves,
      estFollower: estimated ? d.dViews * (1 - src.share!) : null,
      estNonFollower: estimated ? d.dViews * src.share! : null,
      quality,
      split: src.split,
      splitUpdateAt: src.at,
    });
  }
  return rows;
}

/**
 * Estimated follower split of the views gained between consecutive view captures after the first hour.
 * `updates` come from `withShares`. An interval is measured when Meta updates overlap it (share weighted by
 * overlap), projected from the latest earlier update for 30 min past the newest update, else unavailable.
 */
export function laterSplit(postedAt: number, media: MediaPoint[], updates: MetaUpdate[]): SplitInterval[] {
  const caps = media.filter((p) => p.views !== null).sort((a, b) => a.t - b.t);
  const ratio = updates.filter((u) => u.share !== null).sort((a, b) => a.t - b.t);
  const lastT = updates.length ? Math.max(...updates.map((u) => u.t)) : null;
  const acc = new Cumulative();
  const out: SplitInterval[] = [];
  let prev: { t: number; views: number } | null = null;
  for (const p of caps) {
    const views = acc.add(p).views;
    if (prev && p.t - postedAt >= 60 * MIN_MS) {
      const a = prev.t;
      let wSum = 0;
      let shareSum = 0;
      let at: number | null = null;
      for (const u of ratio) {
        const o = Math.min(u.t, p.t) - Math.max(u.from, a);
        if (o <= 0) continue;
        wSum += o;
        shareSum += o * u.share!;
        at = at === null ? u.t : Math.max(at, u.t);
      }
      let share: number | null = null;
      let split: SplitSource = 'unavailable';
      if (wSum > 0) {
        share = shareSum / wSum;
        split = 'measured';
      } else {
        const before = ratio.filter((u) => u.t <= a).pop();
        if (before && lastT !== null && a < lastT + STALE_MS) {
          share = before.share;
          split = 'projected';
          at = before.t;
        } else {
          at = null;
        }
      }
      const d = views - prev.views;
      out.push({
        fromT: a,
        toT: p.t,
        estFollower: share !== null ? d * (1 - share) : null,
        estNonFollower: share !== null ? d * share : null,
        split,
        splitUpdateAt: at,
      });
    }
    prev = { t: p.t, views };
    if ((p.t - postedAt) / MIN_MS >= CAPTURE_END_MIN) break;
  }
  return out;
}

/** Sum minute deltas into buckets of `size` minutes over [startMin, endMin). */
export function bucketSeries(
  postedAt: number,
  media: MediaPoint[],
  startMin: number,
  endMin: number,
  size: number,
): Bucket[] {
  const deltas = mediaDeltas(postedAt, media, startMin, endMin);
  const buckets: Bucket[] = [];
  for (let s = startMin; s < endMin; s += size) {
    const b: Bucket = { start: s, size, dViews: 0, dReach: 0, dInteractions: 0 };
    for (let m = s; m < Math.min(s + size, endMin); m++) {
      const d = deltas[m - startMin];
      b.dViews += d.dViews;
      b.dReach += d.dReach;
      b.dInteractions += d.dInteractions;
    }
    buckets.push(b);
  }
  return buckets;
}

/**
 * A minute is a breakout when its views are at least this multiple of the trailing mean.
 * Provisional: tune against real data from the Phase 0 spike.
 */
export const BREAKOUT_MULTIPLIER = 1.5;

export function traction(rows: MinuteRow[], latest: MediaPoint | null): Traction {
  let breakoutMinute: number | null = null;
  for (let i = 1; i < rows.length; i++) {
    // gap rows, and the backlog minute right after a gap, are not breakout candidates
    if (rows[i].quality === 'gap' || rows[i - 1].quality === 'gap') continue;
    const prev = rows.slice(Math.max(0, i - 5), i).filter((r) => r.quality !== 'gap');
    // a jump needs history: at least 3 captured minutes before it, and a non-zero baseline
    if (prev.length < 3) continue;
    const mean = prev.reduce((s, r) => s + r.dViews, 0) / prev.length;
    if (mean > 0 && rows[i].dViews >= 10 && rows[i].dViews >= BREAKOUT_MULTIPLIER * mean) {
      breakoutMinute = rows[i].minute;
      break;
    }
  }

  let f = 0;
  let nf = 0;
  for (const r of rows) {
    if (r.estFollower !== null && r.estNonFollower !== null) {
      f += r.estFollower;
      nf += r.estNonFollower;
    }
  }
  const nonFollowerShare = f + nf > 0 ? nf / (f + nf) : null;

  const views = latest?.views ?? null;
  const reach = latest?.reach ?? null;
  const reachViewRatio = views !== null && reach !== null && views > 0 ? reach / views : null;
  const follows = latest?.follows ?? null;
  const followsPer1kNonFollower = follows !== null && nf > 0 ? (follows / nf) * 1000 : null;

  return {
    breakoutMinute,
    nonFollowerShare,
    reachViewRatio,
    followsPer1kNonFollower,
  };
}
