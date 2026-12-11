import type { GrowthResponse } from '../shared/api-types';
import {
  DAY_MS,
  bucketPoints,
  compareToUsual,
  dailyPoints,
  dayRows,
  defaultRange,
  enabledRanges,
  findMoments,
  postType,
  rangeStart,
  type GrowthRange,
  type HourPoint,
  type PostRef,
  type Snapshot,
} from '../shared/growth';
import {
  FIRST_FOLLOWER_HOUR_SQL,
  FIRST_RECORDED_HOUR_SQL,
  FOLLOWER_HOURS_SQL,
  FOLLOWER_SNAP_LATEST_SQL,
  FOLLOWER_SNAP_NEAREST_SQL,
  GROWTH_POSTS_SQL,
} from './db';
import { resolveTimeZone } from './goal';

const MIN_MS = 60_000;
const HOUR_MS = 3_600_000;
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
  const acct = await db
    .prepare('SELECT id, time_zone FROM account ORDER BY id LIMIT 1')
    .first<{ id: number; time_zone: string | null }>();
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
    comparison: null,
    points: [],
    posts: [],
    moments: [],
    days: [],
    hasRebuilt: false,
    homeSummary: { current: null, change7d: null, sinceStart: true },
  };
  if (!acct) return { ...empty, comparison: { kind: 'learning', have: 0, need: 21 } };

  const [firstRow, recRow] = await Promise.all([
    db.prepare(FIRST_FOLLOWER_HOUR_SQL).bind(acct.id).first<{ h: number | null }>(),
    db.prepare(FIRST_RECORDED_HOUR_SQL).bind(acct.id).first<{ h: number }>(),
  ]);
  const firstPointAt = firstRow?.h ?? null;
  if (firstPointAt === null) return { ...empty, comparison: { kind: 'learning', have: 0, need: 21 } };

  const { results } = await db
    .prepare(FOLLOWER_HOURS_SQL)
    .bind(acct.id, 0)
    .all<{ hour: number; followers: number; source: string }>();
  const hours: HourPoint[] = results.map((r) => ({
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

  // Posts in range, then the snapshots findMoments needs.
  const { results: postRows } = await db
    .prepare(GROWTH_POSTS_SQL)
    .bind(acct.id, startAt - 60 * MIN_MS)
    .all<{ id: string; posted_at: number; media_product_type: string | null; thumbnail_url: string | null }>();
  const allPosts: PostRef[] = postRows.map((p) => ({
    id: p.id,
    postedAt: p.posted_at,
    type: postType(p.media_product_type),
    thumbnailUrl: p.thumbnail_url,
  }));
  const posts = allPosts.filter((p) => p.postedAt >= startAt);

  const snaps = new Map<number, Snapshot>();
  const stmts: D1PreparedStatement[] = [];
  // Mirror findMoments' grouping (posts within 60 minutes of the previous one share a moment).
  const groups: PostRef[][] = [];
  for (const p of allPosts) {
    const g = groups[groups.length - 1];
    if (g && p.postedAt - g[g.length - 1].postedAt <= HOUR_MS) g.push(p);
    else groups.push([p]);
  }
  const m = (t: number) => Math.floor(t / MIN_MS);
  for (const g of groups) {
    const first = g[0].postedAt;
    const last = g[g.length - 1].postedAt;
    if (first < startAt) continue;
    const target = last + 48 * HOUR_MS;
    stmts.push(db.prepare(FOLLOWER_SNAP_LATEST_SQL).bind(acct.id, m(first - 30 * MIN_MS), m(first)));
    if (now >= target) {
      stmts.push(
        db.prepare(FOLLOWER_SNAP_NEAREST_SQL).bind(acct.id, m(target - HOUR_MS), m(target + HOUR_MS), m(target)),
      );
    } else {
      stmts.push(db.prepare(FOLLOWER_SNAP_LATEST_SQL).bind(acct.id, 0, m(now)));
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
