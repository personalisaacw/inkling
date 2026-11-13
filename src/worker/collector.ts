import {
  accountAnchor,
  accountIntervalMinutes,
  isDue,
  mediaIntervalMinutes,
  profileIntervalMinutes,
} from '../shared/schedule';
import {
  insertAccountSnapshots,
  insertMediaSnapshot,
  insertProfileSnapshot,
  lastAccountCapture,
  lastMediaCapture,
  lastProfileCapture,
  markComplete,
  recordGap,
  setTickStatus,
  trackingMedia,
  upsertAccount,
  upsertMedia,
} from './db';
import type { Env } from './env';
import { IgError, RealInstagramClient, type IgProfile, type InstagramClient } from './ig/client';
import { FakeInstagramClient } from './ig/fake';
import { getAccessToken, maybeRefreshToken } from './token';

const MIN_MS = 60_000;
const RATE_LIMIT_PCT = 75;

export interface TickReport {
  newMedia: string[];
  mediaCaptured: string[];
  accountCaptured: boolean;
  profileCaptured: boolean;
  skippedForRateLimit: number;
  error: string | null;
}

export async function makeClient(env: Env, db: D1Database, now: () => number): Promise<InstagramClient> {
  if (env.DEMO_MODE === 'true') return new FakeInstagramClient(db, now);
  return new RealInstagramClient(await getAccessToken(env, db));
}

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));
const isTokenError = (e: unknown) => e instanceof IgError && e.kind === 'token';

/** Never throws: any abort is recorded in the report and in account.last_error. */
export async function runTick(env: Env, now: number, client?: InstagramClient): Promise<TickReport> {
  const db = env.DB;
  const report: TickReport = {
    newMedia: [],
    mediaCaptured: [],
    accountCaptured: false,
    profileCaptured: false,
    skippedForRateLimit: 0,
    error: null,
  };
  const note = (msg: string) => {
    report.error = report.error ? `${report.error}; ${msg}` : msg;
  };

  try {
    await tick(env, db, now, client, report, note);
  } catch (e) {
    note(errMsg(e));
  }
  try {
    await setTickStatus(db, now, report.error);
  } catch (e) {
    note(errMsg(e));
  }
  return report;
}

async function tick(
  env: Env,
  db: D1Database,
  now: number,
  injected: InstagramClient | undefined,
  report: TickReport,
  note: (m: string) => void,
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

  let accountId =
    (await db.prepare('SELECT id FROM account ORDER BY id LIMIT 1').first<{ id: number }>())?.id ?? null;
  let profile: IgProfile | null = null;
  if (accountId === null) {
    // First run: failure here aborts the tick (there is no account row to attach an error to).
    const me = await client.me();
    seen(me);
    profile = me.data;
    accountId = await upsertAccount(db, me.data.id, me.data.username, now);
  }

  try {
    await maybeRefreshToken(env, db, client, now);
  } catch (e) {
    if (isTokenError(e)) throw e;
    note(errMsg(e));
  }

  if (!skip()) {
    try {
      const recent = await client.recentMedia(5);
      seen(recent);
      for (const m of recent.data) {
        if (await upsertMedia(db, accountId, m, now)) report.newMedia.push(m.id);
      }
    } catch (e) {
      if (isTokenError(e)) throw e;
      note(errMsg(e));
    }
  }

  const tracking = await trackingMedia(db);
  for (const m of tracking) {
    const ageMin = (now - m.posted_at) / MIN_MS;
    const interval = mediaIntervalMinutes(ageMin);
    if (interval === null) continue;
    const last = await lastMediaCapture(db, m.id);
    if (interval !== 'final') {
      if (last !== null && now - last > 2 * interval * MIN_MS) {
        await recordGap(db, m.id, last + interval * MIN_MS, 'missed_poll');
      }
      if (!isDue(last, interval, now)) continue;
    }
    if (ageMin >= 60 && skip()) continue;
    try {
      const r = await client.mediaInsights(m.id, m.media_product_type ?? '');
      seen(r);
      await insertMediaSnapshot(db, m.id, now, ageMin, r.data, r.raw);
      report.mediaCaptured.push(m.id);
      if (interval === 'final') await markComplete(db, m.id);
    } catch (e) {
      if (isTokenError(e)) throw e;
      await recordGap(db, m.id, now, `error:${e instanceof IgError ? e.kind : 'other'}`);
      note(`media ${m.id}: ${errMsg(e)}`);
    }
  }

  // Account/profile cadence follows the ages of posts still being tracked.
  const hotAges = (await trackingMedia(db)).map((m) => (now - m.posted_at) / MIN_MS);

  if (isDue(await lastAccountCapture(db), accountIntervalMinutes(hotAges), now) && !skip()) {
    try {
      const since = accountAnchor(
        tracking.map((m) => ({ postedAt: m.posted_at })),
        now,
      );
      const r = await client.accountViewsByFollowType(since, now);
      seen(r);
      await insertAccountSnapshots(db, accountId, now, since, now, r.data, r.raw);
      report.accountCaptured = true;
    } catch (e) {
      if (isTokenError(e)) throw e;
      note(`account poll: ${errMsg(e)}`);
    }
  }

  if (profile !== null || (isDue(await lastProfileCapture(db), profileIntervalMinutes(hotAges), now) && !skip())) {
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
      if (isTokenError(e)) throw e;
      note(`profile poll: ${errMsg(e)}`);
    }
  }
}
