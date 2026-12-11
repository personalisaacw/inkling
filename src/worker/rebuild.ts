import { pacificMidnight, previousPacificMidnight } from '../shared/schedule';
import {
  FIRST_RECORDED_HOUR_SQL,
  FOLLOWER_AT_HOUR_SQL,
  GET_FOLLOWER_REBUILD_SQL,
  HOUR_MS,
  SET_FOLLOWER_REBUILD_SQL,
  upsertFollowerHour,
} from './db';
import { IgError, type InstagramClient } from './ig/client';

export const REBUILD_DAYS_PER_TICK = 10;
export const REBUILD_MAX_DAYS = 90;

const PACIFIC_DATE = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Los_Angeles',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Pacific calendar date (YYYY-MM-DD) of the day starting at Pacific midnight `m`. */
const pacificDate = (m: number): string => PACIFIC_DATE.format(new Date(m));

/** Pacific midnight of a YYYY-MM-DD date; null when the text isn't a date. */
function midnightOfDate(date: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return null;
  // Noon UTC is early morning Pacific on the same calendar date.
  return pacificMidnight(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12));
}

async function setState(db: D1Database, accountId: number, state: string): Promise<void> {
  await db.prepare(SET_FOLLOWER_REBUILD_SQL).bind(state, accountId).run();
}

/**
 * One tick of the follower-history rebuild for accounts with 100+ followers (spec 6.2). Walks back over Pacific
 * days from the day before the first recorded day, using follows and unfollows per day. Writes `rebuilt` rows only.
 * State in `account.follower_rebuild`: null, `running:<YYYY-MM-DD>` (Pacific date of the oldest day already
 * rebuilt), `done` or `unavailable`. Errors other than unsupported_metric/permission are rethrown.
 */
export async function rebuildStep(
  db: D1Database,
  client: InstagramClient,
  accountId: number,
  followersNow: number,
  now: number,
): Promise<'skipped' | 'progress' | 'done' | 'unavailable'> {
  void now;
  if (followersNow < 100) return 'skipped';
  const row = await db.prepare(GET_FOLLOWER_REBUILD_SQL).bind(accountId).first<{ s: string | null }>();
  const state = row?.s ?? null;
  if (state === 'done' || state === 'unavailable') return 'skipped';
  const first = await db.prepare(FIRST_RECORDED_HOUR_SQL).bind(accountId).first<{ h: number; followers: number }>();
  if (!first) return 'skipped';

  // Day D = the Pacific day being asked about; dayEnd = its end. The count at the end of D is `count`.
  const firstDay = pacificMidnight(first.h);
  let dayEnd = firstDay;
  let dayStart = previousPacificMidnight(dayEnd);
  let done = 0; // days already rebuilt
  let count = first.followers;

  if (state !== null) {
    const reached = state.startsWith('running:') ? midnightOfDate(state.slice('running:'.length)) : null;
    if (reached === null) {
      await setState(db, accountId, 'unavailable');
      return 'unavailable';
    }
    // Walk back from the first recorded day to the reached day to learn how many days are behind us.
    let cur = firstDay;
    while (cur > reached && done <= REBUILD_MAX_DAYS) {
      cur = previousPacificMidnight(cur);
      done++;
    }
    if (cur !== reached || done === 0) {
      await setState(db, accountId, 'unavailable');
      return 'unavailable';
    }
    const at = await db
      .prepare(FOLLOWER_AT_HOUR_SQL)
      .bind(accountId, Math.floor((reached - 1) / HOUR_MS) * HOUR_MS)
      .first<{ followers: number }>();
    if (!at) {
      await setState(db, accountId, 'unavailable');
      return 'unavailable';
    }
    count = at.followers;
    dayEnd = reached;
    dayStart = previousPacificMidnight(dayEnd);
  }

  let thisTick = 0;
  let finished: 'done' | 'unavailable' | null = null;
  try {
    while (thisTick < REBUILD_DAYS_PER_TICK && done < REBUILD_MAX_DAYS) {
      const r = await client.followsAndUnfollows(dayStart, dayEnd);
      const { follows, unfollows } = r.data;
      if (follows === null && unfollows === null) {
        finished = done === 0 ? 'unavailable' : 'done';
        break;
      }
      const next = count - (follows ?? 0) + (unfollows ?? 0);
      if (next < 0) {
        finished = 'done';
        break;
      }
      if (done === 0) {
        // Join the dashed line to the solid one: the end of the first recorded day's previous day, which the loop does not store.
        await upsertFollowerHour(db, accountId, Math.floor((firstDay - 1) / HOUR_MS) * HOUR_MS, first.followers, 'rebuilt');
      }
      // The count at the end of the day before `dayStart`.
      await upsertFollowerHour(db, accountId, Math.floor((dayStart - 1) / HOUR_MS) * HOUR_MS, next, 'rebuilt');
      count = next;
      done++;
      thisTick++;
      dayEnd = dayStart;
      dayStart = previousPacificMidnight(dayEnd);
    }
  } catch (e) {
    if (e instanceof IgError && (e.kind === 'unsupported_metric' || e.kind === 'permission')) {
      finished = 'unavailable';
    } else {
      if (thisTick > 0) await setState(db, accountId, `running:${pacificDate(dayEnd)}`);
      throw e;
    }
  }

  if (finished === null && done >= REBUILD_MAX_DAYS) finished = 'done';
  if (finished !== null) {
    await setState(db, accountId, finished);
    return finished;
  }
  // `dayEnd` is the start of the oldest day already rebuilt.
  await setState(db, accountId, `running:${pacificDate(dayEnd)}`);
  return 'progress';
}
