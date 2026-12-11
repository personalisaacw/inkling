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
  utcOffsetsBetween,
} from '../shared/growth';
import {
  GROWTH_ACCOUNT_SQL,
  GROWTH_FIRST_FOLLOWER_HOUR_SQL,
  GROWTH_FIRST_RECORDED_HOUR_SQL,
  growthFollowerHoursSql,
  GROWTH_POSTS_FIRST_ACCOUNT_SQL,
  FOLLOWER_SNAP_LATEST_SQL,
  FOLLOWER_SNAP_NEAREST_SQL,
} from './db';
import { resolveTimeZone } from './goal';

const MIN_MS = 60_000;
const RANGES: GrowthRange[] = ['week', 'month', '3months', 'all'];

function parseRange(v: string | null): GrowthRange {
  return RANGES.find((r) => r === v) ?? 'week';
}

/** Everything in the response that is computed from follower hours. Pure, so tests can run it on the full history. */
export function growthFromHours(hours: HourPoint[], resolved: GrowthRange, tz: string, now: number, firstPointAt: number) {
  const points = bucketPoints(hours, resolved, tz, now, firstPointAt);
  const current = hours[hours.length - 1]?.followers ?? null;
  const change = points.length >= 2 ? points[points.length - 1].followers - points[0].followers : null;
  const comparison = compareToUsual(dailyPoints(hours, tz, now), resolved, now, firstPointAt);

  // 7-day home summary: change from the first point at or after max(now-7d, firstPointAt).
  const sevenStart = Math.max(now - 7 * DAY_MS, firstPointAt);
  const sevenBase = hours.find((h) => h.hour >= sevenStart);
  const latest = hours[hours.length - 1];
  const change7d = sevenBase && latest ? latest.followers - sevenBase.followers : null;
  return {
    points,
    current,
    change,
    comparison,
    change7d,
    days: dayRows(hours, resolved, tz, now, firstPointAt),
    hasRebuilt: points.some((p) => p.rebuilt),
  };
}

/** Margin around each offset change where every hour is read, so a day split by the change is never judged from candidates alone. */
const TRANSITION_MARGIN_MS = 48 * 60 * MIN_MS;

export async function loadGrowth(
  db: D1Database,
  range: string | null,
  tzParam: string | null,
  now: number,
): Promise<GrowthResponse> {
  const requested = parseRange(range);
  // Round trip 1: what decides which hours to read (account zone, first hour) and the posts, found without an id by subquery.
  // Posts are bound conservatively (the resolved range is never longer than the requested one) and trimmed below.
  const postsFrom = requested === 'all' ? 0 : now - RANGE_DAYS[requested] * DAY_MS - 60 * MIN_MS;
  const [acctRes, firstRes, recRes, postsRes] = await db.batch([
    db.prepare(GROWTH_ACCOUNT_SQL),
    db.prepare(GROWTH_FIRST_FOLLOWER_HOUR_SQL),
    db.prepare(GROWTH_FIRST_RECORDED_HOUR_SQL),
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
  const firstPointAt = (firstRes.results as { h: number | null }[])[0]?.h ?? null;
  if (firstPointAt === null) return empty;
  const recRow = (recRes.results as { h: number }[])[0];

  const enabled = enabledRanges(firstPointAt, now);
  const resolved = enabled.includes(requested) ? requested : defaultRange(enabled, null);
  const startAt = rangeStart(resolved, firstPointAt, now);

  // Posts in range, then the snapshots findMoments needs. Already read in round trip 1.
  type PostRow = { id: string; posted_at: number; media_product_type: string | null; thumbnail_url: string | null };
  // postsFrom <= postLo always: the resolved range is never longer than the requested one (an unavailable range falls back to a shorter one).
  const postLo = startAt - 60 * MIN_MS;
  const postRows = (postsRes.results as PostRow[]).filter((p) => p.posted_at >= postLo);
  const toRefs = (rows: PostRow[]): PostRef[] => rows.map((p) => ({
    id: p.id,
    postedAt: p.posted_at,
    type: postType(p.media_product_type),
    thumbnailUrl: p.thumbnail_url,
  }));
  const allPosts = toRefs(postRows);
  const posts = allPosts.filter((p) => p.postedAt >= startAt);

  // Round trip 2: the follower hours the response needs, and the snapshots (neither depends on the other).
  // All pipeline outputs use every hour of the last 7 days, plus one value per local day (and source) before that,
  // so read those hours in full and, for older history, only each day's last hour under every offset the zone had.
  const { offsets, transitions } = utcOffsetsBetween(tz, firstPointAt, now + 2 * DAY_MS);
  const ranges: [number, number][] = [[now - 7 * DAY_MS, Number.MAX_SAFE_INTEGER]];
  for (const t of transitions) ranges.push([t - TRANSITION_MARGIN_MS, t + TRANSITION_MARGIN_MS]);
  const stmts: D1PreparedStatement[] = [db.prepare(growthFollowerHoursSql(offsets, ranges))];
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
  const out = await db.batch(stmts);
  const hours: HourPoint[] = (out[0].results as { hour: number; followers: number; source: string }[]).map((r) => ({
    hour: r.hour,
    followers: r.followers,
    rebuilt: r.source === 'rebuilt',
  }));
  const snaps = new Map<number, Snapshot>();
  for (const r of out.slice(1)) for (const s of r.results as Snapshot[]) snaps.set(s.t, { t: s.t, followers: s.followers });
  const moments = findMoments([...snaps.values()], allPosts, startAt, now);

  const h = growthFromHours(hours, resolved, tz, now, firstPointAt);
  return {
    now,
    range: resolved,
    tz,
    enabledRanges: enabled,
    firstRecordedAt: recRow?.h ?? null,
    firstPointAt,
    rangeStartAt: startAt,
    current: h.current,
    change: h.change,
    comparison: h.comparison,
    points: h.points,
    posts,
    moments,
    days: h.days,
    hasRebuilt: h.hasRebuilt,
    homeSummary: { current: h.current, change7d: h.change7d, sinceStart: now - firstPointAt < 7 * DAY_MS },
  };
}
