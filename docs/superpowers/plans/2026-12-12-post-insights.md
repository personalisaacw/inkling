# Post insights Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Real Watch time, Interactions and Profile activity tiles on each post page, with Instagram data, estimated profile visits / new followers, and a hidden explainer per number.

**Architecture:** The Worker asks Instagram for four more metrics in the insights call it already makes, reads each Reel's length once from its video file header, and records account profile visits hourly. The API computes the two estimates at read time from data already stored (account views split by follower type, `follower_hour`, post snapshots) and returns a `PostInsight` on `PostDetail`. The web renders the approved demo's tiles from that object.

**Tech Stack:** TypeScript, Cloudflare Worker + D1, React 19, TanStack Query, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-12-post-insights-design.md` (approved 2026-12-12). Visual source of truth: `src/web/components/post/InsightTiles.tsx` and screenshots on branch `spike/post-metrics-demo` at `361f964` (read with `git show spike/post-metrics-demo:<path>`).

## Global Constraints

- Branch base: before Task 1, `feature/post-insights` is rebased onto the finished `feature/capture-96h` (the controller does this; `CAPTURE_END_MIN = 5760` is then in place).
- Instagram call budget: no extra per-capture calls; one `GET /{media-id}?fields=media_url` per Reel ever (≤ 3 attempts); one `profile_views` account call per hour while any post is under 2 days old (2880 min).
- Estimates cover each post's first 2 days: `ESTIMATE_WINDOW_MIN = 2880`.
- Profile visits split by views; new followers split by non-follower views.
- Source labels, exactly: `From Instagram`, `Worked out`, `Estimated`.
- Tile titles, exactly: `Watch time`, `Interactions`, `Profile activity`. Row names, exactly: `Watched past 3 seconds`, `Average watch time`, `Views per account`, `Shares`, `Reposts`, `Total interactions`, `Profile visits`, `New followers`. Footnote, exactly: `~ Estimated. Tap for how.` (only under Profile activity).
- Partial note, exactly: `Some hours are missing, so this is a low guess.`
- Verdicts: usual = median of the last 10 earlier posts with the value, ≥ 3 required (Reels only for Watch time rows); Higher / Lower as Drivers. Shares verdict only when reach ≥ 1000; Total interactions only when reach ≥ 100; Reposts and estimates never.
- Plain-words copy (no "attribution", "delta", "median", "48h", "net"); DESIGN.md tokens only.
- `MAX_METRIC_REMOVALS = 6`. A rejected or empty `reels_skip_rate` is `null`, never a capture error.
- Git: `Isaac Wang <personalisaacw@gmail.com>` (check `git config --show-origin --get-all user.email` before the first commit); no Claude attribution.
- After every task: `npm run typecheck` and `npm test` pass.

## Review Focus

1. A day boundary (Pacific midnight) inside a post's first 2 days → slices on both sides use the right running totals; no negative or doubled slice.
2. Two posts within the same hours → their profile-visit estimates together never exceed the account's profile visits for those hours.
3. A Reel whose CDN video has `moov` at the end, or a fetch that fails → length stays null after 3 attempts, no repeated calls, Average watch time shows seconds only.
4. Instagram rejects `reels_skip_rate` or `reposts` on a post type → the rest of the snapshot still stores; `–` in the UI.
5. A brand-new post (minutes old) → estimate rows show `~0` / `<1` or `–` with "so far" in the sheet, never an error.

---

### Task 1: Probe and MP4 length reader

**Files:**
- Create: `src/worker/ig/mp4Length.ts`, `tests/worker/mp4Length.test.ts`
- Modify: `scripts/probe.ts`, `scripts/probe-lib.ts` (only if a formatter is needed)

**Interfaces:**
- Produces: `mp4DurationMs(bytes: Uint8Array): number | null` — finds `moov` → `mvhd`, supports version 0 and 1, returns `round(duration / timescale * 1000)`, null when absent or malformed. `fetchReelLengthMs(mediaUrl: string, fetcher?: typeof fetch): Promise<number | null>` — Range `bytes=0-65535`; if null, suffix Range `bytes=-524288`; never fetches without a Range header.

- [ ] **Step 1: Failing tests** in `tests/worker/mp4Length.test.ts`: build minimal MP4 byte arrays in the test (`ftyp` + `moov{mvhd}`): v0 timescale 1000 duration 14200 → 14200; v1 (64-bit) timescale 600 duration 15600 → 26000; `moov` absent → null; truncated `mvhd` → null. `fetchReelLengthMs` with a fake fetcher: header in first range → value, one call; header only in the tail → value, two calls, second has `Range: bytes=-524288`; both fail (non-206/200 or throw) → null; every call carries a Range header.
- [ ] **Step 2: Run** `npx vitest run tests/worker/mp4Length.test.ts` — FAIL.
- [ ] **Step 3: Implement** both functions (box walk: 32-bit size + type, size 1 → 64-bit size; descend only into `moov`).
- [ ] **Step 4: Probe additions** in `scripts/probe.ts`: (a) account `profile_views` with `metric_type=total_value`, `since=pacificMidnight(now)/1000`, `until=now/1000`; report ok/fail and the value. (b) newest Reel from the recent-media call: `GET /{id}?fields=media_url`, then `fetchReelLengthMs` — report "length read: N s" or the failure stage. Never print URLs or the token (use existing `scrubSecrets`).
- [ ] **Step 5: Run** the test file and `npm test`, `npm run typecheck` — PASS. Do NOT run `npm run probe` (it calls the live account; the controller asks the owner).
- [ ] **Step 6: Commit** `feat(insights): mp4 length reader and probe checks`.

**Gate (controller):** after this task the controller asks the owner to run `npm run probe` and records the result. If `profile_views` fails → Task 2 skips the profile-visits capture and Task 3 returns `profileVisits: null`. If the length read fails → Task 2 skips the length fetch and `lengthMs` stays null.

### Task 2: Capture the new data

**Files:**
- Create: `migrations/0010_post_insights.sql`
- Modify: `src/worker/ig/client.ts` (`REEL_METRICS`, `MEDIA_METRICS`, `STORY_METRICS`, `METRIC_KEY`, `IgMediaInsights`, `MAX_METRIC_REMOVALS`, new `mediaUrl(id)` and `accountProfileViews(since, until)`), `src/worker/db.ts` (`insertMediaSnapshot`, new `setReelLength`, `insertAccountMetric` reuse), `src/worker/collector.ts`, `src/worker/ig/fake.ts` (demo client parity)
- Test: `tests/worker/client.test.ts` (or the existing client test file), `tests/worker/collector.test.ts`, `tests/worker/db.test.ts` if present

**Interfaces:**
- Consumes: Task 1 `fetchReelLengthMs`.
- Produces: `media_snapshot.skip_rate REAL, avg_watch_ms INTEGER, total_watch_ms INTEGER, reposts INTEGER`; `media.length_ms INTEGER, length_attempts INTEGER NOT NULL DEFAULT 0`; `account_snapshot` rows `metric='profile_views', breakdown_value=''` with since-midnight windows. `IgMediaInsights` gains `skipRate`, `avgWatchMs`, `totalWatchMs`, `reposts` (all `number | null`; skip rate converted from Instagram's percent to 0–1).

- [ ] **Step 1: Failing tests.** Client: Reel request asks for `reels_skip_rate, ig_reels_avg_watch_time, ig_reels_video_view_total_time, reposts` plus the existing list; feed and story add `reposts`; a response with skip rate `28` (percent) parses to `0.28`; a rejected `reels_skip_rate` is removed and the call retried, other values still parse; `MAX_METRIC_REMOVALS` is 6. Collector: a new Reel gets one `media_url` call and `length_ms` stored; on failure `length_attempts` increments and stops after 3 (no 4th call); non-Reels never fetch; `profile_views` is captured hourly (not more often) while a post is under 2880 min and not at all otherwise; snapshot columns are written.
- [ ] **Step 2: Run** the touched test files — FAIL.
- [ ] **Step 3: Implement**, migration included (`ALTER TABLE` adds only). Length fetch happens after a successful media capture, best effort, errors noted not thrown. Respect the gate result recorded by the controller (skip pieces that failed the probe).
- [ ] **Step 4: Run** touched tests, `npm test`, `npm run typecheck` — PASS.
- [ ] **Step 5: Commit** `feat(insights): capture watch time, skip rate, reposts, reel length and profile visits`.

### Task 3: Estimates, usual values and the API

**Files:**
- Create: `src/shared/insights.ts`, `tests/shared/insights.test.ts`
- Modify: `src/shared/api-types.ts` (`PostInsight`, `PostDetail.insight`), `src/worker/api.ts`, `src/worker/db.ts` (queries), `tests/worker/api.test.ts`

**Interfaces:**
- Consumes: Task 2 columns and rows; `traction.nonFollowerShare`; `viewsAtAge` from `src/shared/usual.ts`.
- Produces:
  ```ts
  export interface Estimate { value: number; partial: boolean; soFar: boolean }
  export interface PostInsight {
    isReel: boolean;
    skipRate: number | null; avgWatchMs: number | null; lengthMs: number | null;
    views: number | null; reach: number | null; shares: number | null; reposts: number | null; totalInteractions: number | null;
    profileVisits: Estimate | null;   // null when profile_views is unavailable
    newFollowers: Estimate | null;    // null without follower or account-view data
    usual: { hook: number | null; watch: number | null; viewsPerAccount: number | null; sharesPerReach: number | null; interactionsPerReach: number | null };
  }
  // src/shared/insights.ts
  export interface Slice { from: number; to: number; account: number | null }  // epoch ms; account = the account total's change in the slice
  export function slicesFromRunningTotals(rows: { capturedAt: number; windowSince: number; value: number | null }[], from: number, to: number): Slice[];
  export function splitByShare(slices: Slice[], postGainIn: (from: number, to: number) => number | null, accountGainIn: (from: number, to: number) => number | null): { value: number; partial: boolean };
  export const ESTIMATE_WINDOW_MIN = 2880;
  ```
- [ ] **Step 1: Failing tests** (`tests/shared/insights.test.ts`):
  - `slicesFromRunningTotals`: totals 0→10→25 within one Pacific day → slices 10 and 15; a new `windowSince` (midnight) restarts from 0, and the closing-day row of the previous window closes the last slice of that day; a null value makes that slice `account: null`.
  - `splitByShare`: account profile visits 100 in a slice where the post got 30 of 120 account views → 25; two posts sharing the slice sum to ≤ 100; a slice with account views 0 or null contributes 0 and sets `partial`; follower change −3 counts negative and the final value clamps at 0.
  - API (`tests/worker/api.test.ts`): `insight` is present with real columns; `profileVisits` null when no `profile_views` rows exist; `newFollowers.soFar` true under 2880 min; usual medians need ≥ 3 earlier posts (Reels only for `hook` and `watch`) and are null otherwise; `hook` = median of `1 − skip_rate`.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement.** Profile visits: slices from `profile_views` rows; post gain = interpolated views change; account gain = FOLLOWER + NON_FOLLOWER `views` change over the same slice. New followers: slices from `follower_hour` (recorded) changes; post gain = views change × post non-follower share (`traction.nonFollowerShare`, else the account's non-follower share in the slice); account gain = NON_FOLLOWER `views` change. Window: post's first `ESTIMATE_WINDOW_MIN`. Usual values read earlier posts at their snapshot nearest this post's age.
- [ ] **Step 4: Run** tests, `npm test`, `npm run typecheck` — PASS.
- [ ] **Step 5: Commit** `feat(insights): estimates for profile visits and new followers, usual values, API field`.

### Task 4: The tiles, sheets and page changes [UI]

**Files:**
- Create: `src/web/components/post/InsightTiles.tsx` (port from `spike/post-metrics-demo`, fed by the real `PostInsight`), `src/web/post/insightRows.ts` (row models: value text, verdict, source, sheet text), `tests/web/insightRows.test.ts`
- Modify: `src/web/routes/PostPage.tsx`, `src/web/components/post/DrivingPanel.tsx` (remove "Reach / views" and "Follows per 1k non-follower views"), `src/web/components/post/StatsBand.tsx` and `MetricGrid.tsx` (hide Follows and Profile visits for Reels), `DESIGN.md`, e2e: `tests/e2e/views-over-time.spec.ts` (Drivers rows), new `tests/e2e/insights.spec.ts`

**Interfaces:**
- Consumes: Task 3 `PostInsight`; `verdictFor` semantics from `src/web/post/driving.ts`.
- Produces: `insightRows(insight: PostInsight, ageMin: number): { watch: Row[] | null; interactions: Row[]; profile: Row[] }` where `Row = { name: string; value: string; unit?: string; verdict: 'Higher' | 'Lower' | null; source: 'From Instagram' | 'Worked out' | 'Estimated'; sheet: { tells: string; how: string; know: string } }`.

- [ ] **Step 1: Failing tests** (`tests/web/insightRows.test.ts`): skip 0.39 → "61%" with source Worked out; avg 12600 ms, length 26000 → value "12.6 s", unit "of 26 s"; length null → value "12.6 s", no unit; skip null → "–" and the sheet says Instagram shares it once more people have watched; reach 900 → Shares has no verdict; reach 120 → Total interactions has a verdict; estimate 0.4 → "<1" prefixed "~"; partial → sheet "how" contains the exact partial note; `profileVisits: null` → "–" with the unavailable sentence; non-Reel → `watch` null; the "how" text contains this post's own numbers.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement** row models, then the component (layout, row pattern, (i) tile sheets, footnote, sheet layout exactly as the demo; demo synthesis code from the spike is NOT ported).
- [ ] **Step 4: e2e** `tests/e2e/insights.spec.ts`: Reel shows three tiles with the exact titles and row names; a row opens its sheet with the source chip; the footnote exists only under Profile activity; photo post shows no Watch time; stats strip on a Reel has no Follows / Profile visits. Update the Drivers row assertions.
- [ ] **Step 5: Verify loop (UI-WORKFLOW.md):** state the expectation; screenshot a Reel and a photo post at 1440×900 and 390×844, light and dark, one row sheet and one tile sheet open at 390; console clean; compare with the demo screenshots on `spike/post-metrics-demo`. Ports 8787/8796/8798 are often taken by other sessions: use a free 88xx `E2E_PORT` and a node Playwright script; save to `/private/tmp/claude-501/s/066155669116/scratchpad/insights-*.png`.
- [ ] **Step 6: DESIGN.md:** add the three tiles, row pattern, source chips, and the estimate method note under principle 7.
- [ ] **Step 7: Run** `npm test`, `npm run typecheck`, full e2e — PASS. **Commit** `feat(insights): watch time, interactions and profile activity tiles`.

### Task 5: Demo data on the real path

**Files:**
- Modify: `scripts/seed-demo.ts`, `src/worker/ig/fake.ts` (if the tick loop generates captures), `tests/e2e/demo.spec.ts`

- [ ] **Step 1:** Seed the new snapshot columns (skip rate, avg/total watch, reposts) for Reels, `length_ms` for Reels, `profile_views` account rows across the seeded posts' first 2 days, and enough earlier Reels (≥ 3) with values so verdicts show. The fake client returns the new metrics so newly simulated posts fill in too.
- [ ] **Step 2:** `npm run demo:reset`, then the full e2e on a free port — fix seed-dependent assertions keeping their intent.
- [ ] **Step 3:** Screenshot a seeded Reel at 390 light and confirm the tiles show values and verdicts.
- [ ] **Step 4:** `npm test`, `npm run typecheck`, full e2e — PASS; **commit** `chore(demo): seed post insights on the real code path`.

## Later (not in this branch)
- Retention-curve screenshot import (separate brainstorm).
- Account demographics / best time to post (needs 100 followers).
