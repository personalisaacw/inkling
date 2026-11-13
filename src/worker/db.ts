import type { IgMedia, IgMediaInsights, IgProfile } from './ig/client';

const MIN_MS = 60_000;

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

/** Inserts a new media row; returns true when it was new. Existing rows are left untouched. */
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
  return (res.meta.changes ?? 0) > 0;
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
      `INSERT OR IGNORE INTO media_snapshot (media_id, captured_at, capture_minute, minutes_since_post, views, reach, likes, comments, shares, saved, total_interactions, follows, profile_visits, raw)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
      JSON.stringify(raw ?? null),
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
  const rawJson = JSON.stringify(raw ?? null);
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

export async function insertProfileSnapshot(
  db: D1Database,
  accountId: number,
  capturedAt: number,
  p: IgProfile,
): Promise<void> {
  await db
    .prepare(
      `INSERT OR IGNORE INTO account_profile_snapshot (account_id, captured_at, capture_minute, followers_count, follows_count, media_count)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .bind(accountId, capturedAt, Math.floor(capturedAt / MIN_MS), p.followersCount, p.followsCount, p.mediaCount)
    .run();
}

export async function lastMediaCapture(db: D1Database, mediaId: string): Promise<number | null> {
  const r = await db
    .prepare('SELECT MAX(captured_at) AS t FROM media_snapshot WHERE media_id = ?')
    .bind(mediaId)
    .first<{ t: number | null }>();
  return r?.t ?? null;
}

export async function lastAccountCapture(db: D1Database): Promise<number | null> {
  const r = await db
    .prepare('SELECT MAX(captured_at) AS t FROM account_snapshot')
    .first<{ t: number | null }>();
  return r?.t ?? null;
}

export async function lastProfileCapture(db: D1Database): Promise<number | null> {
  const r = await db
    .prepare('SELECT MAX(captured_at) AS t FROM account_profile_snapshot')
    .first<{ t: number | null }>();
  return r?.t ?? null;
}

export async function trackingMedia(db: D1Database): Promise<MediaRow[]> {
  const { results } = await db
    .prepare("SELECT * FROM media WHERE status = 'tracking' ORDER BY posted_at")
    .all<MediaRow>();
  return results;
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
    .prepare(
      `INSERT INTO capture_gap (media_id, expected_at, reason)
       SELECT ?1, ?2, ?3
       WHERE NOT EXISTS (SELECT 1 FROM capture_gap WHERE media_id IS ?1 AND expected_at = ?2 AND reason = ?3)`,
    )
    .bind(mediaId, expectedAt, reason)
    .run();
}

/** Stamps the (single, lowest-id) account with the tick time and error. No-op when no account exists. */
export async function setTickStatus(db: D1Database, at: number, error: string | null): Promise<void> {
  await db
    .prepare('UPDATE account SET last_tick_at = ?, last_error = ? WHERE id = (SELECT MIN(id) FROM account)')
    .bind(at, error)
    .run();
}
