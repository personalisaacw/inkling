import type {
  AccountPoint,
  Baseline,
  Bucket,
  MediaPoint,
  MinuteRow,
  Quality,
  Traction,
} from './types';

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

/** Per-minute follower/non-follower view rates from account points just before the post. */
export function computeBaseline(points: AccountPoint[], postedAt: number): Baseline | null {
  const from = postedAt - 60 * MIN_MS;
  const sorted = points
    .filter((p) => p.t >= from && p.t < postedAt && p.follower !== null && p.nonFollower !== null)
    .sort((a, b) => a.t - b.t);
  let f = 0;
  let nf = 0;
  let mins = 0;
  for (let i = 1; i < sorted.length; i++) {
    const a = sorted[i - 1];
    const b = sorted[i];
    if (a.windowSince !== b.windowSince || b.t <= a.t) continue;
    f += Math.max(0, b.follower! - a.follower!);
    nf += Math.max(0, b.nonFollower! - a.nonFollower!);
    mins += (b.t - a.t) / MIN_MS;
  }
  if (mins <= 0) return null;
  return { followerPerMin: f / mins, nonFollowerPerMin: nf / mins };
}

/** Account delta for minute m, or null when it cannot be computed. */
function accountDelta(
  postedAt: number,
  sorted: AccountPoint[],
  m: number,
): { f: number; nf: number } | null {
  const startT = postedAt + m * MIN_MS;
  const endT = startT + MIN_MS;
  let last: AccountPoint | null = null;
  let prior: AccountPoint | null = null;
  for (const p of sorted) {
    if (p.t < startT) prior = p;
    else if (p.t < endT) last = p;
    else break;
  }
  if (!last || last.follower === null || last.nonFollower === null) return null;
  // The window restarts at the post: prior cumulative is 0.
  if (last.windowSince === postedAt && (!prior || prior.windowSince !== postedAt)) {
    return { f: last.follower, nf: last.nonFollower };
  }
  if (prior) {
    if (prior.windowSince !== last.windowSince || prior.follower === null || prior.nonFollower === null) {
      return null;
    }
    return { f: last.follower - prior.follower, nf: last.nonFollower - prior.nonFollower };
  }
  return null;
}

/** Minutes 0..59 after the post: exact view deltas plus the estimated follower split. */
export function minuteSeries(
  postedAt: number,
  media: MediaPoint[],
  account: AccountPoint[],
  baseline: Baseline | null,
  nextPostAt: number | null,
): MinuteRow[] {
  const deltas = mediaDeltas(postedAt, media, 0, 60);
  const acct = [...account].sort((a, b) => a.t - b.t);
  const rows: MinuteRow[] = [];
  for (let m = 0; m < 60; m++) {
    const d = deltas[m];
    const overlap = nextPostAt !== null && postedAt + m * MIN_MS >= nextPostAt;
    let estFollower: number | null = null;
    let estNonFollower: number | null = null;
    let quality: Quality = 'ok';

    if (d.hasPoint) {
      const a = accountDelta(postedAt, acct, m);
      if (!a) {
        quality = 'no_account_data';
      } else {
        const f = Math.max(0, a.f - (baseline?.followerPerMin ?? 0));
        const nf = Math.max(0, a.nf - (baseline?.nonFollowerPerMin ?? 0));
        const sum = f + nf;
        if (sum === 0 && d.dViews > 0) {
          quality = 'no_account_data';
        } else {
          const scale = sum === 0 ? 0 : d.dViews / sum;
          estFollower = f * scale;
          estNonFollower = nf * scale;
          if (!baseline) quality = 'baseline_missing';
        }
      }
    }
    if (overlap && d.hasPoint) quality = 'overlap';
    if (!d.hasPoint) quality = 'gap';

    rows.push({
      minute: m,
      dViews: d.dViews,
      dReach: d.dReach,
      dInteractions: d.dInteractions,
      dSharesSaves: d.dSharesSaves,
      estFollower,
      estNonFollower,
      quality,
    });
  }
  return rows;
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

function per100(rows: MinuteRow[], from: number, to: number): number | null {
  let ss = 0;
  let v = 0;
  for (const r of rows) {
    if (r.minute >= from && r.minute < to) {
      ss += r.dSharesSaves;
      v += r.dViews;
    }
  }
  return v > 0 ? (ss / v) * 100 : null;
}

/**
 * A minute is a breakout when its views are at least this multiple of the trailing mean.
 * Provisional: tune against real data from the Phase 0 spike.
 */
export const BREAKOUT_MULTIPLIER = 1.5;

export function traction(rows: MinuteRow[], latest: MediaPoint | null): Traction {
  const live = rows.filter((r) => r.quality !== 'gap');
  const velocityPerMin = live.length ? live.reduce((s, r) => s + r.dViews, 0) / live.length : null;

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
    velocityPerMin,
    breakoutMinute,
    nonFollowerShare,
    sharesSavesPer100Early: per100(rows, 0, 15),
    sharesSavesPer100Late: per100(rows, 15, 60),
    reachViewRatio,
    followsPer1kNonFollower,
  };
}
