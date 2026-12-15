# Follower split: Pacific-day window, measured vs projected — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the collector ask Meta for a window it answers (Pacific midnight → now), attribute each Meta batch's follower/non-follower ratio to the post's exact per-minute views, and show per minute whether the split is Measured, Projected, No split yet or Split unavailable.

**Architecture:** Collector stores one account snapshot per poll with `window_since` = Pacific midnight (plus a closing snapshot at day rollover). Pure functions in `src/shared/metrics.ts` turn snapshots into Meta updates (batches) and per-minute rows with a `split` source. The API passes rows and updates through; a shared web helper turns a row into tooltip text used by both the ECharts post chart and the SVG Home chart.

**Tech Stack:** TypeScript, Cloudflare Workers + D1 (vitest-pool-workers), Hono, React 19, ECharts 6, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-06-follower-split-measured-projected-design.md` (read it fully; section numbers below refer to it). Mockup: `.playwright-mcp/split/mockup.html` (gitignored, local only).

## Global Constraints

- Pacific time = IANA zone `America/Los_Angeles`, computed with `Intl.DateTimeFormat` (no date library added).
- Breakdown order: `VIEWS_BREAKDOWNS = ['follow_type', 'follower_type']`.
- Thresholds: unavailable after **30 min** without an update; baseline window **120 min** before the post; API reads account snapshots **±120 min** around the post; demo batches every **12 min**, landing **3 min** late.
- "Exact" appears only next to the post's views. Split numbers are never called exact. Projected numbers are prefixed `~`.
- Tooltip and footnote copy is fixed by spec 6.1, 6.3, 6.4 — copy it verbatim.
- Colours, radii, type: DESIGN.md tokens only (`--signal`, `--signal-soft`, `--signal-text`, `--series-follower`, `--ink`, `--ink-2`, `--ink-3`, `--line`, `--surface`, `--warn`). New visual items get documented in DESIGN.md (Task 10).
- Every commit: author and committer `Isaac Wang <personalisaacw@gmail.com>`; run `git config --show-origin --get-all user.email` before the first commit and stop if anything else is in effect. No Claude attribution, no `Co-Authored-By`, no "Generated with" lines.
- Run the full suite with `npm test` and `npm run typecheck` at the end of every task; both must pass (UI-touching tasks also run the relevant Playwright spec).
- Do not touch `remote_claude_code_setup_launch_guide.md` (unrelated local change).

## Review Focus

1. **Day rollover mid-post** (post at 23:40 Pacific): minutes either side of midnight must still be measured, not dropped as unavailable → test in Task 6 (`metaUpdates` merges closing + new-day snapshot) and Task 4 (collector stores both).
2. **Two posts within an hour** (overlap): the second post's views land in the first post's batches → existing `overlap` flag must still win over `measured` for those minutes → test in Task 6.
3. **Meta returns NULL between non-null snapshots** (one empty answer mid-batch): NULL snapshots must not create a fake update or reset `from` → test in Task 6.
4. **Clock skew between collector polls and Meta's update** (values change, then a later poll in the same minute): two snapshots in one capture minute of the same window can't happen (PK), but an update landing exactly on a minute boundary must belong to the update whose `[from, t)` contains the minute start, not both → boundary test in Task 6.
5. **Phone with no hover** on the Home chart: tap must show the box and tapping elsewhere hides it; keyboard Left/Right/Escape works → Playwright test in Task 9.

---

### Task 1: `pacificMidnight`

**Files:**
- Modify: `src/shared/schedule.ts` (add function; keep `accountAnchor` for now, Task 4 removes it)
- Test: `tests/shared/schedule.test.ts`

**Interfaces:**
- Produces: `pacificMidnight(t: number): number` — epoch ms of 00:00 `America/Los_Angeles` on the Pacific calendar day containing `t`. `previousPacificMidnight(m: number): number` — the Pacific midnight before midnight `m` (handles 23/25-hour days).

- [ ] **Step 1: Write failing tests** `describe('pacificMidnight')`:
  - `pacificMidnight(Date.UTC(2026,11,6,7,38)) === Date.UTC(2026,11,5,8,0)` (1796457600000)
  - `pacificMidnight(Date.UTC(2026,11,6,8,0)) === Date.UTC(2026,11,6,8,0)`
  - `pacificMidnight(Date.UTC(2026,6,15,12,0)) === Date.UTC(2026,6,15,7,0)` (PDT)
  - DST start 2026-03-08: `pacificMidnight(Date.UTC(2026,2,8,9,30)) === Date.UTC(2026,2,8,8,0)` (01:30 PST) and `pacificMidnight(Date.UTC(2026,2,8,12,0)) === Date.UTC(2026,2,8,8,0)` (05:00 PDT)
  - DST end 2026-11-01: `pacificMidnight(Date.UTC(2026,10,1,8,30)) === Date.UTC(2026,10,1,7,0)` and `pacificMidnight(Date.UTC(2026,10,1,15,0)) === Date.UTC(2026,10,1,7,0)`
  - `previousPacificMidnight(Date.UTC(2026,2,9,7,0)) === Date.UTC(2026,2,8,8,0)` (23-hour day) and `previousPacificMidnight(Date.UTC(2026,10,2,8,0)) === Date.UTC(2026,10,1,7,0)` (25-hour day)
- [ ] **Step 2:** `npx vitest run tests/shared/schedule.test.ts` → FAIL (not exported).
- [ ] **Step 3: Implement** with `Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', year, month, day, hour, minute, second, hourCycle: 'h23' })`: read the Pacific wall-clock parts of `t`, subtract the wall-clock time since midnight, then correct for an offset change by re-reading the offset at the candidate (iterate at most twice). `previousPacificMidnight(m) = pacificMidnight(m - 1)`.
- [ ] **Step 4:** run the file → PASS; `npm test`, `npm run typecheck` → PASS.
- [ ] **Step 5: Commit** `feat: pacificMidnight helper for Meta's day window`

---

### Task 2: Migration 0006 and account-snapshot queries

**Files:**
- Create: `migrations/0006_account_snapshot_window_pk.sql`
- Modify: `src/worker/db.ts` (`POST_ACCOUNT_SQL`, `OVERVIEW_RECENT_VIEWS_SQL`, `HOT_QUERIES`, new `lastAccountWindow`)
- Test: `tests/worker/schema.test.ts`, `tests/worker/db-raw.test.ts` (or a new `tests/worker/account-snapshot.test.ts`), `tests/worker/query-plans.test.ts` (binds only)

**Interfaces:**
- Produces:
  - PK `(account_id, capture_minute, window_since, metric, breakdown_value)`.
  - `POST_ACCOUNT_SQL` binds `(account_id, fromMinute, toMinute)`, returns rows `{ captured_at, window_since, follower, non_follower }` grouped by `capture_minute, window_since`, ordered by `capture_minute, window_since`.
  - `OVERVIEW_RECENT_VIEWS_SQL` binds `(account_id, windowSince)`, returns the newest row of that window whose values are non-null: `{ window_since, follower, non_follower, as_of }` where `as_of` = MIN(captured_at) among that window's snapshots with the same follower and non_follower values.
  - `lastAccountWindow(db, accountId): Promise<number | null>` — `window_since` of the newest snapshot.

- [ ] **Step 1: Failing tests:**
  - schema: `PRAGMA table_info(account_snapshot)` has `pk` positions 1..5 for `account_id, capture_minute, window_since, metric, breakdown_value`.
  - Two `insertAccountSnapshots` calls with the same `capturedAt` and different `windowSince` both persist (4 rows), and `POST_ACCOUNT_SQL` returns two points for that minute with their own `window_since` and values.
  - Row survival: the test pool always applies 0001–0006 to an empty DB, so this can't be an automated test. Instead, before committing, run the migration on a local copy that has rows: `npx wrangler d1 migrations apply ig-dashboard --local` after inserting two rows with `npx wrangler d1 execute ig-dashboard --local --command "INSERT ..."` at 0005, then confirm `SELECT COUNT(*)` is unchanged. Paste the output in the task report. Never run against `--remote`.
  - `OVERVIEW_RECENT_VIEWS_SQL` for window W with snapshots (t1: 10/20), (t2: 10/20), (t3: null/null) returns `{follower:10, non_follower:20, as_of:t1}`; for a window with only null rows returns no row.
  - `lastAccountWindow` returns the newest row's `window_since`.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3: Implement.** Migration: `CREATE TABLE account_snapshot_new (...same columns..., PRIMARY KEY (account_id, capture_minute, window_since, metric, breakdown_value)); INSERT INTO account_snapshot_new SELECT * FROM account_snapshot; DROP TABLE account_snapshot; ALTER TABLE account_snapshot_new RENAME TO account_snapshot;` (no secondary indexes exist on this table; `0003_indexes.sql` only indexes `capture_gap` and `media`). Update queries per Interfaces. Update `HOT_QUERIES` binds; every hot query must still pass `tests/worker/query-plans.test.ts` (no snapshot table SCAN).
- [ ] **Step 4:** `npm test`, `npm run typecheck` → PASS.
- [ ] **Step 5: Commit** `feat: account snapshots keyed by window so day rollover keeps two points`

---

### Task 3: Client breakdown order and real Meta fixtures

**Files:**
- Create: `tests/fixtures/account-follow-type-real.json`, `tests/fixtures/account-empty.json`, `tests/fixtures/error-100-follower-type.json`
- Modify: `src/worker/ig/client.ts:92` (`VIEWS_BREAKDOWNS`)
- Test: `tests/worker/ig-client.test.ts` (update order-dependent tests at ~121–150, 368–374, 432–450)

**Interfaces:**
- Produces: `VIEWS_BREAKDOWNS = ['follow_type', 'follower_type'] as const`. `accountViewsByFollowType` contract unchanged.

Fixture contents (real responses of 2026-12-06; account id replaced):
- `account-follow-type-real.json`:
  `{"data":[{"id":"17840000000000000/insights/views/day","name":"views","period":"day","title":"Views","description":"The number of times your content was played or displayed. Content includes reels, posts, stories.","total_value":{"value":1441,"breakdowns":[{"dimension_keys":["follow_type"],"results":[{"dimension_values":["UNKNOWN"],"value":1},{"dimension_values":["FOLLOWER"],"value":23},{"dimension_values":["NON_FOLLOWER"],"value":1417}]}]}}]}`
- `account-empty.json`: `{"data":[]}`
- `error-100-follower-type.json`: `{"error":{"message":"(#100) breakdown[0] must be one of the following values: country, city, age, gender, follow_type, media_product_type, contact_button_type","type":"OAuthException","code":100}}` (message is verbatim; `type` reconstructed)

- [ ] **Step 1: Failing tests:**
  - `detects follow_type first on real data`: fresh client, mock `[real]` → one request, `breakdown=follow_type` in `urls[0]`, `data` equals `{ follower: 23, nonFollower: 1417, breakdown: 'follow_type' }`.
  - `falls back past a follow_type empty answer to follower_type's real error 100 and remembers nothing`: mock `[empty, {error-100, status 400}]` → `data` = `{follower:null, nonFollower:null, breakdown:'follow_type'}` (the empty-but-valid name is remembered per existing rule), 2 requests.
  - `remembered follow_type + empty answer returns nulls without throwing`: `viewsBreakdown:'follow_type'`, mock `[empty]` → nulls, 1 request, no throw.
  - Update the existing order tests so `follow_type` is `urls[0]`.
- [ ] **Step 2:** run file → new tests FAIL.
- [ ] **Step 3:** swap the array order.
- [ ] **Step 4:** `npm test`, `npm run typecheck` → PASS.
- [ ] **Step 5: Commit** `fix: ask Meta for follow_type first; fixtures from real responses`

---

### Task 4: Collector asks for the Pacific day, closes the day at rollover, logs empty answers

**Depends on:** Tasks 1, 2, 3.

**Files:**
- Modify: `src/worker/collector.ts:1-8, 46-55, 234-261`; `src/shared/schedule.ts` (remove `accountAnchor`); `tests/shared/schedule.test.ts` (remove its tests)
- Test: `tests/worker/collector-real.test.ts` (real client + mocked fetch) and `tests/worker/collector.test.ts`

**Interfaces:**
- Consumes: `pacificMidnight`, `previousPacificMidnight` (Task 1); `lastAccountWindow`, new PK (Task 2).
- Produces: `TickReport.accountSplitEmpty: boolean` (false by default).

Behaviour (spec 5.1–5.3): `since = pacificMidnight(now)`. Before the normal call, if `lastAccountWindow` equals `previousPacificMidnight(since)`, call `accountViewsByFollowType(prev, now)` once and store it via `insertAccountSnapshots(db, accountId, now, prev, now, ...)`; on throw or nulls skip silently (no `note`). Then the normal call, stored with `windowSince = since`. When the normal result has both values null: `console.warn('account split: Meta returned no data for window since ' + new Date(since).toISOString())` and `report.accountSplitEmpty = true`; do **not** call `note()` and do **not** touch `last_error`.

- [ ] **Step 1: Failing tests** (`collector-real.test.ts`, real client, mock fetch routing by URL):
  - `asks Meta for the Pacific day, not the post time`: post at `Date.UTC(2026,11,6,5,28,25)`, tick at `Date.UTC(2026,11,6,7,43)` → the insights request URL has `since=1796457600` and `breakdown=follow_type`; stored `window_since = 1796457600000`; values 23/1417 from the real fixture.
  - `empty answer is stored as nulls, flagged, and does not mark health as failing`: account mock returns `account-empty.json` → snapshot rows with NULL values exist, `report.accountSplitEmpty === true`, `account.last_error` is NULL, `report.error` is null.
  - `closes the previous day at Pacific midnight`: ticks at `Date.UTC(2026,11,6,7,59)` and `Date.UTC(2026,11,6,8,0)` → second tick makes two insights requests, `since=1796457600` then `since=1796544000`; `account_snapshot` has rows at the 08:00 capture minute for both windows.
  - `no closing call when the stored window is older than yesterday`: stored window two days back → only one request.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implement; delete `accountAnchor` and its tests.
- [ ] **Step 4:** update the existing collector assertions that expected the old window (e.g. `collector-real.test.ts:170` uses `no_account_data`; leave that for Task 7 if it is an API assertion, but make this task's suite pass). `npm test`, `npm run typecheck` → PASS.
- [ ] **Step 5: Commit** `fix: collector asks Meta for the Pacific day and closes it at rollover`

---

### Task 5: Demo mode behaves like Meta

**Depends on:** Task 1. Independent of Tasks 2–4 and 6.

**Files:**
- Modify: `src/shared/demoCurves.ts` (add batching helper), `src/worker/ig/fake.ts:85-93`, `scripts/seed-demo.ts:87-105`
- Test: `tests/worker/ig-fake.test.ts`, `tests/shared/demoCurves.test.ts`

**Interfaces:**
- Produces: `demoBatchCutoff(since: number, until: number): number` in `demoCurves.ts` — the end of the newest landed batch: `since + 12·k min` for the largest `k ≥ 0` with `since + 12·k min + 3 min ≤ until`; returns `since` when none landed.

- [ ] **Step 1: Failing tests:**
  - `demoBatchCutoff(M, M + 2 min) === M`; `(M, M + 15 min) === M + 12 min`; `(M, M + 14 min) === M`.
  - fake: `accountViewsByFollowType(NOW - 30 min, NOW)` where `NOW - 30 min` is not a Pacific midnight → `{follower:null, nonFollower:null, breakdown:null}`.
  - fake: with `since = pacificMidnight(NOW)`, two calls with different `until` inside the same batch return identical values; across a batch boundary they differ; `breakdown === 'follow_type'`.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implement: fake returns `demoAccountViews(posts, since, demoBatchCutoff(since, until))` only when `since === pacificMidnight(since)`. `seed-demo.ts` writes account snapshots every minute around each seeded post with `window_since = pacificMidnight(t)`, values `demoAccountViews(posts, window, demoBatchCutoff(window, t))`, a closing snapshot at any Pacific midnight crossed, and NULL values for the **second-newest** seeded post's first 60 minutes (so the demo shows "Split unavailable").
- [ ] **Step 4:** `npm test`, `npm run typecheck` → PASS; `npm run demo:reset` succeeds.
- [ ] **Step 5: Commit** `feat: demo account split batches like Meta and needs the Pacific window`

---

### Task 6: Attribution — Meta updates and per-minute split source

**Independent** (pure functions); can run in parallel with Tasks 2–5.

**Files:**
- Modify: `src/shared/types.ts`, `src/shared/metrics.ts:87-196` (replace `computeBaseline`, `accountDelta`, `minuteSeries`)
- Create: `tests/fixtures/poll-2026-12-06.json`
- Test: `tests/shared/metrics.test.ts` (rewrite the account-related cases), `tests/web/chartStages.test.ts:137` (call-site update only)

**Interfaces:**
- Produces (in `src/shared/types.ts`):
  - `type Quality = 'ok' | 'baseline_missing' | 'gap' | 'overlap'` (`no_account_data` removed).
  - `type SplitSource = 'measured' | 'projected' | 'none' | 'unavailable'`.
  - `MinuteRow` gains `split: SplitSource; splitUpdateAt: number | null`.
  - `interface MetaUpdate { t: number; from: number; follower: number; nonFollower: number; share: number | null }` — raw deltas; `share` is the non-follower share actually applied (after baseline, with the raw fallback), `null` when `follower + nonFollower === 0`.
- Produces (in `src/shared/metrics.ts`):
  - `metaUpdates(points: AccountPoint[]): Omit<MetaUpdate, 'share'>[]`
  - `computeBaseline(updates: Omit<MetaUpdate,'share'>[], postedAt: number): Baseline | null` (120-min window)
  - `withShares(updates, baseline: Baseline | null, postedAt: number): MetaUpdate[]` (only updates with `t > postedAt`)
  - `minuteSeries(postedAt: number, media: MediaPoint[], updates: MetaUpdate[], baseline: Baseline | null, nextPostAt: number | null, now: number): MinuteRow[]`
- Rules: spec 5.4 exactly. Sort points by `t`, then `windowSince`. A closing snapshot (older window, same `t` as a newer-window snapshot) and the new-window snapshot merge into one update. `quality` precedence unchanged: `gap` > `overlap` > `baseline_missing` > `ok`; `split` is independent of `quality` except that `gap` minutes get `split = 'none'` only when no estimate exists.

Fixture `poll-2026-12-06.json`: `{ "windowSince": 1796457600000, "polls": [ { "t": <ms of 2026-12-06T07:43:46Z + i·60000>, "follower": 23|27, "nonFollower": 1418|1495, "unknown": 1, "postViews": … } × 16 ] }` with the first 8 polls (07:43:46–07:50:46) 23/1418 and the last 8 (07:51:46–07:58:46) 27/1495; post views in order `1554,1554,1565,1565,1575,1575,1579,1579,1584,1584,1591,1591,1598,1598,1607,1607`.

- [ ] **Step 1: Failing tests** (`describe('metaUpdates')`, `describe('minuteSeries split source')`):
  - real poll fixture → exactly one update `{ t: 07:51:46, from: 07:43:46, follower: 4, nonFollower: 77 }`.
  - NULL snapshot between two equal non-null snapshots → no update; between two different ones → one update whose `from` is the first non-null observation (Review Focus 3).
  - closing (window D−1, 100/200) and new-day (window D, 5/10) snapshots at the same `t`, after a D−1 snapshot of 90/150 → one update `{follower: 15, nonFollower: 60}` (Review Focus 1); without a closing snapshot → `{follower: 5, nonFollower: 10, from: D}`.
  - baseline: updates in `[P−120, P)` covering 40 min with +40/+80 → `{followerPerMin: 1, nonFollowerPerMin: 2}`; an update 121 min before is ignored.
  - shares: baseline 1/2 per min, update over 10 min with +14/+96 → share `76/80 = 0.95`; update +5/+10 over 10 min (over-subtracted) → raw share `10/15`; update 0/0 → `share: null`.
  - minutes: post P; updates `u1 = [P−4, P+9)` share .7, `u2 = [P+9, P+21)` share .88, now P+30 min, media 10 views/min → minutes 0–8 measured @ .7 (`estNonFollower 7`, `splitUpdateAt u1.t`), 9–20 measured @ .88, 21–29 projected @ .88 with `splitUpdateAt u2.t`.
  - revision: append `u3 = [P+21, P+33)` share .96 → minutes 21–29 become measured @ .96.
  - boundary: a minute starting exactly at `u1.t` belongs to `u2` only (Review Focus 4).
  - none vs unavailable: no post updates, now = P+10 → minutes 0–9 `none`; now = P+90 → all 60 `unavailable`; last update at P+5, now = P+60 → minutes ≥ 35 `unavailable`.
  - zero-delta update `[P+21, P+33)` with share null after `u2` → minutes 21–32 projected @ .88 and minute 50 (P+50 < P+33+30) still projected.
  - overlap: `nextPostAt = P+20` → minutes ≥ 20 keep `quality: 'overlap'` and still carry `split` (Review Focus 2).
- [ ] **Step 2:** `npx vitest run tests/shared/metrics.test.ts` → FAIL.
- [ ] **Step 3:** implement; update every compile error from the removed `no_account_data` **only inside `src/shared` and these tests** (UI callers are Task 8; leave `StatusBadge`'s entry until then by keeping the file compiling — remove the key in Task 8). If removing the union member breaks `StatusBadge.tsx` typing now, remove that one map entry here.
- [ ] **Step 4:** `npm test`, `npm run typecheck` → PASS (API call site may need the Task 7 change; if `api.ts` no longer compiles, make the minimal call-site change here: `metaUpdates` → `computeBaseline` → `withShares` → `minuteSeries(..., Date.now())`).
- [ ] **Step 5: Commit** `feat: attribute Meta batches to minutes with measured/projected source`

---

### Task 7: API — wider account window, updates in the post detail, overview `asOf`

**Depends on:** Tasks 2, 6.

**Files:**
- Modify: `src/worker/api.ts:161-200, 290-325`, `src/shared/api-types.ts:40-66`
- Test: `tests/worker/api.test.ts`, `tests/worker/collector-real.test.ts:~170`

**Interfaces:**
- Consumes: `POST_ACCOUNT_SQL`, `OVERVIEW_RECENT_VIEWS_SQL` (Task 2); `metaUpdates`, `computeBaseline`, `withShares`, `minuteSeries` (Task 6); `pacificMidnight` (Task 1).
- Produces: `PostDetail.metaUpdates: MetaUpdate[]` (those with `t > postedAt` whose `[from, t)` overlaps minutes 0–59, oldest first); `AccountOverview.recentViews: { follower: number | null; nonFollower: number | null; windowSince: number; asOf: number } | null` (current window = `pacificMidnight(Date.now())`).

- [ ] **Step 1: Failing tests:**
  - post detail reads snapshots up to `postedAt + 120 min`: an update landing at P+70 that covers minute 55 makes minute 55 `measured`.
  - `metaUpdates` in the response match the inserted batches (raw deltas, shares).
  - overview: current window with non-null rows → `asOf` = first observation of the newest values; current window only NULL → `recentViews: null`; previous window's values are not returned.
  - `collector-real.test.ts:170`: replace the `no_account_data` expectation with the new `split` value for that scenario.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implement.
- [ ] **Step 4:** `npm test`, `npm run typecheck` → PASS.
- [ ] **Step 5: Commit** `feat: post detail carries Meta updates; overview reads today's Pacific window`

---

### Task 8: Post chart — split source in tooltip, band, hollow dots, ticks, table column

**Depends on:** Task 7 (types). UI task: give the implementer `~/.claude/UI-WORKFLOW.md` and tell it to follow Scenario 2 steps 3–6 and the verify loop (expectation first; screenshots at 1440×900 and 390×844; light and dark; hover; console clean) on the demo (`E2E_PORT=8799 npm run demo:ci`, never the deployed site).

**Files:**
- Create: `src/web/charts/splitSource.ts`
- Modify: `src/web/chartStages.ts` (`StagePoint`), `src/web/components/charts/StagedChart.tsx`, `src/web/components/StatusBadge.tsx` (drop `no_account_data`), `src/web/routes/PostPage.tsx` (pass `metaUpdates`, `now`)
- Test: `tests/web/splitSource.test.ts`, `tests/web/chartStages.test.ts`, `tests/e2e/split-post.spec.ts`

**Interfaces:**
- Produces:
  - `StagePoint` gains `split: SplitSource | 'mixed'`, `mix: { measured: number; projected: number; none: number; unavailable: number }`, `splitUpdateAt: number | null` (of the first minute in the step).
  - `splitSourceText(input: { split: SplitSource | 'mixed'; mix?: StagePoint['mix']; splitUpdateAt: number | null; updates: MetaUpdate[]; now: number }): { badge: 'Measured' | 'Projected' | 'No split yet' | 'Split unavailable' | null; badgeTone: 'signal' | 'neutral' | 'warn' | null; headline: string; note: string }` — the spec 6.1 copy, times via `clockTime(t: number): string` (`toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })`, viewer's zone), percentages rounded to whole numbers. Also export `clockTime`.
- [ ] **Step 1: Failing tests:**
  - `splitSourceText` returns the exact spec 6.1 strings for measured (`Meta update at 9:49 PM` / `Meta counted 468 account views from 9:37 PM to 9:49 PM, 88% non-follower. Shared across those minutes by each minute's views.`), projected, none, unavailable (both variants), and mixed (`headline: 'Measured 3 min · Projected 2 min'`, note `Hover the 15m view for each minute's source.`). Pin the zone in the test with `process.env.TZ` or by computing expected strings with `clockTime`.
  - `stagePoints` on the 1h stage marks a 5-minute step with 3 measured + 2 projected minutes as `split: 'mixed'` and the counts; all-measured → `'measured'`.
  - e2e `split-post.spec.ts` on demo data: open the newest post, choose 15m, hover a measured minute → tooltip contains `Measured` and `Meta update at`; hover a projected minute → `Projected` and `~`; "Show as table" has a `Split` column; the `Projected` legend item exists; the second-newest post shows `Split unavailable`. Run at 1440×900 and 390×844 (tap instead of hover on mobile).
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implement spec 6.2: ECharts `markArea` band (ink 6%, label "Projected" 11px ink-3), hollow symbol per point for `projected`/`mixed` (data item `itemStyle: { color: t.surface, borderColor: seriesColor, borderWidth: 1.8 }`), update ticks (implementer's choice; e.g. a `scatter` series with `symbol: 'rect'`, `symbolSize: [2, 7]` at y = 0 offset below the axis, `silent: true`), tooltip built from `splitSourceText` with views row `Views · exact`, `~` prefix and dashed key when projected, none/unavailable rows omit the split lines; split series values `null` for none/unavailable minutes. Table gains a `Split` column with the badge text.
- [ ] **Step 4:** `npm test`, `npm run typecheck`, `npx playwright test tests/e2e/split-post.spec.ts` → PASS; verify loop screenshots saved under `.playwright-mcp/split/after-post-*.png`; existing e2e specs still pass (`npm run test:e2e`).
- [ ] **Step 5: Commit** `feat: post chart shows measured vs projected split per minute`

---

### Task 9: Home hero chart hover/tap/keyboard and audience tile footnote

**Depends on:** Tasks 7, 8 (`splitSourceText`, `clockTime`). UI task: same UI-WORKFLOW instructions as Task 8.

**Files:**
- Modify: `src/web/home/heroModel.ts`, `src/web/home/FirstHourChart.tsx`, `src/web/home/HeroTile.tsx` (pass `now`/updates if needed), `src/web/home/SupportTiles.tsx` (AudienceTile footnote)
- Test: `tests/web/heroModel.test.ts`, `tests/e2e/split-home.spec.ts`

**Interfaces:**
- Consumes: `MinuteRow.split`, `PostDetail.metaUpdates`, `splitSourceText`, `clockTime`.
- Produces: `FirstHourSeries` gains `rows: MinuteRow[]` (minutes 0..upto−1), `updates: MetaUpdate[]`, `projectedFrom: number | null` (minute where the band starts = minute of the newest ratio update's `t`, if any projected minute exists), `splitState: 'split' | 'none' | 'unavailable'` (replaces the meaning of `split: false` for the footnote; keep `split` boolean for drawing).

- [ ] **Step 1: Failing tests:**
  - `heroModel`: rows with measured then projected minutes → `projectedFrom` = minute of the last update; all `none` → `split: false, splitState: 'none'`; all `unavailable` → `splitState: 'unavailable'`; follower boundary carries the cumulative share across a `none` minute (no drop to 0).
  - e2e `split-home.spec.ts` (demo): hover the plot at a measured minute → box shows `Minute N ·`, `Views · exact`, `Total so far`, `Measured`; at a projected minute → `Projected`; `pointerleave` hides it; at 390×844 tap shows it and tapping outside hides it; focus the plot, press ArrowRight → box shows the next minute, Escape hides it (Review Focus 5); legend shows `Projected` and `Meta update` when present; footnote copy per spec 6.3; audience tile footnote matches `Today (Pacific day) · as of <time>`.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implement spec 6.3 and 6.4: React state for the selected minute; `pointermove`/`pointerdown` on the SVG map x → minute; the box is a positioned `div` (`role="tooltip"`, `aria-live="polite"`) reusing the same visual style as the post chart tooltip, clamped inside the tile; band `rect` + dashed left edge + "Projected" label; ticks under the axis; follower line split into solid and dashed paths at `projectedFrom`; plot `tabIndex={0}` with Left/Right/Escape; `aria-label` adds `N minutes measured, M projected`.
- [ ] **Step 4:** `npm test`, `npm run typecheck`, `npx playwright test tests/e2e/split-home.spec.ts`, `npm run test:e2e` → PASS; verify loop screenshots `.playwright-mcp/split/after-home-*.png` (desktop, mobile, light, dark, hover).
- [ ] **Step 5: Commit** `feat: Home chart hover shows each minute's split source`

---

### Task 10: DESIGN.md and final verification

**Depends on:** all.

**Files:**
- Modify: `DESIGN.md` (Charts section: the Projected band, hollow projected dots, Meta update ticks, split-source badges and their tokens; Components: the Home chart tooltip; Motion table: the box uses the existing 200ms tooltip fade only)
- Create: `docs/redesign/after/` screenshots are **not** needed; keep screenshots in `.playwright-mcp/split/`.

- [ ] **Step 1:** update DESIGN.md with the items marked **new** in spec 6 (one line each, tokens named).
- [ ] **Step 2:** `npm test`, `npm run typecheck`, `npm run test:e2e` → all PASS; paste the summary lines.
- [ ] **Step 3: Commit** `docs: DESIGN.md covers measured vs projected split marks`

## Later (not in this branch)
- Backfill for older posts (out of scope by decision).
- Re-check the Pacific-midnight assumption in PDT (first summer post).
