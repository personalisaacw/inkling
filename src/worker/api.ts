import { Hono } from 'hono';
import type {
  AccountOverview,
  HealthResponse,
  PostDetail,
  PostSummary,
} from '../shared/api-types';
import { bucketSeries, computeBaseline, minuteSeries, traction } from '../shared/metrics';
import type { AccountPoint, MediaPoint } from '../shared/types';
import { accessAuth, type AccessAuthOptions } from './auth';
import { runTick } from './collector';
import type { MediaRow } from './db';
import type { Env } from './env';

const MIN_MS = 60_000;
const DAY_MS = 86_400_000;

const CAPTIONS = [
  'Behind the scenes of this week’s shoot',
  '3 things I wish I knew before starting out',
  'POV: Monday morning with a deadline',
  'Quick tip that saved me hours this week',
  'Day in my life as a full-time creator',
  'Testing the viral trend so you do not have to',
];

interface SnapRow {
  captured_at: number;
  views: number | null;
  reach: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saved: number | null;
  total_interactions: number | null;
  follows: number | null;
  profile_visits: number | null;
}

function toPoint(r: SnapRow): MediaPoint {
  return {
    t: r.captured_at,
    views: r.views,
    reach: r.reach,
    likes: r.likes,
    comments: r.comments,
    shares: r.shares,
    saved: r.saved,
    totalInteractions: r.total_interactions,
    follows: r.follows,
    profileVisits: r.profile_visits,
  };
}

function summary(m: MediaRow, latest: SnapRow | null, captureCount: number, gapCount: number): PostSummary {
  return {
    id: m.id,
    caption: m.caption,
    permalink: m.permalink,
    thumbnailUrl: m.thumbnail_url,
    mediaProductType: m.media_product_type,
    postedAt: m.posted_at,
    status: m.status,
    latest: latest ? toPoint(latest) : null,
    captureCount,
    gapCount,
  };
}

export function createApp(authOpts: AccessAuthOptions = {}) {
  const app = new Hono<{ Bindings: Env }>();
  app.use('/api/*', accessAuth(authOpts));

  app.get('/api/health', async (c) => {
    const demo = c.env.DEMO_MODE === 'true';
    const row = await c.env.DB.prepare(
      'SELECT last_tick_at, last_error, token_expires_at FROM account ORDER BY id LIMIT 1',
    ).first<{ last_tick_at: number | null; last_error: string | null; token_expires_at: number | null }>();
    const lastTickAt = row?.last_tick_at ?? null;
    const fresh = lastTickAt !== null && Date.now() - lastTickAt <= 5 * MIN_MS;
    const body: HealthResponse = {
      ok: (row?.last_error ?? null) === null && (demo || fresh),
      demo,
      lastTickAt,
      lastError: row?.last_error ?? null,
      tokenExpiresAt: row?.token_expires_at ?? null,
    };
    return c.json(body);
  });

  app.get('/api/posts', async (c) => {
    const db = c.env.DB;
    const { results } = await db
      .prepare('SELECT * FROM media ORDER BY posted_at DESC LIMIT 50')
      .all<MediaRow>();
    const out: PostSummary[] = [];
    for (const m of results) {
      const latest = await db
        .prepare('SELECT * FROM media_snapshot WHERE media_id = ? ORDER BY captured_at DESC LIMIT 1')
        .bind(m.id)
        .first<SnapRow>();
      const n = await db
        .prepare('SELECT COUNT(*) AS n FROM media_snapshot WHERE media_id = ?')
        .bind(m.id)
        .first<{ n: number }>();
      const g = await db
        .prepare('SELECT COUNT(*) AS n FROM capture_gap WHERE media_id = ?')
        .bind(m.id)
        .first<{ n: number }>();
      out.push(summary(m, latest, n?.n ?? 0, g?.n ?? 0));
    }
    return c.json(out);
  });

  app.get('/api/posts/:id', async (c) => {
    const db = c.env.DB;
    const m = await db.prepare('SELECT * FROM media WHERE id = ?').bind(c.req.param('id')).first<MediaRow>();
    if (!m) return c.json({ error: 'not_found' }, 404);

    const { results: snaps } = await db
      .prepare('SELECT * FROM media_snapshot WHERE media_id = ? ORDER BY captured_at')
      .bind(m.id)
      .all<SnapRow>();
    const media = snaps.map(toPoint);
    const latest = snaps.length ? snaps[snaps.length - 1] : null;

    const { results: acct } = await db
      .prepare(
        `SELECT capture_minute, MIN(captured_at) AS captured_at, MIN(window_since) AS window_since,
                MAX(CASE WHEN breakdown_value = 'FOLLOWER' THEN value END) AS follower,
                MAX(CASE WHEN breakdown_value = 'NON_FOLLOWER' THEN value END) AS non_follower
         FROM account_snapshot
         WHERE account_id = ? AND metric = 'views' AND captured_at BETWEEN ? AND ?
         GROUP BY capture_minute ORDER BY capture_minute`,
      )
      .bind(m.account_id, m.posted_at - 60 * MIN_MS, m.posted_at + 60 * MIN_MS)
      .all<{ captured_at: number; window_since: number; follower: number | null; non_follower: number | null }>();
    const account: AccountPoint[] = acct.map((r) => ({
      t: r.captured_at,
      windowSince: r.window_since,
      follower: r.follower,
      nonFollower: r.non_follower,
    }));

    const next = await db
      .prepare('SELECT posted_at FROM media WHERE account_id = ? AND posted_at > ? ORDER BY posted_at LIMIT 1')
      .bind(m.account_id, m.posted_at)
      .first<{ posted_at: number }>();
    const nextPostAt = next?.posted_at ?? null;

    const { results: gaps } = await db
      .prepare('SELECT expected_at, reason FROM capture_gap WHERE media_id = ? ORDER BY expected_at')
      .bind(m.id)
      .all<{ expected_at: number; reason: string }>();

    const baseline = computeBaseline(account, m.posted_at);
    const minute = minuteSeries(m.posted_at, media, account, baseline, nextPostAt);
    const ageMin = (Date.now() - m.posted_at) / MIN_MS;
    const started = (b: { start: number }) => b.start < ageMin;
    const fiveMin = media.length ? bucketSeries(m.posted_at, media, 60, 720, 5).filter(started) : [];
    const hourly = media.length ? bucketSeries(m.posted_at, media, 720, 3600, 60).filter(started) : [];

    const body: PostDetail = {
      post: summary(m, latest, snaps.length, gaps.length),
      minute,
      fiveMin,
      hourly,
      traction: traction(minute, latest ? toPoint(latest) : null),
      gaps: gaps.map((g) => ({ expectedAt: g.expected_at, reason: g.reason })),
    };
    return c.json(body);
  });

  app.get('/api/account/overview', async (c) => {
    const db = c.env.DB;
    const acct = await db
      .prepare('SELECT id, username FROM account ORDER BY id LIMIT 1')
      .first<{ id: number; username: string | null }>();
    if (!acct) {
      const empty: AccountOverview = {
        username: null,
        followers: [],
        latestFollowers: null,
        mediaCount: null,
        recentViews: null,
      };
      return c.json(empty);
    }
    const { results: prof } = await db
      .prepare(
        `SELECT captured_at, followers_count FROM account_profile_snapshot
         WHERE account_id = ? AND captured_at >= ? AND followers_count IS NOT NULL ORDER BY captured_at`,
      )
      .bind(acct.id, Date.now() - 30 * DAY_MS)
      .all<{ captured_at: number; followers_count: number }>();
    const newest = await db
      .prepare(
        'SELECT followers_count, media_count FROM account_profile_snapshot WHERE account_id = ? ORDER BY captured_at DESC LIMIT 1',
      )
      .bind(acct.id)
      .first<{ followers_count: number | null; media_count: number | null }>();
    const recent = await db
      .prepare(
        `SELECT MIN(window_since) AS window_since,
                MAX(CASE WHEN breakdown_value = 'FOLLOWER' THEN value END) AS follower,
                MAX(CASE WHEN breakdown_value = 'NON_FOLLOWER' THEN value END) AS non_follower
         FROM account_snapshot
         WHERE account_id = ? AND metric = 'views' AND breakdown_value IN ('FOLLOWER', 'NON_FOLLOWER')
           AND capture_minute = (SELECT MAX(capture_minute) FROM account_snapshot
                                 WHERE account_id = ? AND metric = 'views' AND breakdown_value IN ('FOLLOWER', 'NON_FOLLOWER'))
         GROUP BY capture_minute`,
      )
      .bind(acct.id, acct.id)
      .first<{ window_since: number; follower: number | null; non_follower: number | null }>();
    const body: AccountOverview = {
      username: acct.username,
      followers: prof.map((p) => ({ t: p.captured_at, count: p.followers_count })),
      latestFollowers: newest?.followers_count ?? null,
      mediaCount: newest?.media_count ?? null,
      recentViews: recent
        ? { follower: recent.follower, nonFollower: recent.non_follower, windowSince: recent.window_since }
        : null,
    };
    return c.json(body);
  });

  app.post('/api/demo/simulate-post', async (c) => {
    if (c.env.DEMO_MODE !== 'true') return c.json({ error: 'not_found' }, 404);
    const now = Date.now();
    const id = `demo-${now}`;
    const seed = Math.floor(Math.random() * 1_000_000);
    const type = Math.random() < 0.5 ? 'REELS' : 'FEED';
    const caption = CAPTIONS[Math.floor(Math.random() * CAPTIONS.length)];
    await c.env.DB.prepare(
      'INSERT INTO demo_media (id, posted_at, seed, media_product_type, caption) VALUES (?, ?, ?, ?, ?)',
    )
      .bind(id, now, seed, type, caption)
      .run();
    return c.json({ id });
  });

  app.post('/api/demo/tick', async (c) => {
    if (c.env.DEMO_MODE !== 'true') return c.json({ error: 'not_found' }, 404);
    return c.json(await runTick(c.env, Date.now()));
  });

  return app;
}
