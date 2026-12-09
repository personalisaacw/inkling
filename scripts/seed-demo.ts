// Seeds the LOCAL demo D1 database (ig-dashboard-demo) with 9 posts and their history.
// Run via `npm run seed:demo`. Imports only pure modules from src/shared.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { CAPTURE_END_MIN, pacificMidnight } from '../src/shared/schedule';
import { demoAccountViews, demoBatchCutoff, demoComments, demoFollowers, demoMediaTotals, isBreakout } from '../src/shared/demoCurves';

const MIN = 60_000;
const HOUR = 3_600_000;
const DAY = 86_400_000;
const RAW = "'{\"demo\":true}'";

const q = (s: string | null) => (s === null ? 'NULL' : `'${s.replace(/'/g, "''")}'`);
const n = (v: number | null) => (v === null ? 'NULL' : String(v));

const now = Math.floor(Date.now() / MIN) * MIN;

// Ages in hours; the newest (~30h) is still 'tracking', the rest are 'complete'.
const BASE_PLAN = [
  { ageH: 30, seed: 7, type: 'REELS', caption: 'Behind the scenes of this week’s shoot' },
  { ageH: 60, seed: 9, type: 'REELS', caption: '3 things I wish I knew before starting out' },
  { ageH: 4.5 * 24, seed: 14, type: 'FEED', caption: 'Sunday reset: slow morning, strong coffee' },
  { ageH: 6 * 24, seed: 21, type: 'REELS', caption: 'POV: Monday morning with a deadline' },
  { ageH: 8 * 24, seed: 5, type: 'FEED', caption: 'Quick tip that saved me hours this week' },
  { ageH: 10 * 24, seed: 11, type: 'REELS', caption: 'Day in my life as a full-time creator' },
  { ageH: 12 * 24, seed: 20, type: 'FEED', caption: 'New desk setup, same chaos' },
  { ageH: 13.5 * 24, seed: 13, type: 'REELS', caption: 'Testing the viral trend so you do not have to' },
  // SPLIT-GAP FIXTURE (demo-seed-9): Meta's account-level counts only start ~40 min after posting, so the split view
  // shows the striped "no split" band over the first 40 minutes and the one-time "Why the lines start late" hint.
  { ageH: 7 * 24, seed: 4, type: 'FEED', caption: 'Weekend market haul: what I actually bought' },
] as const;
const PLAN = BASE_PLAN.map((p, i) => ({ ...p, ageH: p.ageH + (i % 3) * 0.37 }));

const posts = PLAN.map((p, i) => ({
  id: `demo-seed-${i + 1}`,
  postedAt: Math.floor((now - p.ageH * HOUR) / MIN) * MIN,
  seed: p.seed,
  type: p.type,
  caption: p.caption,
}));
if (!posts.some((p) => isBreakout(p.seed))) throw new Error('seed set needs a breakout post');

const sql: string[] = [];
for (const t of [
  'media_comment',
  'capture_gap',
  'media_snapshot',
  'account_snapshot',
  'account_profile_snapshot',
  'media',
  'demo_media',
  'account',
]) {
  sql.push(`DELETE FROM ${t};`);
}
sql.push(
  `INSERT INTO account (id, ig_user_id, username, created_at) VALUES (1, 'demo-ig-user', 'demo_creator', ${now - 15 * DAY});`,
);

// Capture ends at 48 h (CAPTURE_END_MIN). Two posts are DELIBERATE backward-compatibility fixtures: they keep the
// old captures to 60 h (3600 min) that older data has, so the legacy path (clamp to 48 h, pace frozen at 48 h) stays
// exercised. Do not "fix" them to 2880.
const LEGACY_END_MIN = 3600;
const LEGACY_IDS = new Set(['demo-seed-2', 'demo-seed-3']);
const endMinFor = (id: string) => (LEGACY_IDS.has(id) ? LEGACY_END_MIN : CAPTURE_END_MIN);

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
    `INSERT INTO media (id, account_id, media_type, media_product_type, caption, permalink, thumbnail_url, posted_at, detected_at, status) VALUES (${q(p.id)}, 1, ${q(p.type === 'REELS' ? 'VIDEO' : 'IMAGE')}, ${q(p.type)}, ${q(p.caption)}, ${q(`https://www.instagram.com/p/${p.id}/`)}, NULL, ${p.postedAt}, ${p.postedAt}, ${q(status)});`,
  );
  const commentAge = Math.min((now - p.postedAt) / MIN, endMin);
  for (const c of demoComments(p.seed, commentAge)) {
    sql.push(
      `INSERT INTO media_comment (media_id, comment_id, username, text, like_count, commented_at) VALUES (${q(p.id)}, ${q(c.id)}, ${q(c.username)}, ${q(c.text)}, ${c.likeCount}, ${p.postedAt + c.ageMin * MIN});`,
    );
  }
  sql.push(`UPDATE media SET comments_fetched_at = ${now} WHERE id = ${q(p.id)};`);
  for (const age of captureAges((now - p.postedAt) / MIN, endMin)) {
    const t = p.postedAt + age * MIN;
    const d = demoMediaTotals(p.seed, age);
    sql.push(
      `INSERT INTO media_snapshot (media_id, captured_at, capture_minute, minutes_since_post, views, reach, likes, comments, shares, saved, total_interactions, follows, profile_visits, raw) VALUES (${q(p.id)}, ${t}, ${Math.floor(t / MIN)}, ${age}, ${n(d.views)}, ${n(d.reach)}, ${n(d.likes)}, ${n(d.comments)}, ${n(d.shares)}, ${n(d.saved)}, ${n(d.totalInteractions)}, ${n(d.follows)}, ${n(d.profileVisits)}, ${RAW});`,
    );
  }
}

// Account follow-type snapshots every minute around each post, like the collector writes them: the window is the
// Pacific day (since = Pacific midnight), values land in 12-minute batches, and a Pacific midnight crossed gets a
// closing snapshot of the previous day's window.
const curvePosts = posts.map((p) => ({ postedAt: p.postedAt, seed: p.seed }));
// The second-newest post gets no account counts from posting until past the API's read window (+120 min), so no
// update lands after it went up and its minutes read "Split unavailable". (A gap of only the first hour would leave
// the first later update covering the whole hour as "measured".)
const byNewest = [...posts].sort((x, y) => y.postedAt - x.postedAt);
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
for (const p of posts) {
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

// Daily profile snapshots for 14 days.
for (let d = 14; d >= 0; d--) {
  const t = now - d * DAY;
  sql.push(
    `INSERT OR IGNORE INTO account_profile_snapshot (account_id, captured_at, capture_minute, followers_count, follows_count, media_count) VALUES (1, ${t}, ${Math.floor(t / MIN)}, ${demoFollowers(t)}, 321, ${posts.length});`,
  );
}

mkdirSync('.wrangler', { recursive: true });
writeFileSync('.wrangler/seed-demo.sql', sql.join('\n') + '\n');
console.log(`Wrote .wrangler/seed-demo.sql (${sql.length} statements)`);
execFileSync(
  'npx',
  ['wrangler', 'd1', 'execute', 'ig-dashboard-demo', '--local', '--env', 'demo', '--file', '.wrangler/seed-demo.sql'],
  // On Windows `npx` is `npx.cmd`, which Node can only start through a shell. Args are constants, so this is safe.
  { stdio: 'inherit', shell: process.platform === 'win32' },
);
const breakout = posts.find((p) => isBreakout(p.seed))!;
console.log(`Seeded ${posts.length} posts. Breakout post: ${breakout.id}`);
