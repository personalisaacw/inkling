import type { GrowthResponse } from '../shared/api-types';
import {
  DAY_MS,
  RANGE_DAYS,
  bucketPoints,
  compareToUsual,
  dailyPoints,
  dayRows,
  defaultRange,
  enabledRanges,
  END_TOLERANCE_MS,
  MOMENT_SPAN_MS,
  START_WINDOW_MS,
  findMoments,
  groupPosts,
  postType,
  rangeStart,
  type GrowthRange,
  type HourPoint,
  type PostRef,
  type Snapshot,
} from '../shared/growth';
import {
  GROWTH_ACCOUNT_SQL,
  GROWTH_FIRST_FOLLOWER_HOUR_SQL,
  GROWTH_FIRST_RECORDED_HOUR_SQL,
  GROWTH_FOLLOWER_HOURS_SQL,
  GROWTH_POSTS_FIRST_ACCOUNT_SQL,
  FOLLOWER_SNAP_LATEST_SQL,
  FOLLOWER_SNAP_NEAREST_SQL,
  GROWTH_POSTS_SQL,
} from './db';
import { resolveTimeZone } from './goal';

const MIN_MS = 60_000;
const RANGES: GrowthRange[] = ['week', 'month', '3months', 'all'];

function parseRange(v: string | null): GrowthRange {
  return RANGES.find((r) => r === v) ?? 'week';
}

export async function loadGrowth(
  db: D1Database,
  range: string | null,
  tzParam: string | null,
  now: number,
): Promise<GrowthResponse> {
  const requested = parseRange(range);
  // Round trip 1: everything that needs no id from an earlier read (the account is found by subquery).
  // Posts are bound conservatively (the resolved range is never longer than the requested one) and trimmed below.
  const postsFrom = requested === 'all' ? 0 : now - RANGE_DAYS[requested] * DAY_MS - 60 * MIN_MS;
  const [acctRes, firstRes, recRes, hoursRes, postsRes] = await db.batch([
    db.prepare(GROWTH_ACCOUNT_SQL),
    db.prepare(GROWTH_FIRST_FOLLOWER_HOUR_SQL),
    db.prepare(GROWTH_FIRST_RECORDED_HOUR_SQL),
    db.prepare(GROWTH_FOLLOWER_HOURS_SQL).bind(0),
    db.prepare(GROWTH_POSTS_FIRST_ACCOUNT_SQL).bind(postsFrom),
  ]);
  const acct = (acctRes.results as { id: number; time_zone: string | null }[])[0];
  const tz = resolveTimeZone(acct?.time_zone ?? null, tzParam);
  const empty: GrowthResponse = {
    now,
    range: 'week',
    tz,
    enabledRanges: ['week'],
    firstRecordedAt: null,
    firstPointAt: null,
    rangeStartAt: null,
    current: null,
    change: null,
    comparison: { kind: 'learning', have: 0, need: 21 },
    points: [],
    posts: [],
    moments: [],
    days: [],
    hasRebuilt: false,
    homeSummary: { current: null, change7d: null, sinceStart: true },
  };
  if (!acct) return empty;

  if (!acct) return empty;
  const firstPointAt = (firstRes.results as { h: number | null }[])[0]?.h ?? null;
  if (firstPointAt === null) return empty;
  const recRow = (recRes.results as { h: number }[])[0];
  const hours: HourPoint[] = (hoursRes.results as { hour: number; followers: number; source: string }[]).map((r) => ({
    hour: r.hour,
    followers: r.followers,
    rebuilt: r.source === 'rebuilt',
  }));

  const enabled = enabledRanges(firstPointAt, now);
  const resolved = enabled.includes(requested) ? requested : defaultRange(enabled, null);
  const startAt = rangeStart(resolved, firstPointAt, now);
  const points = bucketPoints(hours, resolved, tz, now, firstPointAt);
  const current = hours[hours.length - 1]?.followers ?? null;
  const change = points.length >= 2 ? points[points.length - 1].followers - points[0].followers : null;
  const comparison = compareToUsual(dailyPoints(hours, tz, now), resolved, now, firstPointAt);

  // 7-day home summary: change from the first point at or after max(now-7d, firstPointAt).
  const sevenStart = Math.max(now - 7 * DAY_MS, firstPointAt);
  const sevenBase = hours.find((h) => h.hour >= sevenStart);
  const latest = hours[hours.length - 1];
  const change7d = sevenBase && latest ? latest.followers - sevenBase.followers : null;

  // Posts in range, then the snapshots findMoments needs. Normally already read in round trip 1.
  type PostRow = { id: string; posted_at: number; media_product_type: string | null; thumbnail_url: string | null };
  const postLo = startAt - 60 * MIN_MS;
  let postRows = (postsRes.results as PostRow[]).filter((p) => p.posted_at >= postLo);
  if (postLo < postsFrom) {
    // Only when the resolved range reaches further back than the requested one, which the range rules never produce today.
    postRows = (await db.prepare(GROWTH_POSTS_SQL).bind(acct.id, postLo).all<PostRow>()).results;
  }
  const toRefs = (rows: PostRow[]): PostRef[] => rows.map((p) => ({
    id: p.id,
    postedAt: p.posted_at,
    type: postType(p.media_product_type),
    thumbnailUrl: p.thumbnail_url,
  }));
  const allPosts = toRefs(postRows);
  const posts = allPosts.filter((p) => p.postedAt >= startAt);

  const snaps = new Map<number, Snapshot>();
  const stmts: D1PreparedStatement[] = [];
  const m = (t: number) => Math.floor(t / MIN_MS);
  for (const g of groupPosts(allPosts)) {
    const first = g[0].postedAt;
    const last = g[g.length - 1].postedAt;
    if (first < startAt) continue;
    const target = last + MOMENT_SPAN_MS;
    const a = first - START_WINDOW_MS;
    stmts.push(db.prepare(FOLLOWER_SNAP_LATEST_SQL).bind(acct.id, m(a), m(first), a, first));
    if (now >= target) {
      const lo = target - END_TOLERANCE_MS;
      const hi = target + END_TOLERANCE_MS;
      stmts.push(db.prepare(FOLLOWER_SNAP_NEAREST_SQL).bind(acct.id, m(lo), m(hi), lo, hi, target));
    } else {
      stmts.push(db.prepare(FOLLOWER_SNAP_LATEST_SQL).bind(acct.id, 0, m(now), 0, now));
    }
  }
  if (stmts.length) {
    const out = await db.batch<Snapshot>(stmts);
    for (const r of out) for (const s of r.results) snaps.set(s.t, { t: s.t, followers: s.followers });
  }
  const moments = findMoments([...snaps.values()], allPosts, startAt, now);

  return {
    now,
    range: resolved,
    tz,
    enabledRanges: enabled,
    firstRecordedAt: recRow?.h ?? null,
    firstPointAt,
    rangeStartAt: startAt,
    current,
    change,
    comparison,
    points,
    posts,
    moments,
    days: dayRows(hours, resolved, tz, now, firstPointAt),
    hasRebuilt: points.some((p) => p.rebuilt),
    homeSummary: { current, change7d, sinceStart: now - firstPointAt < 7 * DAY_MS },
  };
}
