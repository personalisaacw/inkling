// Seeds the LOCAL demo D1 database (inkling-demo) with 9 recent posts (10 in the live scenario), older posts for the weekly goal history, and their history.
// Run via `npm run seed:demo`. Imports only pure modules from src/shared.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { demoPlan, type DemoScenario } from './demoPlan';
import { CAPTURE_END_MIN, pacificMidnight } from '../src/shared/schedule';
import { addDays, firstTrackedWeek, localDate, weekStart } from '../src/shared/goal';
import { demoAccountViews, demoBatchCutoff, demoComments, demoFollowers, demoMediaTotals, demoProfileViews, demoReelExtras, demoReelLengthMs, isBreakout } from '../src/shared/demoCurves';

const MIN = 60_000;
const HOUR = 3_600_000;
const DAY = 86_400_000;
const RAW = "'{\"demo\":true}'";

const q = (s: string | null) => (s === null ? 'NULL' : `'${s.replace(/'/g, "''")}'`);
const n = (v: number | null) => (v === null ? 'NULL' : String(v));

const now = Math.floor(Date.now() / MIN) * MIN;

const scenario: DemoScenario = process.env.DEMO_SCENARIO === 'live' ? 'live' : 'default';
const isLive = scenario === 'live';
// Default posts keep demo-seed-N in either scenario; the live post is demo-live-1.
const basePosts = demoPlan(scenario).map((p, i) => {
  const id = isLive ? (i === 0 ? 'demo-live-1' : `demo-seed-${i}`) : `demo-seed-${i + 1}`;
  const at = Math.floor((now - p.ageH * HOUR) / MIN) * MIN;
  return {
    id,
    postedAt: at,
    seed: p.seed,
    type: p.type,
    caption: p.caption,
  };
});

// Weekly goal history, relative to `now` so it holds on any weekday the demo is run. The account is 35 days old and
// the goal is 3 a week from the first tracked week: the 3 latest finished weeks are met (one with a 2-post day), the
// week before is missed (1 post), and the 2 weeks before the account existed are not tracked but still hold posts.
const GOAL_TZ = 'America/Toronto';
const ACCOUNT_CREATED_AT = now - 35 * DAY;
const GOAL_TARGET = 3;
const thisWeek = weekStart(localDate(now, GOAL_TZ));
/** Local noon of a date in GOAL_TZ (tries both Toronto UTC offsets). */
function localNoon(d: string): number {
  const [y, m, day] = d.split('-').map(Number) as [number, number, number];
  const hourFmt = new Intl.DateTimeFormat('en-US', { timeZone: GOAL_TZ, hour: '2-digit', hourCycle: 'h23' });
  for (const off of [4, 5]) {
    const t = Date.UTC(y, m - 1, day, 12 + off);
    if (hourFmt.format(new Date(t)) === '12') return t;
  }
  throw new Error(`no local noon for ${d}`);
}
// [weeks before this week, weekday offset from Monday (0 = Mon), caption]
const GOAL_PLAN: [number, number, string][] = [
  [1, 0, 'Meal prep Monday, three lunches in one hour'],
  [1, 2, 'The one editing shortcut I use every day'],
  [1, 4, 'Friday favourites: what I am watching this weekend'],
  [2, 1, 'Studio tour, finally tidy'],
  [2, 3, 'Q&A: your questions about getting started'],
  [2, 3, 'Q&A part two: the ones I almost skipped'],
  [3, 0, 'Morning light and a slow start'],
  [3, 2, 'Three small habits that stuck this year'],
  [3, 5, 'Saturday market run'],
  [4, 2, 'A quiet week, one post'],
  [5, 1, 'Before the dashboard: early days'],
  [5, 3, 'Still figuring out the camera'],
  [6, 2, 'First ever post'],
];
const goalPosts = GOAL_PLAN.map(([weeksBack, dow, caption], i) => ({
  id: `demo-goal-${i + 1}`,
  postedAt: localNoon(addDays(thisWeek, -7 * weeksBack + dow)),
  seed: [7, 9, 14, 21, 5, 11, 20, 13, 4][i % 9]!,
  type: i % 2 ? ('FEED' as const) : ('REELS' as const),
  caption,
}));
// Two posts 3 minutes apart (a Friday six weeks back, before the tracked goal weeks) so the growth moments show a pair.
const pairNoon = localNoon(addDays(thisWeek, -7 * 6 + 4));
const pairPosts = [
  { id: 'demo-pair-1', postedAt: pairNoon, seed: 7, type: 'REELS' as const, caption: 'Two posts, one afternoon (part one)' },
  { id: 'demo-pair-2', postedAt: pairNoon + 3 * MIN, seed: 9, type: 'FEED' as const, caption: 'Two posts, one afternoon (part two)' },
];
const posts = [...basePosts, ...goalPosts, ...pairPosts];
if (!posts.some((p) => isBreakout(p.seed))) throw new Error('seed set needs a breakout post');

const sql: string[] = [];
for (const t of [
  'weekly_goal',
  'media_comment',
  'capture_gap',
  'media_snapshot',
  'account_snapshot',
  'account_profile_snapshot',
  'follower_hour',
  'media',
  'demo_media',
  'account',
]) {
  sql.push(`DELETE FROM ${t};`);
}
sql.push(
  `INSERT INTO account (id, ig_user_id, username, created_at, time_zone, follower_rebuild) VALUES (1, 'demo-ig-user', 'demo_creator', ${ACCOUNT_CREATED_AT}, ${q(GOAL_TZ)}, 'done');`,
  `INSERT INTO weekly_goal (account_id, effective_week, target, set_at) VALUES (1, ${q(firstTrackedWeek(ACCOUNT_CREATED_AT, GOAL_TZ))}, ${GOAL_TARGET}, ${ACCOUNT_CREATED_AT});`,
);

// Capture ends at 96 h (CAPTURE_END_MIN). Two posts are DELIBERATE backward-compatibility fixtures that keep the
// captures older data has: demo-seed-2 finished under the old 48 h rule (ends at 2880, status complete) and
// demo-seed-3 keeps older 60 h data (3600). Do not "fix" them to 5760.
const LEGACY_END_MIN: Record<string, number> = { 'demo-seed-2': 2880, 'demo-seed-3': 3600 };
const endMinFor = (id: string) => LEGACY_END_MIN[id] ?? CAPTURE_END_MIN;

// One finished Reel whose watch values were never captured while tracking: it carries the one-time fetch instead
// (media.backfill_*), as a Reel from before the collector read them would after the backfill runs.
const BACKFILL_REEL_ID = 'demo-goal-1';
const BACKFILL_SKIP_RATE = 0.32;
const BACKFILL_AVG_WATCH_MS = 7200;

/** Capture ages (minutes) following the schedule, up to min(age, endMin). */
function captureAges(ageMin: number, endMin: number): number[] {
  const out: number[] = [];
  const end = Math.min(ageMin, endMin);
  for (let a = 0; a <= end; a += a < 60 ? 1 : a < 720 ? 5 : 60) out.push(a);
  if (ageMin >= endMin && out[out.length - 1] !== endMin) out.push(endMin);
  return out;
}

for (const p of posts) {
  const endMin = endMinFor(p.id);
  const status = (now - p.postedAt) / MIN >= endMin ? 'complete' : 'tracking';
  sql.push(
    `INSERT INTO demo_media (id, posted_at, seed, media_product_type, caption) VALUES (${q(p.id)}, ${p.postedAt}, ${p.seed}, ${q(p.type)}, ${q(p.caption)});`,
    `INSERT INTO media (id, account_id, media_type, media_product_type, caption, permalink, thumbnail_url, posted_at, detected_at, status, length_ms) VALUES (${q(p.id)}, 1, ${q(p.type === 'REELS' ? 'VIDEO' : 'IMAGE')}, ${q(p.type)}, ${q(p.caption)}, ${q(`https://www.instagram.com/p/${p.id}/`)}, NULL, ${p.postedAt}, ${p.postedAt}, ${q(status)}, ${p.type === 'REELS' ? demoReelLengthMs(p.seed) : 'NULL'});`,
  );
  const commentAge = Math.min((now - p.postedAt) / MIN, endMin);
  for (const c of demoComments(p.seed, commentAge)) {
    sql.push(
      `INSERT INTO media_comment (media_id, comment_id, username, text, like_count, commented_at) VALUES (${q(p.id)}, ${q(c.id)}, ${q(c.username)}, ${q(c.text)}, ${c.likeCount}, ${p.postedAt + c.ageMin * MIN});`,
    );
  }
  sql.push(`UPDATE media SET comments_fetched_at = ${now} WHERE id = ${q(p.id)};`);
  if (p.id === BACKFILL_REEL_ID) {
    sql.push(`UPDATE media SET backfill_skip_rate = ${BACKFILL_SKIP_RATE}, backfill_avg_watch_ms = ${BACKFILL_AVG_WATCH_MS}, backfill_at = ${now - HOUR}, backfill_attempts = 1, backfill_tried_at = ${now - HOUR} WHERE id = ${q(p.id)};`);
  }
  for (const age of captureAges((now - p.postedAt) / MIN, endMin)) {
    const t = p.postedAt + age * MIN;
    const d = demoMediaTotals(p.seed, age);
    const x = demoReelExtras(p.seed, d, p.type === 'REELS');
    if (p.id === BACKFILL_REEL_ID) Object.assign(x, { skipRate: null, avgWatchMs: null, totalWatchMs: null });
    sql.push(
      `INSERT INTO media_snapshot (media_id, captured_at, capture_minute, minutes_since_post, views, reach, likes, comments, shares, saved, total_interactions, follows, profile_visits, skip_rate, avg_watch_ms, total_watch_ms, reposts, raw) VALUES (${q(p.id)}, ${t}, ${Math.floor(t / MIN)}, ${age}, ${n(d.views)}, ${n(d.reach)}, ${n(d.likes)}, ${n(d.comments)}, ${n(d.shares)}, ${n(d.saved)}, ${n(d.totalInteractions)}, ${n(d.follows)}, ${n(d.profileVisits)}, ${n(x.skipRate)}, ${n(x.avgWatchMs)}, ${n(x.totalWatchMs)}, ${x.reposts}, ${RAW});`,
    );
  }
}

// Account follow-type snapshots every minute around each post, like the collector writes them: the window is the
// Pacific day (since = Pacific midnight), values land in 12-minute batches, and a Pacific midnight crossed gets a
// closing snapshot of the previous day's window.
const curvePosts = basePosts.map((p) => ({ postedAt: p.postedAt, seed: p.seed }));
// The second-newest post gets no account counts from posting until past the API's read window (+120 min), so no
// update lands after it went up and its minutes read "Split unavailable". (A gap of only the first hour would leave
// the first later update covering the whole hour as "measured".)
const byNewest = basePosts.filter((p) => p.id !== 'demo-live-1').sort((x, y) => y.postedAt - x.postedAt);
const gapPost = byNewest[1]!;
// The split-gap fixture post: nothing at all (not even the 120 min before posting) until minute 40, so the first update
// covers only from minute 40 on. Keeping the pre-post snapshots would let that first update stretch back over the whole hour.
const SPLIT_GAP_ID = 'demo-seed-9';
const SPLIT_STARTS_MIN = 40;
const lateSplitPost = posts.find((p) => p.id === SPLIT_GAP_ID)!;
const inLateSplit = (t: number) => t >= lateSplitPost.postedAt - 120 * MIN && t < lateSplitPost.postedAt + SPLIT_STARTS_MIN * MIN;
const inGap = (t: number) => t >= gapPost.postedAt && t <= gapPost.postedAt + 120 * MIN;
const accountSnapshotSql = (t: number, windowSince: number, value: 'FOLLOWER' | 'NON_FOLLOWER', v: number | null) =>
  `INSERT OR IGNORE INTO account_snapshot (account_id, captured_at, capture_minute, window_since, window_until, metric, breakdown_value, value, raw) VALUES (1, ${t}, ${Math.floor(t / MIN)}, ${windowSince}, ${t}, 'views', ${q(value)}, ${n(v)}, ${RAW});`;
for (const p of basePosts) {
  for (let off = -120; off <= 120; off++) {
    const t = p.postedAt + off * MIN;
    if (t > now) break;
    const windows = [pacificMidnight(t)];
    if (windows[0]! > pacificMidnight(t - MIN)) windows.unshift(pacificMidnight(t - MIN));
    for (const windowSince of windows) {
      const v = inGap(t) || inLateSplit(t) ? null : demoAccountViews(curvePosts, windowSince, demoBatchCutoff(windowSince, t));
      sql.push(accountSnapshotSql(t, windowSince, 'FOLLOWER', v?.follower ?? null));
      sql.push(accountSnapshotSql(t, windowSince, 'NON_FOLLOWER', v?.nonFollower ?? null));
    }
  }
}

// Hourly account readings while any post is under 2 days old, as the collector polls them (one account-wide hourly
// cadence, so the readings of all posts share one grid): profile visits and follow-type views, with a closing row for
// the previous day on the first poll after a Pacific midnight. The split-gap fixture windows keep their missing counts.
// Seven minutes past the hour, as real polls land: the follower_hour rows the new-follower estimate lines these
// readings up with stay on the hour, so the last follower slice ends after the latest account reading.
const GRID_PHASE = 7 * MIN;
const profileViewsSql = (t: number, windowSince: number) =>
  `INSERT OR IGNORE INTO account_snapshot (account_id, captured_at, capture_minute, window_since, window_until, metric, breakdown_value, value, raw) VALUES (1, ${t}, ${Math.floor(t / MIN)}, ${windowSince}, ${t}, 'profile_views', '', ${demoProfileViews(curvePosts, windowSince, demoBatchCutoff(windowSince, t))}, ${RAW});`;
const firstPost = Math.min(...basePosts.map((p) => p.postedAt));
const gridTimes: number[] = [];
for (let t = Math.floor(firstPost / HOUR) * HOUR + GRID_PHASE; t <= now; t += HOUR) gridTimes.push(t);
for (const t of gridTimes) {
  if (!basePosts.some((p) => t >= p.postedAt && t <= p.postedAt + 2 * DAY + HOUR)) continue;
  const since = pacificMidnight(t);
  const windows = since > pacificMidnight(t - HOUR) ? [pacificMidnight(t - HOUR), since] : [since];
  for (const w of windows) {
    sql.push(profileViewsSql(t, w));
    if (inGap(t) || inLateSplit(t)) continue;
    const v = demoAccountViews(curvePosts, w, demoBatchCutoff(w, t));
    sql.push(accountSnapshotSql(t, w, 'FOLLOWER', v.follower), accountSnapshotSql(t, w, 'NON_FOLLOWER', v.nonFollower));
  }
}

// Follower history: one row per UTC hour for 120 days. The oldest 20 days are 'rebuilt' (as the backfill would write
// them); the rest are 'recorded', with a profile snapshot every 15 minutes so the moments have captures.
const postTimes = posts.map((p) => p.postedAt);
const HISTORY_DAYS = 120;
const REBUILT_DAYS = 20;
const lastHour = Math.floor(now / HOUR) * HOUR;
const firstHour = lastHour - HISTORY_DAYS * 24 * HOUR;
const rebuiltUntil = firstHour + REBUILT_DAYS * 24 * HOUR;
const hourRows: string[] = [];
for (let h = firstHour; h <= lastHour; h += HOUR) {
  // The hour's value is its last capture (:45), or the current count for the hour in progress.
  const at = Math.min(h + 45 * MIN, now);
  hourRows.push(`(1, ${h}, ${demoFollowers(at, postTimes)}, '${h < rebuiltUntil ? 'rebuilt' : 'recorded'}')`);
}
const snapRows: string[] = [];
for (let t = Math.ceil(rebuiltUntil / (15 * MIN)) * 15 * MIN; t <= now; t += 15 * MIN) {
  snapRows.push(`(1, ${t}, ${Math.floor(t / MIN)}, ${demoFollowers(t, postTimes)}, 321, ${posts.length})`);
}
/** Multi-row INSERTs, 200 rows each, to keep the statement count and file size down. */
function chunkInsert(head: string, rows: string[]): void {
  for (let i = 0; i < rows.length; i += 200) sql.push(`${head} VALUES ${rows.slice(i, i + 200).join(',')};`);
}
chunkInsert('INSERT INTO follower_hour (account_id, hour, followers, source)', hourRows);
chunkInsert(
  'INSERT OR IGNORE INTO account_profile_snapshot (account_id, captured_at, capture_minute, followers_count, follows_count, media_count)',
  snapRows,
);

mkdirSync('.wrangler', { recursive: true });
writeFileSync('.wrangler/seed-demo.sql', sql.join('\n') + '\n');
console.log(`Wrote .wrangler/seed-demo.sql (${sql.length} statements)`);
execFileSync(
  'npx',
  ['wrangler', 'd1', 'execute', 'inkling-demo', '--local', '--env', 'demo', '--file', '.wrangler/seed-demo.sql'],
  // On Windows `npx` is `npx.cmd`, which Node can only start through a shell. Args are constants, so this is safe.
  { stdio: 'inherit', shell: process.platform === 'win32' },
);
const breakout = posts.find((p) => isBreakout(p.seed))!;
console.log(`Seeded ${posts.length} posts. Breakout post: ${breakout.id}`);
