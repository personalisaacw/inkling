import {
  accountIntervalMinutes,
  CAPTURE_END_MIN,
  commentsIntervalMinutes,
  isDue,
  mediaIntervalMinutes,
  pacificMidnight,
  previousPacificMidnight,
  profileIntervalMinutes,
} from '../shared/schedule';
import {
  accountState,
  adoptTokenHash,
  bumpFailStreak,
  clearBackoff,
  backfillCandidates,
  ensureAccountRow,
  errorGapCount,
  insertAccountSnapshots,
  insertMediaSnapshot,
  insertProfileSnapshot,
  insertProfileViews,
  lastProfileViewsCapture,
  setBackfill,
  setReelLength,
  lastAccountCapture,
  lastAccountWindow,
  lastErrorGap,
  lastMediaCapture,
  lastProfileCapture,
  markComplete,
  recordGap,
  refreshMediaThumbnails,
  replaceComments,
  setCommentsError,
  setTickStatus,
  setViewsBreakdown,
  startBackoff,
  trackingMedia,
  upsertAccount,
  upsertMedia,
} from './db';
import type { Env } from './env';
import { fetchReelLengthMs } from './ig/mp4Length';
import { IgError, RealInstagramClient, scrubSecrets, type IgProfile, type InstagramClient } from './ig/client';
import { rebuildStep } from './rebuild';
import { FakeInstagramClient } from './ig/fake';
import { getAccessToken, tokenHash } from './token';

const MIN_MS = 60_000;
const RATE_LIMIT_PCT = 75;
const FINAL_AGE_MIN = CAPTURE_END_MIN;
const FINAL_GRACE_MIN = 120;
const MAX_FINAL_FAILURES = 3;
const SOFT_STREAK_LIMIT = 3;
const MAX_LENGTH_ATTEMPTS = 3;
const LENGTH_RETRY_MIN = 60;
const PROFILE_VIEWS_INTERVAL_MIN = 60;
const PROFILE_VIEWS_WINDOW_MIN = 2880;

export interface TickReport {
  newMedia: string[];
  mediaCaptured: string[];
  commentsFetched: string[];
  accountCaptured: boolean;
  /** True when Meta answered the account views call with no split values. */
  accountSplitEmpty: boolean;
  profileCaptured: boolean;
  skippedForRateLimit: number;
  error: string | null;
}

export async function makeClient(env: Env, db: D1Database, now: () => number): Promise<InstagramClient> {
  if (env.DEMO_MODE === 'true') return new FakeInstagramClient(db, now);
  const account = await db
    .prepare('SELECT ig_user_id, views_breakdown FROM account ORDER BY id LIMIT 1')
    .first<{ ig_user_id: string | null; views_breakdown: string | null }>();
  return new RealInstagramClient(getAccessToken(env), {
    igUserId: account?.ig_user_id ?? null,
    viewsBreakdown: account?.views_breakdown ?? null,
    preferredUserId: env.IG_USER_ID ?? null,
  });
}

const errMsg = (e: unknown) => scrubSecrets(e instanceof Error ? e.message : String(e));
const isTokenError = (e: unknown) => e instanceof IgError && e.kind === 'token';
const isRateLimit = (e: unknown) => e instanceof IgError && e.kind === 'rate_limit';

/** Never throws: any abort is recorded in the report and in account.last_error. */
export async function runTick(env: Env, now: number, client?: InstagramClient): Promise<TickReport> {
  const db = env.DB;
  const report: TickReport = {
    newMedia: [],
    mediaCaptured: [],
    commentsFetched: [],
    accountCaptured: false,
    accountSplitEmpty: false,
    profileCaptured: false,
    skippedForRateLimit: 0,
    error: null,
  };
  const note = (msg: string) => {
    report.error = report.error ? `${report.error}; ${msg}` : msg;
  };

  const demo = env.DEMO_MODE === 'true';
  const outcome: TickOutcome = { soft: [] };
  let accountId: number | null = null;
  let abortReason: string | null = null;

  try {
    if (!demo) {
      // A row must exist before anything can fail, so the error always has somewhere to be stored.
      accountId = await ensureAccountRow(db, now);
      const state = await accountState(db);
      // The hash covers the token and the user id: a change in either gives the run a fresh start.
      const hash = env.IG_ACCESS_TOKEN ? await tokenHash(`${env.IG_ACCESS_TOKEN}\n${env.IG_USER_ID ?? ''}`) : null;
      if (hash !== null && hash !== state?.token_env_hash) {
        await adoptTokenHash(db, accountId, hash);
      } else if (state?.backoff_until != null && now < state.backoff_until) {
        // Paused: no Instagram call, and last_tick_at / last_error stay as they are.
        report.error = state.last_error;
        return report;
      }
    }
    await tick(env, db, now, client, report, note, outcome);
  } catch (e) {
    abortReason = errMsg(e);
    note(abortReason);
  }

  try {
    if (!demo && accountId !== null) {
      let reason: string | null = abortReason; // a hard failure
      if (reason === null && outcome.soft.length > 0) {
        const streak = await bumpFailStreak(db, accountId);
        if (streak >= SOFT_STREAK_LIMIT) reason = outcome.soft.join('; ');
      }
      if (reason !== null) {
        report.error = await startBackoff(db, accountId, now, reason);
        return report;
      }
      if (outcome.soft.length === 0) await clearBackoff(db, accountId);
    }
    await setTickStatus(db, now, report.error);
  } catch (e) {
    note(errMsg(e));
  }
  return report;
}

/**
 * One attempt at a Reel's length: media_url, then the MP4 header. Every outcome (including no media_url, which
 * Instagram omits for some Reels) counts as an attempt. Best effort: only a token or rate-limit error is rethrown (a rate-limited lookup does not count an attempt).
 */
async function lookUpReelLength(
  db: D1Database,
  client: InstagramClient,
  mediaId: string,
  now: number,
  seen: (r: { usagePct: number }) => void,
): Promise<void> {
  let lengthMs: number | null = null;
  try {
    const r = await client.mediaUrl(mediaId);
    seen(r);
    if (r.data !== null) lengthMs = await fetchReelLengthMs(r.data);
  } catch (e) {
    if (isTokenError(e) || isRateLimit(e)) throw e;
    console.warn(`reel length ${mediaId}: ${errMsg(e)}`);
  }
  try {
    await setReelLength(db, mediaId, lengthMs, now);
  } catch (e) {
    console.warn(`reel length ${mediaId}: ${errMsg(e)}`);
  }
}

/** What a tick learned about the recent-posts call, for the back-off decision in runTick. */
interface TickOutcome {
  /** Messages of soft failures (any non-hard failure of an account-level call). Hard failures are thrown out of tick. */
  soft: string[];
}

/** True on the one tick every 6 hours (UTC 00/06/12/18, minute 7) that refreshes all stored thumbnail links. */
export const isThumbnailRefreshTime = (now: number): boolean => {
  const d = new Date(now);
  return d.getUTCHours() % 6 === 0 && d.getUTCMinutes() === 7;
};

// Hard failures stop the run at once and pause; anything else on an account-level call is soft.
const isHardKind = (e: unknown, extra?: 'not_found') =>
  e instanceof IgError && (e.kind === 'token' || e.kind === 'permission' || e.kind === 'rate_limit' || e.kind === extra);

async function tick(
  env: Env,
  db: D1Database,
  now: number,
  injected: InstagramClient | undefined,
  report: TickReport,
  note: (m: string) => void,
  outcome: TickOutcome,
): Promise<void> {
  const client = injected ?? (await makeClient(env, db, () => now));

  let maxUsage = 0;
  const seen = (r: { usagePct: number }) => {
    if (r.usagePct > maxUsage) maxUsage = r.usagePct;
  };
  // Returns true (and counts a skip) when the rate-limit guard blocks a poll.
  const skip = () => {
    if (maxUsage <= RATE_LIMIT_PCT) return false;
    report.skippedForRateLimit++;
    return true;
  };

  const existing = await db
    .prepare('SELECT id, ig_user_id, views_breakdown FROM account ORDER BY id LIMIT 1')
    .first<{ id: number; ig_user_id: string | null; views_breakdown: string | null }>();
  const demo = env.DEMO_MODE === 'true';
  let storedBreakdown = demo ? null : (existing?.views_breakdown ?? null);
  let accountId: number;
  let profile: IgProfile | null = null;
  if (existing === null || existing.ig_user_id === null) {
    // First run (no row, or a placeholder): a failure here aborts the tick; runTick stores it on the row.
    const me = await client.me();
    seen(me);
    profile = me.data;
    accountId = await upsertAccount(db, me.data.id, me.data.username, now);
  } else {
    accountId = existing.id;
  }

  if (!skip()) {
    try {
      const recent = await client.recentMedia(5);
      seen(recent);
      for (const m of recent.data) {
        if (await upsertMedia(db, accountId, m, now)) report.newMedia.push(m.id);
      }
    } catch (e) {
      if (isHardKind(e, 'not_found')) throw e;
      outcome.soft.push(errMsg(e));
      note(errMsg(e));
    }
  }

  const tracking = await trackingMedia(db);
  for (const m of tracking) {
    const ageMin = (now - m.posted_at) / MIN_MS;
    const interval = mediaIntervalMinutes(ageMin);
    if (interval === null) continue;
    const last = await lastMediaCapture(db, m.id);
    // Failed attempts count as attempts, so a failing post respects its interval instead of retrying every minute.
    const lastError = await lastErrorGap(db, m.id);
    // The final capture ignores earlier successes: it is one-shot, retried only after failures.
    const lastAttempt =
      interval === 'final' ? lastError : last === null ? lastError : lastError === null ? last : Math.max(last, lastError);
    if (interval !== 'final' && last !== null && now - last > 2 * interval * MIN_MS) {
      await recordGap(db, m.id, last + interval * MIN_MS, 'missed_poll');
    }
    if (!isDue(lastAttempt, interval === 'final' ? 60 : interval, now)) continue;
    if (ageMin >= 60 && skip()) continue;
    let lengthRateLimit: unknown = null;
    try {
      const r = await client.mediaInsights(m.id, m.media_product_type ?? '');
      seen(r);
      await insertMediaSnapshot(db, m.id, now, ageMin, r.data, r.raw);
      report.mediaCaptured.push(m.id);
      if (interval === 'final') await markComplete(db, m.id);
      if (
        m.media_product_type === 'REELS' &&
        m.length_ms === null && m.length_attempts < MAX_LENGTH_ATTEMPTS &&
        isDue(m.length_tried_at, LENGTH_RETRY_MIN, now) &&
        !skip()
      ) {
        try {
          await lookUpReelLength(db, client, m.id, now, seen);
        } catch (e) {
          // The post itself was captured, so a rate limit here is not a gap: stop the run once its bookkeeping is done.
          if (!isRateLimit(e)) throw e;
          lengthRateLimit = e;
        }
      }
    } catch (e) {
      if (isTokenError(e)) throw e;
      const kind = e instanceof IgError ? e.kind : 'other';
      await recordGap(db, m.id, now, `error:${kind}`);
      note(`media ${m.id}: ${errMsg(e)}`);
      if (kind === 'not_found') {
        await markComplete(db, m.id);
      } else if (interval === 'final') {
        const failures = await errorGapCount(db, m.id, m.posted_at + FINAL_AGE_MIN * MIN_MS);
        if (failures >= MAX_FINAL_FAILURES || ageMin > FINAL_AGE_MIN + FINAL_GRACE_MIN) await markComplete(db, m.id);
      }
      // Post bookkeeping is done; a rate limit now stops the run. Other kinds (including permission) are per post.
      if (kind === 'rate_limit') throw e;
    }
    if (lengthRateLimit !== null) throw lengthRateLimit;
  }

  // One-time watch-time fetch for finished Reels that never had a reading. Best effort, and never a gap.
  for (const c of await backfillCandidates(db, now)) {
    if (skip()) break;
    let values: { skipRate: number | null; avgWatchMs: number | null } | null = null;
    try {
      const r = await client.mediaInsights(c.id, 'REELS');
      seen(r);
      values = { skipRate: r.data.skipRate, avgWatchMs: r.data.avgWatchMs };
    } catch (e) {
      // A token or rate-limit error stops the run and counts no attempt.
      if (isTokenError(e) || isRateLimit(e)) throw e;
      console.warn(`reel backfill ${c.id}: ${errMsg(e)}`);
    }
    try {
      await setBackfill(db, c.id, values, now);
    } catch (e) {
      console.warn(`reel backfill ${c.id}: ${errMsg(e)}`);
    }
  }

  // Account/profile cadence follows the ages of posts still being tracked.
  const hotAges = (await trackingMedia(db)).map((m) => (now - m.posted_at) / MIN_MS);

  if (isDue(await lastAccountCapture(db, accountId), accountIntervalMinutes(hotAges), now) && !skip()) {
    try {
      // Meta only answers windows that start at midnight America/Los_Angeles.
      const since = pacificMidnight(now);
      // First poll after the rollover: close the previous day with one more call. Best effort and silent.
      const prev = previousPacificMidnight(since);
      if ((await lastAccountWindow(db, accountId)) === prev) {
        try {
          const closing = await client.accountViewsByFollowType(prev, now);
          seen(closing);
          if (closing.data.follower !== null || closing.data.nonFollower !== null) {
            await insertAccountSnapshots(db, accountId, now, prev, now, closing.data, closing.raw);
          }
        } catch (e) {
          // Hard failures stop the run, as they would on the main call. Soft ones leave the closing figure missing.
          if (isHardKind(e, 'not_found')) throw e;
          console.warn(`account closing call: ${errMsg(e)}`);
        }
      }
      // The closing call may have pushed usage over the guard.
      if (!skip()) {
        const r = await client.accountViewsByFollowType(since, now);
        seen(r);
        await insertAccountSnapshots(db, accountId, now, since, now, r.data, r.raw);
        report.accountCaptured = true;
        if (r.data.follower === null && r.data.nonFollower === null) {
          console.warn('account split: Meta returned no data for window since ' + new Date(since).toISOString());
          report.accountSplitEmpty = true;
        }
        if (!demo && r.data.breakdown !== null && r.data.breakdown !== storedBreakdown) {
          await setViewsBreakdown(db, accountId, r.data.breakdown);
          storedBreakdown = r.data.breakdown;
        }
      }
    } catch (e) {
      if (isHardKind(e, 'not_found')) throw e;
      // A stored name that now fails softly is forgotten, so the next due poll detects the name again.
      if (storedBreakdown !== null) {
        await setViewsBreakdown(db, accountId, null).catch(() => {});
        storedBreakdown = null;
      }
      outcome.soft.push(errMsg(e));
      note(`account poll: ${errMsg(e)}`);
    }
  }

  // Profile visits: a running total for the Pacific day, hourly while any post is under 2 days old. Best effort: a
  // failed or empty answer is stored as a null row (so the hourly gate holds) and logged, never a soft failure, note
  // or gap. Token errors still abort.
  if (
    hotAges.some((a) => a >= 0 && a < PROFILE_VIEWS_WINDOW_MIN) &&
    isDue(await lastProfileViewsCapture(db, accountId), PROFILE_VIEWS_INTERVAL_MIN, now) &&
    !skip()
  ) {
    const since = pacificMidnight(now);
    try {
      // First poll after the rollover: close the previous day with one more call, as the views capture does.
      const prev = previousPacificMidnight(since);
      if ((await lastAccountWindow(db, accountId, 'profile_views')) === prev) {
        try {
          const closing = await client.accountProfileViews(prev, now);
          seen(closing);
          if (closing.data !== null) await insertProfileViews(db, accountId, now, prev, now, closing.data, closing.raw);
        } catch (e) {
          if (isTokenError(e) || isRateLimit(e)) throw e;
          console.warn(`profile views closing call: ${errMsg(e)}`);
        }
      }
      // The closing call may have pushed usage over the guard.
      if (!skip()) {
        const r = await client.accountProfileViews(since, now);
        seen(r);
        await insertProfileViews(db, accountId, now, since, now, r.data, r.raw);
      }
    } catch (e) {
      if (isTokenError(e) || isRateLimit(e)) throw e;
      console.warn(`profile views: ${errMsg(e)}`);
      await insertProfileViews(db, accountId, now, since, now, null, { error: errMsg(e) }).catch(() => {});
    }
  }

  if (profile !== null || (isDue(await lastProfileCapture(db, accountId), profileIntervalMinutes(hotAges), now) && !skip())) {
    try {
      if (profile === null) {
        const me = await client.me();
        seen(me);
        profile = me.data;
        await upsertAccount(db, me.data.id, me.data.username, now);
      }
      await insertProfileSnapshot(db, accountId, now, profile);
      report.profileCaptured = true;
    } catch (e) {
      if (isHardKind(e, 'not_found')) throw e;
      outcome.soft.push(errMsg(e));
      note(`profile poll: ${errMsg(e)}`);
    }
  }

  // Follower-history rebuild (100+ followers): best effort. Its errors are only logged, never soft failures,
  // notes, gaps or last_error, and it never pauses other captures.
  if (report.profileCaptured && profile?.followersCount != null && !skip()) {
    try {
      await rebuildStep(db, client, accountId, profile.followersCount, now);
    } catch (e) {
      if (isTokenError(e)) throw e;
      console.warn(`follower rebuild: ${errMsg(e)}`);
    }
  }

  // Comments: slow cadence, best effort, and last because the account and profile captures are time-sensitive.
  // A failure is stored on the post and never reaches note(), recordGap() or the account's last_error, so it
  // cannot fail a tick or make capture health look broken. Token errors still abort.
  for (const m of tracking) {
    let interval = commentsIntervalMinutes((now - m.posted_at) / MIN_MS);
    // With the comments permission missing every attempt fails, so retry hourly whatever the post's age.
    if (interval !== null && m.comments_error === 'permission') interval = 60;
    if (interval === null || !isDue(m.comments_fetched_at, interval, now) || skip()) continue;
    try {
      const r = await client.mediaComments(m.id);
      seen(r);
      await replaceComments(db, m.id, r.data, now);
      report.commentsFetched.push(m.id);
    } catch (e) {
      if (isTokenError(e)) throw e;
      try {
        await setCommentsError(db, m.id, e instanceof IgError && e.kind === 'permission' ? 'permission' : 'other', now);
      } catch {
        // Even recording the failure must not affect the tick.
      }
    }
  }

  // Signed thumbnail links expire after a few days and change when a cover is edited: refresh every stored post. Last, as the least urgent work: it must not cost the snapshots above or push usage over the guard before them.
  if (isThumbnailRefreshTime(now) && !skip()) {
    try {
      const thumbs = await client.mediaThumbnails();
      seen(thumbs);
      await refreshMediaThumbnails(db, thumbs.data);
    } catch (e) {
      if (isHardKind(e, 'not_found')) throw e;
      outcome.soft.push(errMsg(e));
      note(errMsg(e));
    }
  }
}
