import { scrubSecrets, type IgComment, type IgMedia, type IgMediaInsights, type IgProfile } from './ig/client';
import { CAPTURE_END_MIN } from '../shared/schedule';

const MIN_MS = 60_000;
export const HOUR_MS = 3_600_000;

export interface MediaRow {
  id: string;
  account_id: number;
  media_type: string | null;
  media_product_type: string | null;
  caption: string | null;
  permalink: string | null;
  thumbnail_url: string | null;
  posted_at: number;
  detected_at: number;
  status: string;
  comments_fetched_at: number | null;
  comments_error: string | null;
  length_ms: number | null;
  length_attempts: number;
  length_tried_at: number | null;
  backfill_skip_rate: number | null;
  backfill_avg_watch_ms: number | null;
  backfill_at: number | null;
  backfill_attempts: number;
  backfill_tried_at: number | null;
}

/** Returns the id of the first account row, inserting a placeholder (ig_user_id NULL) when the table is empty. */
export async function ensureAccountRow(db: D1Database, now: number): Promise<number> {
  // One atomic statement, so concurrent first runs cannot both insert a placeholder.
  await db
    .prepare('INSERT INTO account (created_at) SELECT ? WHERE NOT EXISTS (SELECT 1 FROM account)')
    .bind(now)
    .run();
  const row = await db.prepare('SELECT id FROM account ORDER BY id LIMIT 1').first<{ id: number }>();
  return row!.id;
}

/** Upserts by ig_user_id; adopts a lone placeholder row (null ig_user_id) before inserting. Never touches token fields. */
export async function upsertAccount(
  db: D1Database,
  igUserId: string,
  username: string,
  now: number,
): Promise<number> {
  const byIg = await db
    .prepare('SELECT id FROM account WHERE ig_user_id = ?')
    .bind(igUserId)
    .first<{ id: number }>();
  if (byIg) {
    await db.prepare('UPDATE account SET username = ? WHERE id = ?').bind(username, byIg.id).run();
    return byIg.id;
  }
  const placeholder = await db
    .prepare('SELECT id FROM account WHERE ig_user_id IS NULL ORDER BY id LIMIT 1')
    .first<{ id: number }>();
  if (placeholder) {
    await db
      .prepare('UPDATE account SET ig_user_id = ?, username = ? WHERE id = ?')
      .bind(igUserId, username, placeholder.id)
      .run();
    return placeholder.id;
  }
  const res = await db
    .prepare('INSERT INTO account (ig_user_id, username, created_at) VALUES (?, ?, ?)')
    .bind(igUserId, username, now)
    .run();
  return res.meta.last_row_id as number;
}

/**
 * Inserts a new media row and returns true; for an existing row returns false after refreshing its
 * thumbnail, caption and permalink (CDN links expire and change when a cover is edited).
 * Newness comes from the INSERT OR IGNORE change count: an ON CONFLICT DO UPDATE reports 1 change either way.
 */
export async function upsertMedia(
  db: D1Database,
  accountId: number,
  m: IgMedia,
  detectedAt: number,
): Promise<boolean> {
  const res = await db
    .prepare(
      `INSERT OR IGNORE INTO media (id, account_id, media_type, media_product_type, caption, permalink, thumbnail_url, posted_at, detected_at, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'tracking')`,
    )
    .bind(
      m.id,
      accountId,
      m.mediaType,
      m.mediaProductType,
      m.caption,
      m.permalink,
      m.thumbnailUrl,
      m.timestamp,
      detectedAt,
    )
    .run();
  if ((res.meta.changes ?? 0) > 0) return true;
  await refreshMediaThumbnails(db, [m]);
  return false;
}

/** Updates thumbnail, caption and permalink of rows that already exist; unknown ids are ignored and unchanged rows are not written. Returns rows updated. */
export async function refreshMediaThumbnails(
  db: D1Database,
  items: { id: string; caption: string | null; permalink: string | null; thumbnailUrl: string | null }[],
): Promise<number> {
  if (items.length === 0) return 0;
  const stmt = db.prepare(
    `UPDATE media SET thumbnail_url = COALESCE(?1, thumbnail_url), permalink = COALESCE(?2, permalink), caption = ?3
     WHERE id = ?4 AND (thumbnail_url IS NOT COALESCE(?1, thumbnail_url) OR permalink IS NOT COALESCE(?2, permalink) OR caption IS NOT ?3)`,
  );
  const results = await db.batch(items.map((i) => stmt.bind(i.thumbnailUrl, i.permalink, i.caption, i.id)));
  return results.reduce((n, r) => n + (r.meta.changes ?? 0), 0);
}

export async function insertMediaSnapshot(
  db: D1Database,
  mediaId: string,
  capturedAt: number,
  minutesSincePost: number,
  d: IgMediaInsights,
  raw: unknown,
): Promise<void> {
  await db
    .prepare(
      `INSERT OR IGNORE INTO media_snapshot (media_id, captured_at, capture_minute, minutes_since_post, views, reach, likes, comments, shares, saved, total_interactions, follows, profile_visits, skip_rate, avg_watch_ms, total_watch_ms, reposts, raw)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      mediaId,
      capturedAt,
      Math.floor(capturedAt / MIN_MS),
      minutesSincePost,
      d.views,
      d.reach,
      d.likes,
      d.comments,
      d.shares,
      d.saved,
      d.totalInteractions,
      d.follows,
      d.profileVisits,
      d.skipRate,
      d.avgWatchMs,
      d.totalWatchMs,
      d.reposts,
      scrubSecrets(JSON.stringify(raw ?? null)),
    )
    .run();
}

export async function insertAccountSnapshots(
  db: D1Database,
  accountId: number,
  capturedAt: number,
  windowSince: number,
  windowUntil: number,
  v: { follower: number | null; nonFollower: number | null },
  raw: unknown,
): Promise<void> {
  const sql = `INSERT OR IGNORE INTO account_snapshot (account_id, captured_at, capture_minute, window_since, window_until, metric, breakdown_value, value, raw)
    VALUES (?, ?, ?, ?, ?, 'views', ?, ?, ?)`;
  const minute = Math.floor(capturedAt / MIN_MS);
  const rawJson = scrubSecrets(JSON.stringify(raw ?? null));
  await db.batch(
    (
      [
        ['FOLLOWER', v.follower],
        ['NON_FOLLOWER', v.nonFollower],
      ] as const
    ).map(([label, value]) =>
      db.prepare(sql).bind(accountId, capturedAt, minute, windowSince, windowUntil, label, value, rawJson),
    ),
  );
}

const UPSERT_FOLLOWER_HOUR_SQL = `INSERT INTO follower_hour (account_id, hour, followers, source) VALUES (?, ?, ?, ?)
       ON CONFLICT(account_id, hour) DO UPDATE SET followers=excluded.followers, source=excluded.source
       WHERE follower_hour.source='rebuilt' OR excluded.source='recorded'`;

/** A recorded write always wins; a rebuilt write never replaces a recorded row. */
export async function upsertFollowerHour(
  db: D1Database,
  accountId: number,
  hour: number,
  followers: number,
  source: 'recorded' | 'rebuilt',
): Promise<void> {
  await db.prepare(UPSERT_FOLLOWER_HOUR_SQL).bind(accountId, hour, followers, source).run();
}

export async function insertProfileSnapshot(
  db: D1Database,
  accountId: number,
  capturedAt: number,
  p: IgProfile,
): Promise<void> {
  const insert = db
    .prepare(
      `INSERT OR IGNORE INTO account_profile_snapshot (account_id, captured_at, capture_minute, followers_count, follows_count, media_count)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .bind(accountId, capturedAt, Math.floor(capturedAt / MIN_MS), p.followersCount, p.followsCount, p.mediaCount);
  const statements = [insert];
  if (p.followersCount !== null) {
    const hour = Math.floor(capturedAt / HOUR_MS) * HOUR_MS;
    statements.push(db.prepare(UPSERT_FOLLOWER_HOUR_SQL).bind(accountId, hour, p.followersCount, 'recorded'));
  }
  await db.batch(statements);
}

// Same statement as the backfill at the end of migrations/0009_follower_growth.sql (a test keeps them identical).
export const FOLLOWER_HOUR_BACKFILL_SQL = `INSERT INTO follower_hour SELECT account_id, (capture_minute/60)*3600000, followers_count, 'recorded' FROM account_profile_snapshot s WHERE followers_count IS NOT NULL AND capture_minute = (SELECT MAX(capture_minute) FROM account_profile_snapshot t WHERE t.account_id=s.account_id AND t.capture_minute BETWEEN (s.capture_minute/60)*60 AND (s.capture_minute/60)*60+59 AND t.followers_count IS NOT NULL);`;
export const FOLLOWER_HOURS_SQL =
  'SELECT hour, followers, source FROM follower_hour WHERE account_id = ? AND hour >= ? ORDER BY hour';
export const FIRST_FOLLOWER_HOUR_SQL = 'SELECT MIN(hour) AS h FROM follower_hour WHERE account_id = ?';
export const FIRST_RECORDED_HOUR_SQL =
  "SELECT hour AS h, followers FROM follower_hour WHERE account_id = ? AND source='recorded' ORDER BY hour LIMIT 1";

export const FOLLOWER_AT_HOUR_SQL = 'SELECT followers FROM follower_hour WHERE account_id = ? AND hour = ?';
export const GET_FOLLOWER_REBUILD_SQL = 'SELECT follower_rebuild AS s FROM account WHERE id = ?';
export const SET_FOLLOWER_REBUILD_SQL = 'UPDATE account SET follower_rebuild = ? WHERE id = ?';

/** Growth endpoint, first round trip: the same reads as above, with the account found by subquery so no id is needed up front. */
// The follower and post reads use MIN(id) rather than ORDER BY id LIMIT 1: same row, but the planner searches instead of scanning account.
const FIRST_ACCOUNT_ID = '(SELECT MIN(id) FROM account)';
export const GROWTH_ACCOUNT_SQL = 'SELECT id, time_zone FROM account ORDER BY id LIMIT 1';
export const GROWTH_FIRST_FOLLOWER_HOUR_SQL = FIRST_FOLLOWER_HOUR_SQL.replace('account_id = ?', `account_id = ${FIRST_ACCOUNT_ID}`);
export const GROWTH_FIRST_RECORDED_HOUR_SQL = FIRST_RECORDED_HOUR_SQL.replace('account_id = ?', `account_id = ${FIRST_ACCOUNT_ID}`);
const DAY_MS_SQL = '86400000';
/**
 * The follower hours Growth needs, in one scan: every hour in the given [lo, hi] ranges, plus for each UTC offset the last hour
 * of each (local day, source), which are the only older hours `dailyPoints` can pick. `offsets` and `ranges` are numbers
 * computed in code (inlined after an integer check), so one statement serves any number of them.
 */
export function growthFollowerHoursSql(offsets: number[], ranges: [number, number][]): string {
  const int = (n: number) => {
    if (!Number.isSafeInteger(n)) throw new Error('growthFollowerHoursSql: not an integer');
    return String(n);
  };
  if (!offsets.length) throw new Error('growthFollowerHoursSql: needs at least one offset');
  const flags = offsets.map(
    (o, i) => `hour = MAX(hour) OVER (PARTITION BY source, (hour + ${int(o)}) / ${DAY_MS_SQL}) AS k${i}`,
  );
  const keep = [...offsets.map((_, i) => `k${i}`), ...ranges.map(([lo, hi]) => `(hour >= ${int(lo)} AND hour <= ${int(hi)})`)];
  return `SELECT hour, followers, source FROM (SELECT hour, followers, source, ${flags.join(', ')} FROM follower_hour WHERE account_id = ${FIRST_ACCOUNT_ID}) WHERE ${keep.join(' OR ')} ORDER BY hour`;
}
export const GROWTH_POSTS_SQL =
  'SELECT id, posted_at, media_product_type, thumbnail_url FROM media WHERE account_id = ? AND posted_at >= ? ORDER BY posted_at';
export const GROWTH_POSTS_FIRST_ACCOUNT_SQL = GROWTH_POSTS_SQL.replace('account_id = ?', `account_id = ${FIRST_ACCOUNT_ID}`);
/** Latest follower count captured in [from, to] ms (minute bounds keep the PK prefix in play). */
export const FOLLOWER_SNAP_LATEST_SQL =
  'SELECT captured_at AS t, followers_count AS followers FROM account_profile_snapshot WHERE account_id = ? AND capture_minute BETWEEN ? AND ? AND captured_at BETWEEN ? AND ? AND followers_count IS NOT NULL ORDER BY capture_minute DESC LIMIT 1';
/** Follower count captured nearest to a target ms, within [from, to] ms. */
export const FOLLOWER_SNAP_NEAREST_SQL =
  'SELECT captured_at AS t, followers_count AS followers FROM account_profile_snapshot WHERE account_id = ? AND capture_minute BETWEEN ? AND ? AND captured_at BETWEEN ? AND ? AND followers_count IS NOT NULL ORDER BY ABS(captured_at - ?) LIMIT 1';

// Hot queries. All go through a primary-key prefix or an index (see tests/worker/query-plans.test.ts)
// so D1 rows-read stays far below the free-plan 5M/day cap.
const LAST_MEDIA_SQL =
  'SELECT captured_at AS t FROM media_snapshot WHERE media_id = ? ORDER BY capture_minute DESC LIMIT 1';
const LAST_ACCOUNT_SQL =
  "SELECT captured_at AS t FROM account_snapshot WHERE account_id = ? AND metric = 'views' ORDER BY capture_minute DESC LIMIT 1";
const LAST_ACCOUNT_WINDOW_SQL =
  "SELECT window_since AS w FROM account_snapshot WHERE account_id = ? AND metric = ? ORDER BY capture_minute DESC, window_since DESC LIMIT 1";
const LAST_PROFILE_SQL =
  'SELECT captured_at AS t FROM account_profile_snapshot WHERE account_id = ? ORDER BY capture_minute DESC LIMIT 1';
const GAP_INSERT_SQL = `INSERT INTO capture_gap (media_id, expected_at, reason)
       SELECT ?1, ?2, ?3
       WHERE NOT EXISTS (SELECT 1 FROM capture_gap WHERE media_id IS ?1 AND expected_at = ?2 AND reason = ?3)`;
const LATEST_ERROR_GAP_SQL =
  "SELECT expected_at AS t FROM capture_gap WHERE media_id = ? AND reason LIKE 'error:%' ORDER BY expected_at DESC LIMIT 1";

export async function lastMediaCapture(db: D1Database, mediaId: string): Promise<number | null> {
  const r = await db.prepare(LAST_MEDIA_SQL).bind(mediaId).first<{ t: number }>();
  return r?.t ?? null;
}

const LAST_PROFILE_VIEWS_SQL =
  "SELECT captured_at AS t FROM account_snapshot WHERE account_id = ? AND metric = 'profile_views' ORDER BY capture_minute DESC LIMIT 1";

/** Time of the newest profile_views capture, or null. */
export async function lastProfileViewsCapture(db: D1Database, accountId: number): Promise<number | null> {
  const r = await db.prepare(LAST_PROFILE_VIEWS_SQL).bind(accountId).first<{ t: number }>();
  return r?.t ?? null;
}

/** Stores a profile_views running total for the Pacific day that began at `windowSince`; a null value marks a failed or empty attempt, so the hourly gate still applies. */
export async function insertProfileViews(
  db: D1Database,
  accountId: number,
  capturedAt: number,
  windowSince: number,
  windowUntil: number,
  value: number | null,
  raw: unknown,
): Promise<void> {
  await db
    .prepare(
      `INSERT OR IGNORE INTO account_snapshot (account_id, captured_at, capture_minute, window_since, window_until, metric, breakdown_value, value, raw)
       VALUES (?, ?, ?, ?, ?, 'profile_views', '', ?, ?)`,
    )
    .bind(accountId, capturedAt, Math.floor(capturedAt / MIN_MS), windowSince, windowUntil, value, scrubSecrets(JSON.stringify(raw ?? null)))
    .run();
}

/** Records the outcome of one Reel length lookup: the length when found, one more attempt, and when it was made. */
export async function setReelLength(db: D1Database, mediaId: string, lengthMs: number | null, now: number): Promise<void> {
  await db
    .prepare(
      `UPDATE media SET
         length_ms = CASE WHEN length_source = 'manual' THEN length_ms ELSE COALESCE(?1, length_ms) END,
         length_source = CASE WHEN length_source = 'manual' THEN length_source WHEN ?1 IS NOT NULL THEN 'file' ELSE length_source END,
         length_attempts = length_attempts + 1, length_tried_at = ?2 WHERE id = ?3`,
    )
    .bind(lengthMs, now, mediaId)
    .run();
}

/** The owner's own entry for a Reel's length: ms stored with source 'manual'; null clears both (attempt counters untouched). */
export async function setManualLength(db: D1Database, mediaId: string, lengthMs: number | null): Promise<void> {
  await db
    .prepare('UPDATE media SET length_ms = ?, length_source = ? WHERE id = ?')
    .bind(lengthMs, lengthMs === null ? null : 'manual', mediaId)
    .run();
}

/**
 * Finished Reels that never had a watch-time reading and are due another try: fewer than 3 attempts, the last one at
 * least 60 minutes ago. Newest first, at most 2 (the per-tick cap).
 */
export async function backfillCandidates(db: D1Database, now: number): Promise<{ id: string }[]> {
  const { results } = await db
    .prepare(
      `SELECT id FROM media
       WHERE media_product_type = 'REELS' AND status = 'complete'
         AND backfill_at IS NULL AND backfill_attempts < 3
         AND (backfill_tried_at IS NULL OR backfill_tried_at <= ?)
         AND NOT EXISTS (SELECT 1 FROM media_snapshot s WHERE s.media_id = media.id AND (s.avg_watch_ms IS NOT NULL OR s.skip_rate IS NOT NULL))
       ORDER BY posted_at DESC
       LIMIT 2`,
    )
    .bind(now - 60 * MIN_MS)
    .all<{ id: string }>();
  return results;
}

/** Records one backfill attempt: the values (stamping backfill_at) when Instagram gave at least one, otherwise just the try. */
export async function setBackfill(
  db: D1Database,
  mediaId: string,
  values: { skipRate: number | null; avgWatchMs: number | null } | null,
  now: number,
): Promise<void> {
  const got = values !== null && (values.skipRate !== null || values.avgWatchMs !== null);
  await db
    .prepare(
      `UPDATE media SET backfill_skip_rate = ?, backfill_avg_watch_ms = ?, backfill_at = ?,
         backfill_attempts = backfill_attempts + 1, backfill_tried_at = ? WHERE id = ?`,
    )
    .bind(got ? values.skipRate : null, got ? values.avgWatchMs : null, got ? now : null, now, mediaId)
    .run();
}

export async function lastAccountCapture(db: D1Database, accountId: number): Promise<number | null> {
  const r = await db.prepare(LAST_ACCOUNT_SQL).bind(accountId).first<{ t: number }>();
  return r?.t ?? null;
}

/** window_since of the newest account snapshot of a metric (ties at one minute resolve to the newer window). */
export async function lastAccountWindow(
  db: D1Database,
  accountId: number,
  metric: 'views' | 'profile_views' = 'views',
): Promise<number | null> {
  const r = await db.prepare(LAST_ACCOUNT_WINDOW_SQL).bind(accountId, metric).first<{ w: number }>();
  return r?.w ?? null;
}

export async function lastProfileCapture(db: D1Database, accountId: number): Promise<number | null> {
  const r = await db.prepare(LAST_PROFILE_SQL).bind(accountId).first<{ t: number }>();
  return r?.t ?? null;
}

/** Time of the newest recorded failed attempt (an `error:*` gap) for a media, or null. */
export async function lastErrorGap(db: D1Database, mediaId: string): Promise<number | null> {
  const r = await db.prepare(LATEST_ERROR_GAP_SQL).bind(mediaId).first<{ t: number }>();
  return r?.t ?? null;
}

const ERROR_GAP_COUNT_SQL =
  "SELECT COUNT(*) AS n FROM capture_gap WHERE media_id = ? AND expected_at >= ? AND reason LIKE 'error:%'";

/** Number of recorded failed attempts (`error:*` gaps) for a media at or after `since` (epoch ms). */
export async function errorGapCount(db: D1Database, mediaId: string, since: number): Promise<number> {
  const r = await db.prepare(ERROR_GAP_COUNT_SQL).bind(mediaId, since).first<{ n: number }>();
  return r?.n ?? 0;
}

export async function trackingMedia(db: D1Database): Promise<MediaRow[]> {
  const { results } = await db
    .prepare("SELECT * FROM media WHERE status = 'tracking' ORDER BY posted_at")
    .all<MediaRow>();
  return results;
}

/** Replaces the post's stored comments with this list and stamps the fetch time; clears any earlier error. */
export async function replaceComments(
  db: D1Database,
  mediaId: string,
  comments: IgComment[],
  now: number,
): Promise<void> {
  const ins = db.prepare(
    'INSERT OR REPLACE INTO media_comment (media_id, comment_id, username, text, like_count, commented_at) VALUES (?, ?, ?, ?, ?, ?)',
  );
  await db.batch([
    db.prepare('DELETE FROM media_comment WHERE media_id = ?').bind(mediaId),
    ...comments.map((c) => ins.bind(mediaId, c.id, c.username, c.text, c.likeCount, c.timestamp)),
    db.prepare('UPDATE media SET comments_fetched_at = ?, comments_error = NULL WHERE id = ?').bind(now, mediaId),
  ]);
}

/** Records a failed comments fetch on the post (stored comments are kept). Never touches capture gaps or account status. */
export async function setCommentsError(
  db: D1Database,
  mediaId: string,
  kind: 'permission' | 'other',
  now: number,
): Promise<void> {
  await db
    .prepare('UPDATE media SET comments_fetched_at = ?, comments_error = ? WHERE id = ?')
    .bind(now, kind, mediaId)
    .run();
}

export async function markComplete(db: D1Database, mediaId: string): Promise<void> {
  await db.prepare("UPDATE media SET status = 'complete' WHERE id = ?").bind(mediaId).run();
}

/** Records a gap once per (media, expected_at, reason). */
export async function recordGap(
  db: D1Database,
  mediaId: string | null,
  expectedAt: number,
  reason: string,
): Promise<void> {
  await db
    .prepare(GAP_INSERT_SQL)
    .bind(mediaId, expectedAt, scrubSecrets(reason))
    .run();
}

/** Stamps the (single, lowest-id) account with the tick time and error. No-op when no account exists. */
export async function setTickStatus(db: D1Database, at: number, error: string | null): Promise<void> {
  await db
    .prepare('UPDATE account SET last_tick_at = ?, last_error = ? WHERE id = (SELECT MIN(id) FROM account)')
    .bind(at, error === null ? null : scrubSecrets(error))
    .run();
}

export interface AccountState {
  id: number;
  ig_user_id: string | null;
  token_env_hash: string | null;
  backoff_until: number | null;
  backoff_step: number;
  last_error: string | null;
}

export async function accountState(db: D1Database): Promise<AccountState | null> {
  return db
    .prepare(
      'SELECT id, ig_user_id, token_env_hash, backoff_until, backoff_step, last_error FROM account ORDER BY id LIMIT 1',
    )
    .first<AccountState>();
}

/**
 * Counts one more pause: step + 1, calls paused for 5, 30, then 60 minutes (the schedule's backoffMinutes table),
 * and the message stored as last_error. One statement, so overlapping runs cannot lose an increment.
 * Returns the stored message.
 */
export async function startBackoff(db: D1Database, id: number, now: number, reason: string): Promise<string> {
  const delayMs = 'CASE backoff_step WHEN 0 THEN 300000 WHEN 1 THEN 1800000 ELSE 3600000 END';
  const row = await db
    .prepare(
      `UPDATE account SET
         backoff_step = backoff_step + 1,
         backoff_until = ?1 + ${delayMs},
         last_error = ?2 || CASE WHEN substr(?2, -1) IN ('.', '!', '?') THEN '' ELSE '.' END || ' Instagram calls are paused until ' || strftime('%Y-%m-%d %H:%M', (?1 + ${delayMs}) / 1000, 'unixepoch') || ' UTC.',
         last_tick_at = ?1
       WHERE id = ?3 RETURNING last_error`,
    )
    .bind(now, scrubSecrets(reason), id)
    .first<{ last_error: string }>();
  return row!.last_error;
}

/** Remembers which views breakdown name works for this account (null forgets it, so the next poll detects again). */
export async function setViewsBreakdown(db: D1Database, id: number, name: string | null): Promise<void> {
  await db.prepare('UPDATE account SET views_breakdown = ? WHERE id = ?').bind(name, id).run();
}

/** A clean run: no pause, step 0, streak 0. */
export async function clearBackoff(db: D1Database, id: number): Promise<void> {
  await db
    .prepare('UPDATE account SET backoff_step = 0, backoff_until = NULL, fail_streak = 0 WHERE id = ?')
    .bind(id)
    .run();
}

/** Adds one to the consecutive-soft-failure streak and returns the new value. */
export async function bumpFailStreak(db: D1Database, id: number): Promise<number> {
  const row = await db
    .prepare('UPDATE account SET fail_streak = fail_streak + 1 WHERE id = ? RETURNING fail_streak')
    .bind(id)
    .first<{ fail_streak: number }>();
  return row!.fail_streak;
}

/** Remembers the hash of the credentials now in use and ends any pause (a new token or user deserves a fresh try). */
export async function adoptTokenHash(db: D1Database, id: number, hash: string): Promise<void> {
  await db
    .prepare('UPDATE account SET token_env_hash = ?, backoff_step = 0, backoff_until = NULL, fail_streak = 0 WHERE id = ?')
    .bind(hash, id)
    .run();
}

// ---- API read queries (explicit columns only: never pull the `raw` payloads) ----

const SNAP_COLS =
  'captured_at, views, reach, likes, comments, shares, saved, total_interactions, follows, profile_visits, skip_rate, avg_watch_ms, reposts';

/** One query for the post list: summary + latest snapshot + capture and gap counts, all via PK/index. */
export const POSTS_SQL = `SELECT m.id, m.caption, m.permalink, m.thumbnail_url, m.media_product_type, m.posted_at, m.status,
  s.captured_at, s.views, s.reach, s.likes, s.comments, s.shares, s.saved, s.total_interactions, s.follows, s.profile_visits,
  (SELECT COUNT(*) FROM media_snapshot c WHERE c.media_id = m.id) AS capture_count,
  (SELECT COUNT(*) FROM capture_gap g WHERE g.media_id = m.id) AS gap_count
FROM (SELECT id, caption, permalink, thumbnail_url, media_product_type, posted_at, status
      FROM media ORDER BY posted_at DESC LIMIT 50) m
LEFT JOIN media_snapshot s ON s.media_id = m.id
  AND s.capture_minute = (SELECT MAX(capture_minute) FROM media_snapshot WHERE media_id = m.id)
ORDER BY m.posted_at DESC`;

export const MEDIA_BY_ID_SQL =
  'SELECT id, account_id, caption, permalink, thumbnail_url, media_product_type, posted_at, status, comments_fetched_at, comments_error, length_ms, length_source, backfill_skip_rate, backfill_avg_watch_ms, backfill_at, backfill_attempts FROM media WHERE id = ?';
export const TOP_COMMENTS_SQL =
  'SELECT username, text, like_count, commented_at FROM media_comment WHERE media_id = ? ORDER BY like_count DESC, commented_at DESC LIMIT 3';
export const POST_SNAPSHOTS_SQL = `SELECT ${SNAP_COLS} FROM media_snapshot WHERE media_id = ? ORDER BY capture_minute`;
export const POST_ACCOUNT_SQL = `SELECT MIN(captured_at) AS captured_at, window_since,
                MAX(CASE WHEN breakdown_value = 'FOLLOWER' THEN value END) AS follower,
                MAX(CASE WHEN breakdown_value = 'NON_FOLLOWER' THEN value END) AS non_follower
         FROM account_snapshot
         WHERE account_id = ? AND capture_minute BETWEEN ? AND ? AND metric = 'views'
         GROUP BY capture_minute, window_since ORDER BY capture_minute, window_since`;
/** Binds: account_id, first capture minute, last capture minute. Profile-visit running totals (a NULL value is a failed hourly call). */
export const PROFILE_VIEWS_SQL = `SELECT captured_at, window_since, value FROM account_snapshot
  WHERE account_id = ? AND capture_minute BETWEEN ? AND ? AND metric = 'profile_views' AND breakdown_value = ''
  ORDER BY capture_minute, window_since`;
/** Binds: account_id, first hour, last hour (epoch ms). */
export const FOLLOWER_RECORDED_RANGE_SQL =
  "SELECT hour, followers FROM follower_hour WHERE account_id = ? AND hour BETWEEN ? AND ? AND source = 'recorded' ORDER BY hour";
export const POST_NEXT_SQL =
  'SELECT posted_at FROM media WHERE account_id = ? AND posted_at > ? ORDER BY posted_at LIMIT 1';
export const POST_GAPS_SQL = 'SELECT expected_at, reason FROM capture_gap WHERE media_id = ? ORDER BY expected_at';
const PREV_MEDIA_15 = `SELECT id, caption, thumbnail_url, media_product_type, posted_at
      FROM media WHERE account_id = ?1 AND posted_at < ?2 ORDER BY posted_at DESC LIMIT 15`;
/** Binds: account_id, posted_at, age minutes, earliest acceptable age. The 15 newest earlier posts with their last snapshot in [earliest, age]; a post with none there gets null values, so a post read late is never compared with an earlier post's earlier final. */
export const PREV_AT_AGE_SQL = `SELECT m.id, m.posted_at, s.views, s.reach, s.likes, s.comments, s.shares, s.saved, s.follows, s.profile_visits
FROM (${PREV_MEDIA_15}) m
LEFT JOIN media_snapshot s ON s.media_id = m.id
  AND s.capture_minute = (SELECT MAX(capture_minute) FROM media_snapshot WHERE media_id = m.id AND minutes_since_post <= ?3 AND minutes_since_post >= ?4)
ORDER BY m.posted_at DESC`;
// 40, not 10: some earlier posts lack the value (new columns, Reels-only metrics) and the usual needs 10 that have it.
/** Binds: account_id, posted_at, age minutes, earliest acceptable age. The 40 newest earlier posts with the values the usual ratios need, from their last snapshot in [earliest, age]; a Reel's one-time fetched watch values fill in where that snapshot has none (or there is no snapshot in range). */
export const PREV_INSIGHT_SQL = `SELECT m.media_product_type, s.views, s.reach, s.shares, s.total_interactions,
  COALESCE(s.skip_rate, m.backfill_skip_rate) AS skip_rate, COALESCE(s.avg_watch_ms, m.backfill_avg_watch_ms) AS avg_watch_ms, m.length_ms
FROM (SELECT id, media_product_type, posted_at, length_ms, backfill_skip_rate, backfill_avg_watch_ms FROM media WHERE account_id = ?1 AND posted_at < ?2 ORDER BY posted_at DESC LIMIT 40) m
LEFT JOIN media_snapshot s ON s.media_id = m.id
  AND s.capture_minute = (SELECT MAX(capture_minute) FROM media_snapshot WHERE media_id = m.id AND minutes_since_post <= ?3 AND minutes_since_post >= ?4)
ORDER BY m.posted_at DESC`;
/** Binds: account_id, posted_at. First-hour views for the same 15 posts, plus the columns SimilarPost needs. */
export const PREV_FIRST_HOUR_SQL = `SELECT m.id, m.caption, m.thumbnail_url, m.media_product_type, m.posted_at, s.captured_at, s.views
FROM (${PREV_MEDIA_15}) m
JOIN media_snapshot s ON s.media_id = m.id AND s.minutes_since_post <= 60
ORDER BY m.posted_at DESC, s.capture_minute`;
/** Binds: account_id, posted_at. Capture ages and views for the 10 newest earlier posts, up to 96 h of each plus the first capture after it (the 96 h point, clamped by the caller). */
export const PREV_CURVES_SQL = `SELECT m.id, m.posted_at, s.minutes_since_post, s.views
FROM (SELECT id, posted_at FROM media WHERE account_id = ?1 AND posted_at < ?2 ORDER BY posted_at DESC LIMIT 10) m
JOIN media_snapshot s ON s.media_id = m.id AND s.minutes_since_post <= ${CAPTURE_END_MIN} + 60 AND s.views IS NOT NULL
ORDER BY m.posted_at DESC, s.capture_minute`;
export const OVERVIEW_NEWEST_PROFILE_SQL =
  'SELECT followers_count, media_count FROM account_profile_snapshot WHERE account_id = ? ORDER BY capture_minute DESC LIMIT 1';
/**
 * Binds: account_id, window_since. Newest non-null row of that window; as_of is the first capture of those
 * same values. capture_minute >= window_since keeps the read to the window (the key puts capture_minute first).
 */
export const OVERVIEW_RECENT_VIEWS_SQL = `SELECT ?2 AS window_since, l.follower, l.non_follower,
  (SELECT MIN(g.captured_at) FROM (SELECT MIN(captured_at) AS captured_at,
         MAX(CASE WHEN breakdown_value = 'FOLLOWER' THEN value END) AS follower,
         MAX(CASE WHEN breakdown_value = 'NON_FOLLOWER' THEN value END) AS non_follower
  FROM account_snapshot
  WHERE account_id = ?1 AND window_since = ?2 AND capture_minute >= ?2 / 60000
    AND metric = 'views' AND breakdown_value IN ('FOLLOWER', 'NON_FOLLOWER')
  GROUP BY capture_minute) g
   WHERE g.follower = l.follower AND g.non_follower = l.non_follower) AS as_of
FROM (SELECT capture_minute, MIN(captured_at) AS captured_at,
         MAX(CASE WHEN breakdown_value = 'FOLLOWER' THEN value END) AS follower,
         MAX(CASE WHEN breakdown_value = 'NON_FOLLOWER' THEN value END) AS non_follower
  FROM account_snapshot
  WHERE account_id = ?1 AND window_since = ?2 AND capture_minute >= ?2 / 60000
    AND metric = 'views' AND breakdown_value IN ('FOLLOWER', 'NON_FOLLOWER')
  GROUP BY capture_minute
  HAVING follower IS NOT NULL AND non_follower IS NOT NULL
  ORDER BY capture_minute DESC LIMIT 1) l`;

/** Queries whose plans are asserted index-only by tests/worker/query-plans.test.ts. */
export const HOT_QUERIES: Record<string, { sql: string; binds: unknown[] }> = {
  lastMediaCapture: { sql: LAST_MEDIA_SQL, binds: ['m'] },
  lastAccountCapture: { sql: LAST_ACCOUNT_SQL, binds: [1] },
  lastAccountWindow: { sql: LAST_ACCOUNT_WINDOW_SQL, binds: [1, 'views'] },
  lastProfileCapture: { sql: LAST_PROFILE_SQL, binds: [1] },
  recordGapDedupe: { sql: GAP_INSERT_SQL, binds: ['m', 1, 'r'] },
  lastErrorGap: { sql: LATEST_ERROR_GAP_SQL, binds: ['m'] },
  errorGapCount: { sql: ERROR_GAP_COUNT_SQL, binds: ['m', 0] },
  postsList: { sql: POSTS_SQL, binds: [] },
  postSnapshots: { sql: POST_SNAPSHOTS_SQL, binds: ['m'] },
  postAccountPoints: { sql: POST_ACCOUNT_SQL, binds: [1, 0, 1] },
  postGaps: { sql: POST_GAPS_SQL, binds: ['m'] },
  topComments: { sql: TOP_COMMENTS_SQL, binds: ['m'] },
  postNext: { sql: POST_NEXT_SQL, binds: [1, 0] },
  prevAtAge: { sql: PREV_AT_AGE_SQL, binds: [1, 1, 5, 0] },
  prevInsight: { sql: PREV_INSIGHT_SQL, binds: [1, 1, 5, 0] },
  profileViews: { sql: PROFILE_VIEWS_SQL, binds: [1, 0, 1] },
  followerRecordedRange: { sql: FOLLOWER_RECORDED_RANGE_SQL, binds: [1, 0, 1] },
  prevFirstHour: { sql: PREV_FIRST_HOUR_SQL, binds: [1, 1] },
  prevCurves: { sql: PREV_CURVES_SQL, binds: [1, 1] },
  overviewNewestProfile: { sql: OVERVIEW_NEWEST_PROFILE_SQL, binds: [1] },
  followerHours: { sql: FOLLOWER_HOURS_SQL, binds: [1, 0] },
  firstFollowerHour: { sql: FIRST_FOLLOWER_HOUR_SQL, binds: [1] },
  firstRecordedHour: { sql: FIRST_RECORDED_HOUR_SQL, binds: [1] },
  upsertFollowerHour: { sql: UPSERT_FOLLOWER_HOUR_SQL, binds: [1, 0, 1, 'recorded'] },
  followerAtHour: { sql: FOLLOWER_AT_HOUR_SQL, binds: [1, 0] },
  getFollowerRebuild: { sql: GET_FOLLOWER_REBUILD_SQL, binds: [1] },
  setFollowerRebuild: { sql: SET_FOLLOWER_REBUILD_SQL, binds: ['done', 1] },
  growthPosts: { sql: GROWTH_POSTS_SQL, binds: [1, 0] },
  growthFirstFollowerHour: { sql: GROWTH_FIRST_FOLLOWER_HOUR_SQL, binds: [] },
  growthFirstRecordedHour: { sql: GROWTH_FIRST_RECORDED_HOUR_SQL, binds: [] },
  growthFollowerHours: { sql: growthFollowerHoursSql([-18_000_000, -14_400_000], [[0, 1]]), binds: [] },
  growthPostsFirstAccount: { sql: GROWTH_POSTS_FIRST_ACCOUNT_SQL, binds: [0] },
  followerSnapLatest: { sql: FOLLOWER_SNAP_LATEST_SQL, binds: [1, 0, 1, 0, 1] },
  followerSnapNearest: { sql: FOLLOWER_SNAP_NEAREST_SQL, binds: [1, 0, 1, 0, 1, 0] },
  overviewRecentViews: { sql: OVERVIEW_RECENT_VIEWS_SQL, binds: [1, 0] },
};
