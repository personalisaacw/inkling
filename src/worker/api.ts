import { Hono } from 'hono';
import { signinHandler } from './signin';
import type {
  AccountOverview,
  GoalSaveBody,
  PreviousPost,
  SimilarPost,
  HealthResponse,
  PostDetail,
  PostSummary,
  RefreshResponse,
} from '../shared/api-types';
import { mostSimilar, viewsCurve, type MetricValues } from '../shared/compare';
import { clampEarlier, pace, usualCurve, USUAL_MAX, END_TOLERANCE_MIN } from '../shared/usual';
import { buildInsight, ESTIMATE_WINDOW_MIN } from '../shared/insights';
import { captures } from '../shared/viewsSeries';
import { bucketSeries, computeBaseline, laterSplit, metaUpdates, minuteSeries, traction, withShares } from '../shared/metrics';
import type { AccountPoint, MediaPoint } from '../shared/types';
import { accessAuth, type AccessAuthOptions } from './auth';
import { runTick } from './collector';
import {
  MEDIA_BY_ID_SQL,
  TOP_COMMENTS_SQL,
  OVERVIEW_NEWEST_PROFILE_SQL,
  OVERVIEW_RECENT_VIEWS_SQL,
  POSTS_SQL,
  PREV_AT_AGE_SQL,
  PREV_CURVES_SQL,
  PREV_FIRST_HOUR_SQL,
  PREV_INSIGHT_SQL,
  setManualLength,
  PROFILE_VIEWS_SQL,
  FOLLOWER_RECORDED_RANGE_SQL,
  POST_ACCOUNT_SQL,
  POST_GAPS_SQL,
  POST_NEXT_SQL,
  POST_SNAPSHOTS_SQL,
} from './db';
import { CAPTURE_END_MIN, pacificMidnight } from '../shared/schedule';
import type { AppEnv } from './env';
import { loadGrowth } from './growth';
import { goalMonthResponse, goalResponse, loadGoalContext, saveGoal } from './goal';
import { isValidTimeZone } from '../shared/goal';

const MIN_MS = 60_000;
const DAY_MS = 86_400_000;
const REFRESH_THROTTLE_MS = 15_000;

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
  skip_rate?: number | null;
  avg_watch_ms?: number | null;
  reposts?: number | null;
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

interface PrevAtAgeRow {
  id: string;
  posted_at: number;
  views: number | null;
  reach: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saved: number | null;
  follows: number | null;
  profile_visits: number | null;
}

interface FirstHourRow {
  id: string;
  caption: string | null;
  thumbnail_url: string | null;
  media_product_type: string | null;
  posted_at: number;
  captured_at: number;
  views: number | null;
}

interface CurveRow {
  id: string;
  posted_at: number;
  minutes_since_post: number;
  views: number;
}

/** The capture grid: every minute to 1 h, every 5 min to 12 h, hourly to 96 h. */
const USUAL_AGES: number[] = [
  ...Array.from({ length: 61 }, (_, i) => i),
  ...Array.from({ length: 132 }, (_, i) => 65 + i * 5),
  ...Array.from({ length: 84 }, (_, i) => 780 + i * 60),
];

interface MediaSummaryRow {
  id: string;
  caption: string | null;
  permalink: string | null;
  thumbnail_url: string | null;
  media_product_type: string | null;
  posted_at: number;
  status: string;
}

type PostListRow = MediaSummaryRow & Partial<SnapRow> & { capture_count: number; gap_count: number };

function summary(m: MediaSummaryRow, latest: SnapRow | null, captureCount: number, gapCount: number): PostSummary {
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
  const app = new Hono<AppEnv>();
  app.get('/signin', signinHandler(authOpts));
  app.use('/api/*', accessAuth(authOpts));

  const FLAG_RE = /^[a-z0-9-]{1,40}$/;

  app.get('/api/me/flags', async (c) => {
    const subject = c.get('subject');
    if (!subject) return c.json({ error: 'no_subject' }, 403);
    const { results } = await c.env.DB.prepare(
      'SELECT flag FROM user_flags WHERE subject = ? ORDER BY set_at ASC, flag ASC',
    )
      .bind(subject)
      .all<{ flag: string }>();
    return c.json({ flags: results.map((r) => r.flag) });
  });

  app.put('/api/me/flags/:flag', async (c) => {
    const subject = c.get('subject');
    if (!subject) return c.json({ error: 'no_subject' }, 403);
    const flag = c.req.param('flag');
    if (!FLAG_RE.test(flag)) return c.json({ error: 'bad_flag' }, 400);
    await c.env.DB.prepare('INSERT OR IGNORE INTO user_flags (subject, flag, set_at) VALUES (?, ?, ?)')
      .bind(subject, flag, Date.now())
      .run();
    return c.body(null, 204);
  });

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
    const { results } = await c.env.DB.prepare(POSTS_SQL).all<PostListRow>();
    const out: PostSummary[] = results.map((r) =>
      summary(r, r.captured_at == null ? null : (r as SnapRow), r.capture_count, r.gap_count),
    );
    return c.json(out);
  });

  app.get('/api/posts/:id', async (c) => {
    const db = c.env.DB;
    const m = await db
      .prepare(MEDIA_BY_ID_SQL)
      .bind(c.req.param('id'))
      .first<MediaSummaryRow & { account_id: number; comments_fetched_at: number | null; comments_error: string | null; length_ms: number | null; length_source: 'file' | 'manual' | null; backfill_skip_rate: number | null; backfill_avg_watch_ms: number | null; backfill_at: number | null; backfill_attempts: number }>();
    if (!m) return c.json({ error: 'not_found' }, 404);

    const { results: snaps } = await db
      .prepare(POST_SNAPSHOTS_SQL)
      .bind(m.id)
      .all<SnapRow>();
    const media = snaps.map(toPoint);
    const latest = snaps.length ? snaps[snaps.length - 1] : null;

    const { results: acct } = await db
      .prepare(POST_ACCOUNT_SQL)
      .bind(
        m.account_id,
        Math.floor((m.posted_at - 120 * MIN_MS) / MIN_MS),
        Math.floor((m.posted_at + (CAPTURE_END_MIN + 120) * MIN_MS) / MIN_MS),
      )
      .all<{ captured_at: number; window_since: number; follower: number | null; non_follower: number | null }>();
    const account: AccountPoint[] = acct.map((r) => ({
      t: r.captured_at,
      windowSince: r.window_since,
      follower: r.follower,
      nonFollower: r.non_follower,
    }));

    const next = await db
      .prepare(POST_NEXT_SQL)
      .bind(m.account_id, m.posted_at)
      .first<{ posted_at: number }>();
    const nextPostAt = next?.posted_at ?? null;

    const { results: gaps } = await db
      .prepare(POST_GAPS_SQL)
      .bind(m.id)
      .all<{ expected_at: number; reason: string }>();

    const updates = metaUpdates(account);
    const baseline = computeBaseline(updates, m.posted_at);
    const sharedUpdates = withShares(updates, baseline, m.posted_at);
    const firstHourUpdates = sharedUpdates.filter((u) => u.t <= m.posted_at + 120 * MIN_MS);
    const minute = minuteSeries(m.posted_at, media, firstHourUpdates, baseline, nextPostAt, Date.now());
    const metaUpdatesInHour = firstHourUpdates.filter((u) => u.from < m.posted_at + 60 * MIN_MS);
    const ageMin = (Date.now() - m.posted_at) / MIN_MS;
    const started = (b: { start: number }) => b.start < ageMin;
    const fiveMin = media.length ? bucketSeries(m.posted_at, media, 60, 720, 5).filter(started) : [];
    const hourly = media.length ? bucketSeries(m.posted_at, media, 720, CAPTURE_END_MIN, 60).filter(started) : [];

    const compareAgeMin = latest ? (latest.captured_at - m.posted_at) / MIN_MS : null;
    let previous: PreviousPost[] = [];
    let similar: SimilarPost | null = null;
    if (compareAgeMin !== null) {
      const { results: prevRows } = await db
        .prepare(PREV_AT_AGE_SQL)
        .bind(m.account_id, m.posted_at, compareAgeMin, compareAgeMin - END_TOLERANCE_MIN)
        .all<PrevAtAgeRow>();
      previous = prevRows.map((r) => ({
        id: r.id,
        postedAt: r.posted_at,
        values: {
          views: r.views,
          reach: r.reach,
          likes: r.likes,
          comments: r.comments,
          shares: r.shares,
          saved: r.saved,
          follows: r.follows,
          profileVisits: r.profile_visits,
        } satisfies MetricValues,
      }));
      if (previous.length) {
        const { results: hour } = await db
          .prepare(PREV_FIRST_HOUR_SQL)
          .bind(m.account_id, m.posted_at)
          .all<FirstHourRow>();
        const byPost = new Map<string, { row: FirstHourRow; pts: { t: number; views: number | null }[] }>();
        for (const r of hour) {
          const e = byPost.get(r.id) ?? { row: r, pts: [] };
          e.pts.push({ t: r.captured_at, views: r.views });
          byPost.set(r.id, e);
        }
        const n = Math.min(60, Math.floor(compareAgeMin));
        const targetCurve = viewsCurve(media, m.posted_at, n);
        // previous is newest first, so mostSimilar's keep-first tie rule picks the newer post.
        const candidates = previous.flatMap((p) => {
          const e = byPost.get(p.id);
          return e ? [{ id: p.id, curve: viewsCurve(e.pts, e.row.posted_at, n) }] : [];
        });
        const best = mostSimilar(targetCurve, candidates);
        const e = best ? byPost.get(best.id) : undefined;
        if (best && e) {
          similar = {
            id: best.id,
            caption: e.row.caption,
            thumbnailUrl: e.row.thumbnail_url,
            mediaProductType: e.row.media_product_type,
            postedAt: e.row.posted_at,
            match: best.match,
            curve: viewsCurve(e.pts, e.row.posted_at, 60),
          };
        }
      }
    }

    const mine = captures(media, minute, m.posted_at);
    const { results: curveRows } = await db.prepare(PREV_CURVES_SQL).bind(m.account_id, m.posted_at).all<CurveRow>();
    const byEarlier = new Map<string, { ageMin: number; views: number }[]>();
    for (const r of curveRows) {
      const pts = byEarlier.get(r.id) ?? [];
      pts.push({ ageMin: r.minutes_since_post, views: r.views });
      byEarlier.set(r.id, pts);
    }
    // Rows come newest post first and the query limits to 10; USUAL_MAX guards the contract.
    const earlier = [...byEarlier.values()].slice(0, USUAL_MAX).map(clampEarlier);
    const curve = usualCurve(earlier, USUAL_AGES);
    const usual = curve ? { ages: USUAL_AGES.slice(0, curve.length), views: curve } : null;
    const paceNow = mine.length ? pace(mine, earlier, mine[mine.length - 1].ageMin, { ended: m.status === 'complete' }) : null;

    const { results: commentRows } = await db
      .prepare(TOP_COMMENTS_SQL)
      .bind(m.id)
      .all<{ username: string | null; text: string; like_count: number; commented_at: number }>();

    // Estimates read the first 2 days of the account's running totals, one extra day back for the midnight start.
    const estFrom = m.posted_at;
    const estTo = Math.min(Date.now(), m.posted_at + ESTIMATE_WINDOW_MIN * MIN_MS);
    const rangeBinds = [m.account_id, Math.floor(pacificMidnight(estFrom) / MIN_MS), Math.floor((estTo + 2 * 3_600_000) / MIN_MS)];
    const { results: viewRows } = await db
      .prepare(POST_ACCOUNT_SQL)
      .bind(...rangeBinds)
      .all<{ captured_at: number; window_since: number; follower: number | null; non_follower: number | null }>();
    const { results: profileRows } = await db
      .prepare(PROFILE_VIEWS_SQL)
      .bind(...rangeBinds)
      .all<{ captured_at: number; window_since: number; value: number | null }>();
    const { results: hourRows } = await db
      .prepare(FOLLOWER_RECORDED_RANGE_SQL)
      .bind(m.account_id, Math.floor(estFrom / 3_600_000) * 3_600_000, estTo + 3_600_000)
      .all<{ hour: number; followers: number }>();
    const { results: earlierInsight } =
      compareAgeMin === null
        ? { results: [] }
        : await db
            .prepare(PREV_INSIGHT_SQL)
            .bind(m.account_id, m.posted_at, compareAgeMin, compareAgeMin - END_TOLERANCE_MIN)
            .all<{
              media_product_type: string | null;
              views: number | null;
              reach: number | null;
              shares: number | null;
              total_interactions: number | null;
              skip_rate: number | null;
              avg_watch_ms: number | null;
              length_ms: number | null;
            }>();
    const trac = traction(minute, latest ? toPoint(latest) : null);
    const insight = buildInsight({
      postedAt: m.posted_at,
      now: Date.now(),
      isReel: m.media_product_type === 'REELS',
      lengthMs: m.length_ms,
      lengthSource: m.length_source,
      ended: m.status === 'complete',
      backfill: {
        skipRate: m.backfill_skip_rate,
        avgWatchMs: m.backfill_avg_watch_ms,
        at: m.backfill_at,
        attempts: m.backfill_attempts,
      },
      snaps: snaps.map((r) => ({
        t: r.captured_at,
        views: r.views,
        reach: r.reach,
        shares: r.shares,
        reposts: r.reposts ?? null,
        totalInteractions: r.total_interactions,
        skipRate: r.skip_rate ?? null,
        avgWatchMs: r.avg_watch_ms ?? null,
        profileVisits: r.profile_visits,
        follows: r.follows,
      })),
      profileRows: profileRows.map((r) => ({ capturedAt: r.captured_at, windowSince: r.window_since, value: r.value })),
      viewRows: viewRows.map((r) => ({ capturedAt: r.captured_at, windowSince: r.window_since, follower: r.follower, nonFollower: r.non_follower })),
      followerHours: hourRows,
      nonFollowerShare: trac.nonFollowerShare,
      earlier: earlierInsight.map((r) => ({
        isReel: r.media_product_type === 'REELS',
        views: r.views,
        reach: r.reach,
        shares: r.shares,
        totalInteractions: r.total_interactions,
        skipRate: r.skip_rate,
        avgWatchMs: r.avg_watch_ms,
        lengthMs: r.length_ms,
      })),
    });

    const body: PostDetail = {
      post: summary(m, latest, snaps.length, gaps.length),
      minute,
      laterSplit: laterSplit(m.posted_at, media, sharedUpdates),
      metaUpdates: metaUpdatesInHour,
      fiveMin,
      hourly,
      traction: trac,
      gaps: gaps.map((g) => ({ expectedAt: g.expected_at, reason: g.reason })),
      points: media,
      compareAgeMin,
      previous,
      similar,
      usual,
      pace: paceNow,
      insight,
      comments: {
        items: commentRows.map((c) => ({ username: c.username, text: c.text, likeCount: c.like_count, at: c.commented_at })),
        error: m.comments_error === 'permission' || m.comments_error === 'other' ? m.comments_error : null,
        fetchedAt: m.comments_fetched_at,
      },
    };
    return c.json(body);
  });

  // The app's first write on a post. Same-origin only (Access cookies would otherwise ride a cross-site request)
  // and JSON only (a plain HTML form cannot send application/json).
  app.put('/api/posts/:id/length', async (c) => {
    const origin = c.req.header('Origin');
    if (!origin || origin !== new URL(c.req.url).origin) return c.json({ error: 'bad_origin' }, 403);
    const type = (c.req.header('Content-Type') ?? '').split(';')[0].trim().toLowerCase();
    if (type !== 'application/json') return c.json({ error: 'unsupported_media_type' }, 415);
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'bad_body' }, 400);
    }
    if (typeof body !== 'object' || body === null || Array.isArray(body) || !('seconds' in body)) return c.json({ error: 'bad_body' }, 400);
    const seconds = (body as { seconds: unknown }).seconds;
    if (seconds !== null && (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 1 || seconds > 900)) {
      return c.json({ error: 'bad_seconds' }, 400);
    }
    const m = await c.env.DB.prepare('SELECT media_product_type FROM media WHERE id = ?').bind(c.req.param('id')).first<{ media_product_type: string | null }>();
    if (!m) return c.json({ error: 'not_found' }, 404);
    if (m.media_product_type !== 'REELS') return c.json({ error: 'not_a_reel' }, 409);
    await setManualLength(c.env.DB, c.req.param('id'), seconds === null ? null : Math.round(seconds * 1000));
    return c.body(null, 204);
  });

  app.get('/api/goal', async (c) => {
    const l = await loadGoalContext(c.env.DB, c.req.query('tz') ?? null, Date.now());
    return c.json(goalResponse(l));
  });

  app.get('/api/growth', async (c) => {
    return c.json(await loadGrowth(c.env.DB, c.req.query('range') ?? null, c.req.query('tz') ?? null, Date.now()));
  });

  app.get('/api/goal/month', async (c) => {
    const l = await loadGoalContext(c.env.DB, c.req.query('tz') ?? null, Date.now());
    const m = c.req.query('m') ?? l.ctx.today.slice(0, 7);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(m)) return c.json({ error: 'bad_month' }, 400);
    return c.json(goalMonthResponse(l, m));
  });

  app.put('/api/goal', async (c) => {
    const body = (await c.req.json().catch(() => null)) as Partial<GoalSaveBody> | null;
    const target = body?.target;
    if (typeof target !== 'number' || !Number.isInteger(target) || target < 1 || target > 21) {
      return c.json({ error: 'bad_target' }, 400);
    }
    const timeZone = body?.timeZone;
    if (typeof timeZone !== 'string' || !isValidTimeZone(timeZone)) return c.json({ error: 'bad_time_zone' }, 400);
    const now = Date.now();
    if (!(await saveGoal(c.env.DB, { target, timeZone }, now))) return c.json({ error: 'no_account' }, 409);
    return c.json(goalResponse(await loadGoalContext(c.env.DB, null, now)));
  });

  app.get('/api/account/overview', async (c) => {
    const db = c.env.DB;
    const acct = await db
      .prepare('SELECT id, username FROM account ORDER BY id LIMIT 1')
      .first<{ id: number; username: string | null }>();
    if (!acct) {
      const empty: AccountOverview = {
        username: null,
        latestFollowers: null,
        mediaCount: null,
        recentViews: null,
      };
      return c.json(empty);
    }
    const newest = await db
      .prepare(OVERVIEW_NEWEST_PROFILE_SQL)
      .bind(acct.id)
      .first<{ followers_count: number | null; media_count: number | null }>();
    const recent = await db
      .prepare(OVERVIEW_RECENT_VIEWS_SQL)
      .bind(acct.id, pacificMidnight(Date.now()))
      .first<{ window_since: number; follower: number | null; non_follower: number | null; as_of: number }>();
    const body: AccountOverview = {
      username: acct.username,
      latestFollowers: newest?.followers_count ?? null,
      mediaCount: newest?.media_count ?? null,
      recentViews: recent
        ? { follower: recent.follower, nonFollower: recent.non_follower, windowSince: recent.window_since, asOf: recent.as_of }
        : null,
    };
    return c.json(body);
  });

  app.post('/api/refresh', async (c) => {
    const now = Date.now();
    const row = await c.env.DB.prepare(
      'SELECT last_tick_at FROM account ORDER BY id LIMIT 1',
    ).first<{ last_tick_at: number | null }>();
    const last = row?.last_tick_at ?? null;
    if (last !== null && now - last < REFRESH_THROTTLE_MS) {
      const skipped: RefreshResponse = { ok: true, skipped: true, newMedia: [], checkedAt: last, error: null };
      return c.json(skipped);
    }
    const report = await runTick(c.env, now);
    const body: RefreshResponse = {
      ok: true,
      skipped: false,
      newMedia: report.newMedia,
      checkedAt: now,
      error: report.error,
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
