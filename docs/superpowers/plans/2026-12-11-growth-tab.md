# Growth Tab Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a third pill tab, Growth (`/growth`), that explains follower growth in plain language: a sentence, a comparison with the creator's own usual, one chart with posts marked, and "After your posts". Home's Followers tile becomes a slim link to it.

**Architecture:**
- The collector keeps an hourly follower rollup (`follower_hour`). For 100+ follower accounts, a best-effort job adds rebuilt days from Instagram's `follows_and_unfollows`.
- `GET /api/growth` reads the rollup, groups it in the viewer's time zone and finds the moments after posts.
- All maths and every user-facing string are pure functions in `src/shared/growth.ts` and `src/shared/growthCopy.ts`, unit-tested verbatim.

**Tech Stack:** Cloudflare Worker + D1 (Hono), React + TanStack Router/Query + Tailwind, ECharts, Vitest (`worker` and `shared` projects), Playwright.

**Spec:** `docs/superpowers/specs/2026-12-11-growth-tab-design.md` (approved). Read it before any task; section numbers below (§) refer to it. Mockup: `docs/superpowers/specs/assets/2026-12-11-growth-tab/growth-page-v3-simple.html`. Where the mockup and the spec differ, the spec wins.

## Global Constraints

- Commits: author `Isaac Wang <personalisaacw@gmail.com>`. Check `git config --get user.email` before the first commit. **No `Co-Authored-By`, no "Generated with Claude Code", no session links** in any commit message.
- Work only in the worktree `/Users/Isaac.Wang/Git/per/gram dash/.claude/worktrees/growth-tab` (branch `growth-tab`).
- E2E and dev servers: other worktrees use port 8787. Always run with `E2E_PORT=8798`, and use node Playwright (`npx playwright test`), not the Playwright MCP.
- Follow `DESIGN.md` tokens and its never-do list: no gradients, no new colours, no shadows outside surface recipes, no motion outside the Motion table, no hover-only information, no red for dips.
- Page copy never contains: net, delta, median, baseline, 48h, 7D, %, attribution, "because", "brought", "drove". (The sheet's "gained minus lost" is the one allowed explanation of net.)
- Minus sign in numbers is U+2212 (`−`). Sentences use exact numbers with thousands separators (`formatExact`); metrics use `formatCompact` with the exact value in the Tooltip.
- Date format "D MMM" = `Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: tz })`, e.g. "8 Dec".
- Time zone: the goal's resolution (`loadGoalContext` rules: saved `account.time_zone`, else a valid `?tz=`, else `UTC`).
- Ranges: `week` = 7 days, `month` = 30 days, `3months` = 90 days, `all` = everything. Labels: "Week", "Month", "3 months", "All". localStorage key `gd-growth-range`.
- Every new SQL statement goes in `HOT_QUERIES` (`src/worker/db.ts`) so `tests/worker/query-plans.test.ts` checks it uses an index or PK.
- Run `npm run typecheck` and `npx vitest run` before each commit; both must pass.

## Ruling recorded during planning (spec §5.3.3)

The spec has M = 3 × range length (21/90/270 days) in the learning chip, but also says "at least 3 windows". These conflict, because 3L days give the current window plus 2 earlier ones.

**Ruling:** "usual" is the median change over the earlier fully covered windows, and needs **at least 2**. The learning chip shows until history (recorded or rebuilt) is at least 3L days. Task 1 updates the spec's sentence to match.

## Review Focus

1. **An account with no profile snapshots, or no account at all.** `/api/growth` returns a valid empty response (`current: null`, empty arrays) and the page shows the no-account or getting-started state without throwing. Tested in Task 4.
2. **Snapshots with `followers_count` NULL** (a partial profile read). They are never written to `follower_hour` and never used as a moment's start or end. Tested in Tasks 3 and 4.
3. **A post whose start capture is missing** (a gap across the post time). That moment is skipped, never computed from a capture hours earlier. Tested in Task 1 (`findMoments`).
4. **A stale or invalid stored range** (`gd-growth-range` = `"all"` after a demo reset to 2 days, or garbage). It clamps to the default enabled range. Tested in Task 1 (`defaultRange`) and Task 9 (e2e with a pre-set localStorage value).
5. **An invalid `tz` query value**, and daylight-saving days. Invalid falls back to UTC; a 23h or 25h day still counts as one calendar day. Tested in Task 1 (`bucketPoints`) and Task 4.

---

## File structure

| File | Responsibility |
|---|---|
| `src/shared/growth.ts` (new) | Types, range rules, bucketing, usual comparison, moments, media type word |
| `src/shared/growthCopy.ts` (new) | Every user-facing string on Growth and the Home tile |
| `src/shared/api-types.ts` | `GrowthResponse` |
| `migrations/0009_follower_growth.sql` (new) | `follower_hour`, backfill from snapshots, `account.follower_rebuild` |
| `src/worker/db.ts` | `follower_hour` upsert inside `insertProfileSnapshot`; growth SQL; `HOT_QUERIES` |
| `src/worker/growth.ts` (new) | `loadGrowth(db, range, tzParam, now)`: builds `GrowthResponse` |
| `src/worker/api.ts` | `GET /api/growth` |
| `src/worker/rebuild.ts` (new) | Rebuild job step |
| `src/worker/ig/client.ts` | `followsAndUnfollows(dayStart, dayEnd)` |
| `src/worker/collector.ts` | Calls the rebuild step after the profile capture |
| `scripts/probe.ts` | A `follows_and_unfollows` probe line |
| `src/shared/demoCurves.ts`, `src/worker/ig/fake.ts`, `scripts/seed-demo.ts` | Demo curve with post jumps; 120 days seeded |
| `src/web/nav/pillNav.ts`, `src/web/components/Icon.tsx` | Third tab and `growth` icon |
| `src/web/routes/growth.tsx` (new), `src/web/main.tsx` | Route |
| `src/web/api.ts` | `useGrowth(range)` |
| `src/web/growth/GrowthPage.tsx`, `GrowthHeader.tsx`, `AfterPosts.tsx`, `GrowthSheet.tsx` (new) | Page sections |
| `src/web/charts/growthOption.ts`, `src/web/components/charts/GrowthChart.tsx` (new) | The one chart |
| `src/web/home/SupportTiles.tsx` | Slim `FollowersTile` |
| `DESIGN.md`, `PRODUCT.md` | §8 changes |
| `tests/e2e/growth.spec.ts` (new), `tests/e2e/pill-nav.spec.ts` | E2E |

**Dependencies:**
- Tasks 1, 2 and 3 are independent and can run in parallel.
- Task 4 needs 1 and 3.
- Tasks 5 and 6 need 3.
- Task 7 needs 2 and 4.
- Task 8 needs 1, 2, 4 and 7.
- Task 9 needs everything before it.
- Task 10 (docs) can run any time after Task 1.

---

### Task 1: Growth maths (`src/shared/growth.ts`)

**Files:**
- Create: `src/shared/growth.ts`
- Create: `tests/shared/growth.test.ts`
- Modify: the spec §5.3.3 "At least 3 windows" sentence, to apply the planning ruling

**Interfaces (Produces):**
```ts
export type GrowthRange = 'week' | 'month' | '3months' | 'all';
export const RANGE_DAYS: { week: 7; month: 30; '3months': 90 };
export const DAY_MS = 86_400_000;
export interface HourPoint { hour: number; followers: number; rebuilt: boolean }   // hour = epoch ms of UTC hour start
export interface GrowthPoint { t: number; followers: number; rebuilt: boolean }
export interface Snapshot { t: number; followers: number }
export type PostType = 'reel' | 'post' | 'story';
export interface PostRef { id: string; postedAt: number; type: PostType; thumbnailUrl: string | null }
export type Comparison = { kind: 'more' | 'about' | 'less' } | { kind: 'learning'; have: number; need: number } | null;
export interface Moment { postIds: string[]; start: number; end: number; change: number; inProgress: boolean }
export interface DayRow { date: string; followers: number; change: number | null; rebuilt: boolean } // date 'YYYY-MM-DD' in tz

export function postType(mediaProductType: string | null): PostType;                 // REELS→reel, STORY→story, else post
export function enabledRanges(firstPointAt: number | null, now: number): GrowthRange[];
export function defaultRange(enabled: GrowthRange[], stored: string | null): GrowthRange;
export function rangeStart(range: GrowthRange, firstPointAt: number, now: number): number; // max(firstPointAt, now - days); all → firstPointAt
export function dailyPoints(hours: HourPoint[], tz: string, now: number): GrowthPoint[];  // last value per local date; recorded wins over rebuilt
export function bucketPoints(hours: HourPoint[], range: GrowthRange, tz: string, now: number, firstPointAt: number): GrowthPoint[];
export function dayRows(hours: HourPoint[], range: GrowthRange, tz: string, now: number, firstPointAt: number): DayRow[]; // newest first
export function compareToUsual(daily: GrowthPoint[], range: GrowthRange, now: number, firstPointAt: number): Comparison;
export function findMoments(snapshots: Snapshot[], posts: PostRef[], from: number, now: number): Moment[];
export function isGettingStarted(firstPointAt: number | null, now: number): boolean;  // span < 24h
```

Rules (from the spec, exact):
- `enabledRanges`:
  - `week` is always enabled.
  - `month` and `3months` need `now − firstPointAt ≥ days × DAY_MS`.
  - `all` needs more than 7 days.
  - `null` gives `['week']`.
- `defaultRange`: the stored value if it is enabled; else `month` if enabled; else `week`.
- `bucketPoints`:
  - `week`: hourly points from `rangeStart`.
  - `month` and `3months`: `dailyPoints` from `rangeStart`.
  - `all`: daily, or one per ISO week (the week's last value) when the span is more than 365 days.
  - The latest hour is always the last point.
- `compareToUsual`:
  - `all` returns `null`.
  - L = the range in days, M = 3L, `have = min(M, floor((now − firstPointAt)/DAY_MS))`. If `have < M`, return `learning`.
  - Windows run back to back, ending at `now`. Window k (k ≥ 1) is `[now − (k+1)L·DAY, now − kL·DAY]`.
  - A window is "covered" when a point lies within 26h of both ends. Its change is the nearest point to the end minus the nearest point to the start.
  - Use the covered earlier windows. Fewer than 2 gives `learning` with `have = M − 1`.
  - `median`; `margin = max(2, 0.25 × |median|)`. `more` if current ≥ median + margin; `less` if current ≤ median − margin; else `about`.
- `findMoments`:
  - Sort posts and group them when the gap from the previous post is 60 min or less.
  - Start: the latest snapshot in `[first − 30 min, first]`. If there is none, skip.
  - Target end: `last + 48h`. If `now ≥ target`, use the snapshot closest to the target within ±60 min (none: skip), with `inProgress = false`. Otherwise use the latest snapshot at or before `now`, with `inProgress = true`.
  - Keep groups whose first post is ≥ `from` and whose `change > 0`. Sort by change descending, then newer first; return the top 3.

- [ ] **Step 1: Write the failing tests** in `tests/shared/growth.test.ts`. One `it` per case, with literal values:
  - `enabledRanges(null, now)` → `['week']`.
  - 8 days of history → `['week','all']`.
  - 30 days → `['week','month','all']`.
  - 90 days → all four.
  - `defaultRange(['week','all'], 'month')` → `'week'`.
  - `defaultRange(['week','month','all'], 'all')` → `'all'`.
  - `defaultRange(['week','month'], 'garbage')` → `'month'`.
  - `dailyPoints` in `America/Toronto` over 2026-11-01 (25h day) yields exactly one point for `2026-11-01`; over 2026-03-08 (23h) exactly one.
  - A rebuilt and a recorded hour on the same local date → the recorded value, `rebuilt: false`.
  - `bucketPoints` `week` returns hourly points only from `now − 7d`.
  - `all` over 400 days returns weekly points.
  - The last point equals the latest hour.
  - `compareToUsual`:
    - `range 'all'` → `null`.
    - 10 days of history for `week` → `{kind:'learning', have:10, need:21}`.
    - 28 days, earlier weekly changes `[3,4,5]`, current `+9` → `more` (median 4, margin 2, 9 ≥ 6).
    - Current `+5` → `about`.
    - Current `+1` → `less`.
    - Median 0, current `+1` → `about` (the floor of 2).
    - Median 40, current `+49` → `about`; current `+51` → `more` (margin 10).
    - Two earlier windows not covered (a 3-day gap) → `learning`.
  - `findMoments` (snapshots every 15 min):
    - A post at T with followers +7 over 48h → one moment `{change:7, inProgress:false}`.
    - Two posts 2 min apart → one moment with both ids, end = second + 48h.
    - No snapshot in `[T−30m, T]` → `[]`.
    - A post 20h old → `inProgress: true`, end = latest snapshot.
    - Change 0 or negative → excluded.
    - Five qualifying posts → the top 3 by change.
    - A post before `from` → excluded.
  - `postType('REELS')` → `'reel'`; `'STORY'` → `'story'`; `'FEED'` or `null` → `'post'`.
  - `isGettingStarted(now − 23h, now)` → true; `now − 25h` → false; `null` → true.

- [ ] **Step 2: Run** `npx vitest run tests/shared/growth.test.ts`. Expected: FAIL, module not found.

- [ ] **Step 3: Implement** `src/shared/growth.ts` with the signatures above. Reuse `localDate` and `addDays` from `src/shared/goal.ts` for local dates; don't write a second date helper.

- [ ] **Step 4: Run** `npx vitest run tests/shared/growth.test.ts`. Expected: PASS.

- [ ] **Step 5: Update** the spec §5.3.3 sentence "At least 3 windows are needed." to "At least 2 earlier fully covered windows are needed; the chip shows "Learning…" until 3 × the range length of history exists."

- [ ] **Step 6: Commit** `git add src/shared/growth.ts tests/shared/growth.test.ts docs/superpowers/specs/2026-12-11-growth-tab-design.md && git commit -m "feat(growth): shared growth maths (ranges, buckets, usual, moments)"`

---

### Task 2: Growth copy (`src/shared/growthCopy.ts`)

**Files:** Create `src/shared/growthCopy.ts` and `tests/shared/growthCopy.test.ts`.

**Interfaces:**
- Consumes `GrowthRange`, `Comparison`, `Moment`, `PostRef` (Task 1). If Task 1 isn't merged yet, import the types from `./growth`; they are fixed by Task 1's Interfaces block.
- Produces:
```ts
export function shortDate(t: number, tz: string): string;                               // "8 Dec"
export function periodPhrase(range: GrowthRange, rangeStartAt: number, firstPointAt: number, now: number, tz: string): string;
export function headline(change: number, period: string): string;
export function gettingStarted(current: number, firstPointAt: number, now: number, tz: string): { title: string; body: string };
export function chipText(c: Comparison, range: GrowthRange): string | null;
export function momentText(m: Moment, posts: PostRef[], tz: string): string;               // without the bold number
export function biggestNote(period: string): string;
export function homeHint(change7d: number | null, sinceStart: boolean): string | null;
export function homeAria(current: number, change7d: number | null, sinceStart: boolean): string;
export function chartAria(range: GrowthRange, period: string, from: number, to: number, postCount: number): string;
export const HOW_WE_KNOW: string;
export const NO_JUMPS: (period: string) => string;
export const SHEET: { title: string; sections: { heading: string; body: string }[]; rebuilt: (since: string) => { heading: string; body: string } };
export const REBUILT_LEGEND: string;
```

- [ ] **Step 1: Write failing tests** asserting these strings verbatim (spec §5.2, §5.3):
  - `periodPhrase`:
    - week → "the past 7 days"; month → "the past month"; 3months → "the past 3 months".
    - all → "since 3 Dec".
    - week with `firstPointAt` 4 days ago → "since you started on 7 Dec".
  - `headline`:
    - `headline(13,'the past 7 days')` → "You gained 13 followers in the past 7 days."
    - `headline(1,…)` → "You gained 1 follower in the past 7 days."
    - `headline(-2,…)` → "You lost 2 followers in the past 7 days."
    - `headline(0,…)` → "Your follower count didn't change in the past 7 days."
    - `headline(12431,…)` contains "12,431".
  - `gettingStarted`, same local day → `{ title: "You have 58 followers.", body: "We started counting today. Check back tomorrow to see how you're growing and which posts stand out." }`. Previous local day → "…counting yesterday…".
  - `chipText`:
    - more/week → "More than a usual week"; about/month → "About a usual month"; less/3months → "Less than a usual 3 months".
    - learning `{have:8,need:21}` → "Learning what's usual for you · 8 of 21 days".
    - `null` → `null`.
  - `momentText`:
    - Finished single reel → "in the 2 days after your 8 Dec reel".
    - Two reels → "in the 2 days after your 8 Dec reels".
    - A post and a reel grouped → "in the 2 days after your 8 Dec posts".
    - In progress → "so far, since your 8 Dec reel went up".
  - `biggestNote('the past month')` → "Your biggest jump in the past month".
  - `NO_JUMPS('the past 7 days')` → "None of your posts in the past 7 days were followed by a jump."
  - `homeHint`:
    - `(3,false)` → "+3 in the past 7 days"; `(-2,false)` → "−2 in the past 7 days" (U+2212); `(0,false)` → "No change in the past 7 days".
    - `(3,true)` → "+3 since you started"; `(null, …)` → `null`.
  - `homeAria(58,3,false)` → "Followers: 58, up 3 in the past 7 days. Open Growth". `(58,-2,false)` → "…down 2…". `(58,0,false)` → "Followers: 58, no change in the past 7 days. Open Growth".
  - `chartAria('month','the past month',1204,1246,3)` → "Followers over the past month, from 1,204 to 1,246, 3 posts marked." (1 post → "1 post marked").
  - `HOW_WE_KNOW` = "We line up your follower count with when you posted. Instagram doesn't tell us who followed or why."
  - `REBUILT_LEGEND` = "Dashed: rebuilt from Instagram's daily counts".
  - `SHEET.title` = "How Growth works". The section headings and bodies match spec §5.3.7 exactly, in order: How we know, What we can't know, What "usual" means, Gaps. `SHEET.rebuilt('3 Dec')` returns the Rebuilt days paragraph with "[D MMM]" filled in.
  - One test scans every exported string for the banned words in Global Constraints. "gained minus lost" is allowed only in `SHEET`.

- [ ] **Step 2: Run** `npx vitest run tests/shared/growthCopy.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** `momentText` takes the type word from the group's posts: all the same type → that word, pluralised when there are 2 or more; mixed → "posts".
- [ ] **Step 4: Run** the tests. Expected: PASS.
- [ ] **Step 5: Commit** `feat(growth): plain-language copy for Growth and the Home tile`

---

### Task 3: `follower_hour` table and recorded writes

**Files:**
- Create: `migrations/0009_follower_growth.sql`
- Modify: `src/worker/db.ts` (`insertProfileSnapshot` at ~167; `HOT_QUERIES`)
- Test: `tests/worker/follower-hour.test.ts` (new), `tests/worker/schema.test.ts`

**Interfaces (Produces):**
- Table `follower_hour (account_id INTEGER NOT NULL, hour INTEGER NOT NULL, followers INTEGER NOT NULL, source TEXT NOT NULL CHECK (source IN ('recorded','rebuilt')), PRIMARY KEY (account_id, hour))`.
- Column `account.follower_rebuild TEXT`.
- `export const HOUR_MS = 3_600_000` in db.ts.
- `export async function upsertFollowerHour(db: D1Database, accountId: number, hour: number, followers: number, source: 'recorded' | 'rebuilt'): Promise<void>`. A recorded write always replaces the row. A rebuilt write never replaces a recorded row: `INSERT … ON CONFLICT(account_id, hour) DO UPDATE SET followers=excluded.followers, source=excluded.source WHERE follower_hour.source='rebuilt' OR excluded.source='recorded'`.
- `FOLLOWER_HOURS_SQL`: `SELECT hour, followers, source FROM follower_hour WHERE account_id = ? AND hour >= ? ORDER BY hour`.
- `FIRST_FOLLOWER_HOUR_SQL`: `SELECT MIN(hour) AS h FROM follower_hour WHERE account_id = ?`.
- `FIRST_RECORDED_HOUR_SQL`: the same with `AND source='recorded'` (min hour and its followers). Add an index if the query plan needs it.

- [ ] **Step 1: Write failing tests** in `tests/worker/follower-hour.test.ts`:
  - The migration backfills one recorded row per UTC hour from existing snapshots, holding the hour's **last** non-null `followers_count`. Insert 3 snapshots in one hour (100, NULL, 102) and 1 in the next (103), then re-run the migration's backfill statement → rows `[102, 103]`.
  - `insertProfileSnapshot` with `followersCount: 58` writes `follower_hour` for `floor(capturedAt/HOUR_MS)*HOUR_MS`, value 58. A later capture in the same hour with 59 → 59.
  - `followersCount: null` → no `follower_hour` row is written or changed.
  - `upsertFollowerHour` rebuilt over recorded → unchanged; recorded over rebuilt → replaced, `source` `'recorded'`.
  - `schema.test.ts` lists `follower_hour`; `account` has `follower_rebuild`.
- [ ] **Step 2: Run** `npx vitest run tests/worker/follower-hour.test.ts tests/worker/schema.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the migration. The backfill is `INSERT INTO follower_hour SELECT account_id, (capture_minute/60)*3600000, followers_count, 'recorded' FROM account_profile_snapshot s WHERE followers_count IS NOT NULL AND capture_minute = (SELECT MAX(capture_minute) FROM account_profile_snapshot t WHERE t.account_id=s.account_id AND t.capture_minute/60 = s.capture_minute/60 AND t.followers_count IS NOT NULL)`. Then the upsert inside `insertProfileSnapshot` (the same `db.batch` as the snapshot insert), and register the new SQL in `HOT_QUERIES`.
- [ ] **Step 4: Run** `npx vitest run tests/worker`. Expected: PASS, including `query-plans.test.ts`.
- [ ] **Step 5: Commit** `feat(growth): hourly follower rollup and backfill migration`

---

### Task 4: `GET /api/growth`

**Files:**
- Create: `src/worker/growth.ts`
- Modify: `src/worker/api.ts` (next to `/api/goal`, ~348), `src/shared/api-types.ts`, `src/worker/db.ts`
- Test: `tests/worker/growth-api.test.ts`

**Interfaces:**
- Consumes Task 1 (all functions) and Task 3 (SQL, table).
- Produces:
```ts
// api-types.ts
export interface GrowthResponse {
  now: number; range: GrowthRange; tz: string;
  enabledRanges: GrowthRange[];
  firstRecordedAt: number | null; firstPointAt: number | null; rangeStartAt: number | null;
  current: number | null; change: number | null;
  comparison: Comparison;
  points: GrowthPoint[];
  posts: PostRef[];          // markers: every post in the range
  moments: Moment[];         // top 3
  days: DayRow[];            // for the sheet table, newest first
  hasRebuilt: boolean;       // rebuilt points in the range
  homeSummary: { current: number | null; change7d: number | null; sinceStart: boolean };
}
// src/worker/growth.ts
export async function loadGrowth(db: D1Database, range: string | null, tzParam: string | null, now: number): Promise<GrowthResponse>;
```
- The `range` query value is validated (an unknown value gives `'week'`). The tz is resolved as in `loadGoalContext`; extract the 3-line resolution into an exported `resolveTimeZone(saved, tzParam)` in `src/worker/goal.ts` rather than copying it.
- The response's `range` is the requested range if enabled, else `defaultRange(enabled, null)`.
- `change` = the last point's followers minus the first point's at or after `rangeStartAt`.
- `homeSummary.change7d` = the change over `max(now−7d, firstPointAt)`. `sinceStart` = history shorter than 7 days.
- Moments: load posts with `posted_at >= rangeStartAt − 60min` (columns `id, posted_at, media_product_type, thumbnail_url`). For each group, fetch the start snapshot and the snapshots nearest the end target with `LIMIT 1` queries on `account_profile_snapshot` (`followers_count IS NOT NULL`, by `capture_minute`), in one `db.batch`. Pass them to `findMoments`.

- [ ] **Step 1: Write failing tests**, following `tests/worker/api.test.ts`: `app.request`, fake timers with `PIN`, raw inserts.
  - No account → 200; `current: null`, `points: []`, `moments: []`, `enabledRanges: ['week']`.
  - Account with no snapshots → the same.
  - 8 days of hourly data → `range=month` is answered as `week`, `enabledRanges` is `['week','all']`, and `comparison` is learning `{have:8, need:21}`.
  - `range=bogus` → `week`; `tz=Not/AZone` → `tz: 'UTC'`; `tz=America/Toronto` → `tz` echoed and days grouped in Toronto.
  - A reel with snapshots +7 over 48h → `moments[0]` `{change:7}`; `posts` holds it with `type:'reel'`.
  - A post whose start snapshot has NULL `followers_count` and no other capture in the window → no moment.
  - Rebuilt rows before recorded ones → `hasRebuilt: true`, `firstPointAt` = the first rebuilt hour, and `firstRecordedAt` = the first recorded hour.
  - `homeSummary` on 8 days with +13 over the last 7 → `{current:58, change7d:13, sinceStart:false}`; on 3 days → `sinceStart:true`.
  - `days` is newest first; `change` is `null` on the oldest row.
- [ ] **Step 2: Run** `npx vitest run tests/worker/growth-api.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `loadGrowth`, `resolveTimeZone` and the route `app.get('/api/growth', …)`.
- [ ] **Step 4: Run** `npx vitest run tests/worker` (the goal tests must still pass after the `resolveTimeZone` extraction). Expected: PASS.
- [ ] **Step 5: Commit** `feat(growth): /api/growth endpoint`

---

### Task 5: Rebuild job for 100+ follower accounts

**Files:**
- Create: `src/worker/rebuild.ts`, `tests/worker/rebuild.test.ts`, `tests/fixtures/follows-unfollows.json`
- Modify: `src/worker/ig/client.ts` (interface ~80, new method after `accountViewsByFollowType`), `src/worker/ig/fake.ts`, `src/worker/collector.ts` (~after line 306), `scripts/probe.ts`, `tests/worker/ig-client.test.ts`

**Interfaces:**
- Consumes Task 3 (`upsertFollowerHour`, `FIRST_RECORDED_HOUR_SQL`, `account.follower_rebuild`).
- Produces:
```ts
// client.ts, added to InstagramClient
followsAndUnfollows(dayStart: number, dayEnd: number): Promise<IgResult<{ follows: number | null; unfollows: number | null }>>;
// rebuild.ts
export const REBUILD_DAYS_PER_TICK = 10;
export const REBUILD_MAX_DAYS = 90;
export async function rebuildStep(db: D1Database, client: InstagramClient, accountId: number, followersNow: number, now: number): Promise<'skipped' | 'progress' | 'done' | 'unavailable'>;
```
- The request is `GET /{id}/insights` with `metric=follows_and_unfollows, period=day, metric_type=total_value, breakdown=follow_type, since, until` (seconds).
- Parse `data[0].total_value.breakdowns[0].results[]`: `dimension_values[0] === 'FOLLOWER'` → follows, `'NON_FOLLOWER'` → unfollows. No results → both null.
- The fake client returns `{ follows: null, unfollows: null }` (demo never calls it; see Task 6).
- `rebuildStep` rules (spec §6.2):
  - Returns `skipped` when `followersNow < 100` or state is `done`/`unavailable`.
  - It walks back over Pacific days from the day before the first recorded hour's Pacific day (`pacificMidnight`, `previousPacificMidnight` from `src/shared/schedule.ts`), starting at the reached date stored in `running:<YYYY-MM-DD>`. It does at most `REBUILD_DAYS_PER_TICK` days per call and stops at `REBUILD_MAX_DAYS`.
  - `count(day−1 end) = count(day end) − follows + unfollows`, anchored on the first recorded hour's followers.
  - It writes `upsertFollowerHour(…, hour of (day end − 1 ms), …, 'rebuilt')`.
  - `IgError` of kind `unsupported_metric` or `permission`, or both values null on the **first** day → `unavailable`. Null on a later day → `done`. Other errors → rethrown to the caller, state unchanged.
- In the collector, after a successful profile capture, call `rebuildStep` inside its own try/catch. Its errors go only to `note()`-free logging: never `outcome.soft`, never pausing, never `last_error`.

- [ ] **Step 1: Write the fixture** `tests/fixtures/follows-unfollows.json` from Meta's documented `total_value` + `breakdowns` shape (copy the structure of `tests/fixtures/account-follow-type.json`, with metric name `follows_and_unfollows` and results `FOLLOWER: 5`, `NON_FOLLOWER: 2`).
- [ ] **Step 2: Write failing tests:**
  - `ig-client.test.ts`: `followsAndUnfollows` sends exactly those params and parses the fixture to `{follows:5, unfollows:2}`. An empty `results` gives nulls.
  - `rebuild.test.ts`, with a stub client:
    - 58 followers → `skipped`, no calls.
    - 150 followers, first recorded hour at 1,000 followers, stub returning follows 5 / unfollows 2 every day → 10 rebuilt rows on the first call with values 997, 994, …. The state is `running:<date>`.
    - Nine more calls → 90 rows total, then `done`.
    - `unsupported_metric` on the first call → `unavailable`, no rows.
    - Nulls on the first day → `unavailable`; nulls on day 4 → `done` with 3 rows.
    - A rebuilt row never overwrites a recorded hour.
  - `collector.test.ts`: a throwing `followsAndUnfollows` doesn't add to `outcome.soft` or set `last_error`.
- [ ] **Step 3: Run** `npx vitest run tests/worker/rebuild.test.ts tests/worker/ig-client.test.ts tests/worker/collector.test.ts`. Expected: FAIL.
- [ ] **Step 4: Implement** the client method, the fake method, `rebuildStep`, and the collector call. Add a probe line `call('follows and unfollows', …)` in `scripts/probe.ts` with the same params for yesterday's Pacific day, printing the breakdown values.
- [ ] **Step 5: Run** `npx vitest run tests/worker`. Expected: PASS.
- [ ] **Step 6: Commit** `feat(growth): rebuild up to 90 days for 100+ follower accounts`

---

### Task 6: Demo data with post jumps

**Files:** Modify `src/shared/demoCurves.ts` (~104), `src/worker/ig/fake.ts` (`me()` ~32), `scripts/seed-demo.ts` (~176-182 and `created_at` ~47). Tests: `tests/shared/demoCurves.test.ts`, `tests/worker/ig-fake.test.ts`.

**Interfaces:**
- Consumes Task 3 (table, `follower_rebuild`).
- Produces `export function demoFollowers(t: number, postTimes: number[]): number`. The value is:
  - the existing drift (`12_000 + 8/day` since `FOLLOWER_EPOCH`),
  - plus, for each post time `p ≤ t`, a jump of `30 + (p mod 7) × 6` followers spread linearly over `[p, p+48h]`,
  - minus fixed dips of 4 followers spread over a day, on every 17th day since `FOLLOWER_EPOCH`.

  It is rounded down and deterministic.

- [ ] **Step 1: Write failing tests:**
  - `demoFollowers` is non-decreasing except on dip days.
  - At `p + 48h` it is higher than without the post by exactly the jump size.
  - It is continuous: the difference between `t` and `t+15min` is at most 3.
  - `fake.me()` reads `posted_at` from `demo_media` and returns `demoFollowers(now, those)`.
- [ ] **Step 2: Run** `npx vitest run tests/shared/demoCurves.test.ts tests/worker/ig-fake.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement**, then change `seed-demo.ts`:
  - Replace the 14-day daily loop with hourly `follower_hour` rows for 120 days. Hours 0–20 days of that span (the oldest 20 days) are `'rebuilt'` and the rest `'recorded'`; also write `account_profile_snapshot` rows every 15 min for the recorded part, so moments have captures.
  - Set `follower_rebuild = 'done'`.
  - Set `created_at` to 120 days ago.
  - Make sure seeded `demo_media` includes at least 3 posts inside the last 30 days and 2 posts within 5 minutes of each other.
- [ ] **Step 4: Verify** `npm run demo:reset`, then `curl -s "localhost:8798/api/growth?range=month&tz=America/Toronto"` while `E2E_PORT=8798 npm run demo:ci` is running. Expected: `points.length` 30–31, `moments.length` ≥ 1, `hasRebuilt: false` for month (and `true` for `range=all`), and `comparison.kind` ∈ more/about/less. Stop the server you started.
- [ ] **Step 5: Run** `npx vitest run`. Expected: PASS.
- [ ] **Step 6: Commit** `feat(growth): demo follower history with post jumps and rebuilt days`

---

### Task 7: Growth tab in the nav, route shell, data hook

**Files:**
- Modify: `src/web/nav/pillNav.ts`, `src/web/components/Icon.tsx`, `src/web/main.tsx:15`, `src/web/api.ts`
- Create: `src/web/routes/growth.tsx`
- Test: `tests/web/pillNav.test.ts`, `tests/web/icon.test.ts`, `tests/e2e/pill-nav.spec.ts`

**Interfaces:**
- Consumes `GrowthResponse` (Task 4).
- Produces:
  - `NAV_TABS[2] = { to: '/growth', label: 'Growth', icon: 'growth' }` (widen the `satisfies` unions).
  - `activeTabIndex('/growth' | '/growth/…') === 2`.
  - `IconName` gains `'growth'`: Lucide `trending-up` geometry on the 16px grid, e.g. `<polyline points="14.5 4.5 9 10 6 7 1.5 11.5"/><polyline points="10.5 4.5 14.5 4.5 14.5 8.5"/>`.
  - `export const growthRoute` (path `/growth`, component `GrowthPage` from Task 8; until Task 8 lands, a placeholder `<h1>Growth</h1>`).
  - `export function useGrowth(range: GrowthRange)`: TanStack query key `['growth', range]`, URL `/api/growth?range=…&tz=${deviceTimeZone()}`, same options as `LIST`, `placeholderData: keepPreviousData` so switching range doesn't flash a skeleton.

- [ ] **Step 1: Update failing tests:**
  - `pillNav.test.ts`: labels `['Home','Posts','Growth']`; `/growth` → 2; `/growth/x` → 2.
  - `icon.test.ts`: includes `'growth'`.
  - `pill-nav.spec.ts`: every `['Home','Posts']` loop becomes `['Home','Posts','Growth']`. Add a test that the Growth href is `/growth` and becomes `aria-current` after a click; a hold-and-slide from Home to Growth lands on `/growth`; Tab order is Home, Posts, Growth; at 320×640 all three tabs are visible, at least 44px, with no overlap (bounding boxes) in normal and shrunk states.
- [ ] **Step 2: Run** `npx vitest run tests/web` and `E2E_PORT=8798 npx playwright test tests/e2e/pill-nav.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** If the 320px check fails, add a three-tab rule in `pill.css` lowering `.pill-tab` `min-width` (normal 84px, shrunk 60px); don't change other values.
- [ ] **Step 4: Run** both commands again. Expected: PASS.
- [ ] **Step 5: Commit** `feat(growth): Growth tab, icon, route and data hook`

---

### Task 8: Growth page (UI)

**Files:**
- Create: `src/web/growth/GrowthPage.tsx`, `GrowthHeader.tsx`, `AfterPosts.tsx`, `GrowthSheet.tsx`, `src/web/charts/growthOption.ts`, `src/web/components/charts/GrowthChart.tsx`
- Modify: `src/web/routes/growth.tsx`
- Test: `tests/web/growthOption.test.ts`

**Interfaces:**
- Consumes `useGrowth` (Task 7), all copy (Task 2), `GrowthResponse` (Task 4), `SegmentedControl`, `BottomSheet` (`src/web/components/BottomSheet.tsx`), `EChart`, `QueryError`, `Skeleton`, `Tooltip`, and `formatCompact`/`formatExact`.
- Produces `export function growthOption(input: { points: GrowthPoint[]; posts: PostRef[]; theme: ChartTheme; draw: boolean }): EChartsOption` and `export function GrowthPage()`.

Build exactly spec §5.3 items 1–8, in that order, in a single column (`max-w-[40rem] mx-auto`) at every width. Details the spec leaves to you:
- **Range state:** `useState` initialised from `defaultRange(enabledFromLastResponse ?? ['week'], localStorage['gd-growth-range'])`. After the first response, re-clamp with `defaultRange(data.enabledRanges, stored)`. Write localStorage on change. Disabled `SegmentedControl` options are the ranges not in `enabledRanges`.
- **Getting started:** when `isGettingStarted(data.firstPointAt, data.now)`, render only the title, the `gettingStarted` body and `HOW_WE_KNOW` with More.
- **Chart:** modelled on `viewsOption.ts` and `ViewsChart.tsx` (drag readout, arrow keys, Esc).
  - The line series carries recorded points. A second series (`--ink-3`, 2px, `lineDash [6,5]`) carries rebuilt points plus the first recorded point so the two join.
  - Post markers are a `scatter` series: symbol `circle`, size 9, `itemStyle { color: surface, borderColor: ink, borderWidth: 1.6 }`, `silent: true`, y interpolated from neighbouring points.
  - Y min and max are the data min and max padded 8%, with labels only at those two values. X labels only at the first and last point: "D MMM" and "Today".
  - Draw-in when `draw` (the first render and range changes only).
  - A gap breaks the line: insert `null` between points more than 2h apart (week) or more than 1 local day apart.
  - The readout text is "8 Dec · 58 followers" (week adds the time, "8 Dec, 9 PM").
- **After your posts:** each row is a `Link` to `/posts/$postId` (the first id) with the thumbnail 30×38 radius 6, **+N** in bold tabular, `momentText`, and `biggestNote` on row 0 when there are 2 or more rows. Rows are at least 44px with press scale .97. Empty → `NO_JUMPS(period)`.
- **Sheet:** `BottomSheet` with title `SHEET.title`, the sections, `SHEET.rebuilt(shortDate(firstRecordedAt))` only when `hasRebuilt`, and a `<details>` "Show as table" with columns Date · Followers · Change (with signs, U+2212) from `data.days`, rebuilt rows labelled "rebuilt".
- **Legend:** `REBUILT_LEGEND` under the chart only when `hasRebuilt`.

- [ ] **Step 1: Write failing unit tests** in `tests/web/growthOption.test.ts`:
  - Recorded and rebuilt series split, with the join point present in both.
  - A 3h gap in week data puts a `null` in the series.
  - The marker y is interpolated (posted halfway between 50 and 54 → 52).
  - Y axis min/max = data ± 8% of the span.
  - Only two y labels.
  - `draw: false` → `animation: false`.
- [ ] **Step 2: Run** `npx vitest run tests/web/growthOption.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the option builder, then the components.
- [ ] **Step 4: Run** `npx vitest run` and `npm run typecheck`. Expected: PASS.
- [ ] **Step 5: UI verify loop** (UI-WORKFLOW). Write the expectation first: "Sentence is the largest text on the page; chip directly under it; one chart; list rows are thumbnail + bold number + sentence; nothing red; the How we know line is visible without scrolling on desktop." Then, with `E2E_PORT=8798 npm run demo:ci` running:
  - Screenshot `/growth` with node Playwright at 1440×900, 390×844 and 320×640, in light and dark, with `gd-surface` set to `depth`, `glass` and `spotlight`, for Week, Month and All, and with the sheet open.
  - Save the screenshots to `docs/superpowers/specs/assets/2026-12-11-growth-tab/build/`.
  - Check the console for errors.
  - Compare against `growth-page-v3-simple.html` and fix gaps (up to 3 rounds).
  - Stop the server you started.
- [ ] **Step 6: Commit** `feat(growth): Growth page`

---

### Task 9: Slim Home tile, e2e, final UI review

**Files:**
- Modify: `src/web/home/SupportTiles.tsx:10-45` (`FollowersTile`), `src/web/routes/index.tsx:95`
- Create: `tests/e2e/growth.spec.ts`
- Modify: `tests/e2e/redesign-home.spec.ts` only if a position assertion breaks; keep its intent

**Interfaces:**
- Consumes `useGrowth('week')` (`homeSummary`) and `homeHint`/`homeAria` (Task 2).
- `FollowersTile` props become `{ data: GrowthResponse | undefined; error: Error | null; className?: string }`. `index.tsx` passes `useGrowth('week')`.

Tile: `data-tile="support" data-followers-tile`. Inside it:
- a `MetricCard` (label "Followers", icon `followers`, the value);
- the `homeHint` line in `--ink-2`;
- a trailing `›` in `--ink-3`;
- a stretched `Link to="/growth"` with `aria-label={homeAria(…)}` (the pattern of the goal tile's stretched title link);
- press scale .97;
- no `Sparkline`.

- [ ] **Step 1: Write failing e2e** `tests/e2e/growth.spec.ts` against the demo:
  - The Home followers tile shows "in the past 7 days" and no svg sparkline. Clicking it lands on `/growth` with the Growth tab `aria-current`.
  - `/growth` shows a sentence matching `/^You (gained|lost) [\d,]+ followers? in the past month\.$|^Your follower count didn't change in the past month\.$/`.
  - The chip text matches `/^(More than|About|Less than) a usual month$/`.
  - Switching to Week changes the sentence to "the past 7 days". Reload keeps Week (localStorage).
  - Pre-setting `localStorage['gd-growth-range']='garbage'` loads Month.
  - The first "After your posts" row link goes to `/posts/`.
  - "More" opens a dialog titled "How Growth works", "Show as table" reveals a table with a "Date" header, and Esc closes it.
  - On All, the text "Dashed: rebuilt from Instagram's daily counts" is visible.
  - The body text contains none of: " net ", "48h", "7D", "%", "because".
  - No console errors on Home or Growth.
- [ ] **Step 2: Run** `E2E_PORT=8798 npx playwright test tests/e2e/growth.spec.ts`. Expected: FAIL (the tile still has a sparkline).
- [ ] **Step 3: Implement** the slim tile.
- [ ] **Step 4: Run** the full suite: `npx vitest run`, `npm run typecheck`, `E2E_PORT=8798 npx playwright test`. Expected: all PASS. Fix any existing spec that asserted the old tile, keeping its intent.
- [ ] **Step 5: UI review** (UI-WORKFLOW Scenario 1, steps 8–9):
  - Run `/impeccable critique growth page` and `/impeccable audit growth page`, plus `npx impeccable detect src/web/growth` and `npx impeccable detect http://localhost:8798/growth`.
  - Fix P0/P1, then `/impeccable polish` and `/impeccable harden` on the Growth page.
  - Re-run the verify loop at 1440, 390 and 320, in light and dark, for Home and Growth.
  - Save the screenshots to `…/assets/2026-12-11-growth-tab/build/`.
- [ ] **Step 6: Commit** `feat(growth): slim Followers tile opens Growth; e2e`

---

### Task 10: DESIGN.md and PRODUCT.md

**Files:** Modify `DESIGN.md` (Navigation ~102, Components, Charts, new section), `PRODUCT.md`. Test: `tests/web/tokens.test.ts` must still pass (it parses DESIGN.md tokens).

- [ ] **Step 1: Add the DESIGN.md section "Showing data to people"**, placed after "Brand" and before "Motion", with the 10 principles exactly as in spec §8, including each source in brackets, and the closing rule: "Each new data screen's spec must state how it meets each principle." Then add:
  - Navigation: three tabs (Home, Posts, Growth).
  - Components: a "Growth page" bullet (the §5.3 structure in one paragraph), a "Followers tile (Home)" bullet replacing the sparkline description, and "After your posts" and "Comparison chip" bullets with their tokens.
  - Charts: a "**Follower chart**" paragraph (min/max labels, post markers, rebuilt dashed line, gaps break the line, draw-in rule) that names it as the one exception to the gridlines-at-0/middle/top rule.
- [ ] **Step 2: Update PRODUCT.md:**
  - "What it must do" gains "Growth: how the follower count is trending, in plain words, and the posts that came before jumps."
  - Home's "followers trend" becomes "a slim followers tile that opens Growth".
  - Users gains: "Later, friends the owner sets up, who may not be data-savvy: every data screen must make sense without explanation."
- [ ] **Step 3: Run** `npx vitest run tests/web/tokens.test.ts`. Expected: PASS.
- [ ] **Step 4: Commit** `docs(growth): Showing data to people principles; Growth in DESIGN and PRODUCT`

---

## Later list (do not build in this branch)
- Remove the unused `followers` array from `/api/account/overview`.
- More growth metrics in the Growth tab.
- Show follows and unfollows separately for 100+ accounts.
- A notification when "usual" becomes available.
