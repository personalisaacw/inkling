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
import { clampEarlier, pace, usualCurve, USUAL_MAX } from '../shared/usual';
import { synthInsight, usualOf, type InsightInput } from '../shared/demoInsight';
import { captures } from '../shared/viewsSeries';
import { bucketSeries, computeBaseline, metaUpdates, minuteSeries, traction, withShares } from '../shared/metrics';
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

/** The capture grid: every minute to 1 h, every 5 min to 12 h, hourly to 48 h. */
const USUAL_AGES: number[] = [
  ...Array.from({ length: 61 }, (_, i) => i),
  ...Array.from({ length: 132 }, (_, i) => 65 + i * 5),
  ...Array.from({ length: 36 }, (_, i) => 780 + i * 60),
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
      .first<MediaSummaryRow & { account_id: number; comments_fetched_at: number | null; comments_error: string | null }>();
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
        Math.floor((m.posted_at + 120 * MIN_MS) / MIN_MS),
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
    const minute = minuteSeries(m.posted_at, media, sharedUpdates, baseline, nextPostAt, Date.now());
    const metaUpdatesInHour = sharedUpdates.filter((u) => u.from < m.posted_at + 60 * MIN_MS);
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
        .bind(m.account_id, m.posted_at, compareAgeMin)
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
    const paceNow = mine.length ? pace(mine, earlier, mine[mine.length - 1].ageMin) : null;

    const { results: commentRows } = await db
      .prepare(TOP_COMMENTS_SQL)
      .bind(m.id)
      .all<{ username: string | null; text: string; like_count: number; commented_at: number }>();

    let insight: PostDetail['insight'] = null;
    if (c.env.DEMO_MODE === 'true' && latest) {
      const t = traction(minute, toPoint(latest));
      const mine: InsightInput = {
        id: m.id,
        isReel: m.media_product_type === 'REELS',
        views: latest.views,
        reach: latest.reach,
        shares: latest.shares,
        totalInteractions: latest.total_interactions,
        nonFollowerShare: t.nonFollowerShare,
        ageMin: (latest.captured_at - m.posted_at) / MIN_MS,
      };
      const ids = previous.map((p) => p.id);
      const types = new Map<string, string | null>();
      if (ids.length) {
        const { results: tr } = await db
          .prepare(`SELECT id, media_product_type FROM media WHERE id IN (${ids.map(() => '?').join(',')})`)
          .bind(...ids)
          .all<{ id: string; media_product_type: string | null }>();
        for (const r of tr) types.set(r.id, r.media_product_type);
      }
      const earlierIn: InsightInput[] = previous.map((p) => ({
        id: p.id,
        isReel: types.get(p.id) === 'REELS',
        views: p.values.views,
        reach: p.values.reach,
        shares: p.values.shares,
        totalInteractions: (p.values.likes ?? 0) + (p.values.comments ?? 0) + (p.values.shares ?? 0) + (p.values.saved ?? 0),
        nonFollowerShare: null,
        ageMin: 48 * 60,
      }));
      // Hook and watch only compare against earlier Reels; the other ratios against every earlier post.
      const all = usualOf(earlierIn);
      const reels = usualOf(earlierIn.filter((e) => e.isReel));
      insight = { ...synthInsight(mine), usual: { ...all, hook: reels.hook, watch: reels.watch } };
    }

    const body: PostDetail = {
      post: summary(m, latest, snaps.length, gaps.length),
      minute,
      metaUpdates: metaUpdatesInHour,
      fiveMin,
      hourly,
      traction: traction(minute, latest ? toPoint(latest) : null),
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
