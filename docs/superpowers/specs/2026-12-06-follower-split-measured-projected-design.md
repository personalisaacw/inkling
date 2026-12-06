# Follower split: Pacific-day window, measured vs projected minutes

Status: approved in chat 2026-12-06 (design, change list, and the three calls marked "our call").
Type: modify an existing feature, touches UI, architectural.

## 1. Why

On real data the dashboard never shows the follower vs non-follower split; it falls back to "All views". Investigation on 2026-12-06 (live Meta calls, production D1) found:

- 1,429 of 1,438 rows in `account_snapshot` are NULL. For every window the collector asks for (since = post time, or the top of the UTC hour), Meta answers `{"data":[]}`, not an error.
- `GET /{ig-id}/insights?metric=views&period=day&metric_type=total_value&breakdown=follow_type` only returns data when `since` is **exactly midnight America/Los_Angeles**. It then returns the whole Pacific day so far. `until` is ignored (a window ending before the post returned the same numbers as one ending now).
- `breakdown=follower_type` is rejected: error 100, `breakdown[0] must be one of the following values: country, city, age, gender, follow_type, media_product_type, contact_button_type`. `follow_type` works and returns `UNKNOWN`, `FOLLOWER`, `NON_FOLLOWER`.
- The day-so-far total updates in **batches**: polled every minute for 16 minutes, it changed once (+81 views: +4 follower, +77 non-follower), after at least 8 unchanged minutes. It also trails the post's own counters (day total 1,523 while the post alone had 1,584 views).
- The post's own `views` (media insights) moves about every 2 minutes and is exact.

A true per-minute follower split is therefore impossible. The best available is a ratio per Meta batch, applied to the post's exact per-minute views.

Evidence (not committed): `/private/tmp/claude-501/s/131352427011/scratchpad/poll.csv` and the window tests in section 9; their values are copied into test fixtures by this work.

## 2. Goals

1. The collector asks Meta for a window it actually answers (Pacific midnight → now) and stores real values.
2. Each first-hour minute gets an estimated follower/non-follower split from the Meta batch that covers it.
3. Every minute says where its split came from: **Measured**, **Projected**, **No split yet** or **Split unavailable**, visible on hover/tap on both the Home hero chart and the post chart, and in "Show as table".
4. A silent failure like this one becomes visible: the UI shows "Split unavailable" and the collector logs when Meta returns no data.
5. Tests encode what Meta actually does (section 9), so the demo and the test suite can no longer hide this class of bug.

## 3. Non-goals and anti-goals

- **Out of scope:** recovering a split for posts already past their first hour (the stored values are NULL). No backfill.
- Not a per-minute "exact" follower count. Anti-goal: any UI text that calls a split value exact. "Exact" is reserved for the post's views and for Meta's account totals per batch.
- No new charts, stages, colours or motion beyond what section 6 lists.

## 4. Terms

- **Pacific day / Pacific midnight:** 00:00 in `America/Los_Angeles` (08:00 UTC in PST, 07:00 UTC in PDT). Assumption: Meta's day follows Pacific time in both PST and PDT; only PST was observed. If it is wrong in summer, the "Split unavailable" state shows it.
- **Snapshot:** one account poll, stored as the FOLLOWER and NON_FOLLOWER rows in `account_snapshot` with `window_since` = the Pacific midnight it was asked for.
- **Meta update (batch):** a snapshot whose FOLLOWER/NON_FOLLOWER values differ from the previous non-null snapshot of the same window (or a day rollover, section 5.3). It covers `[from, t)`, where `t` is the capture time of the changed snapshot and `from` is the `t` of the previous update (or of the first non-null snapshot observed, if there was no earlier change).

## 5. Behaviour

### 5.1 Collector window

- `since` = Pacific midnight of the Pacific day containing `now` (DST-aware, computed with `Intl` and `America/Los_Angeles`; Workers support it). `until` = now (sent, ignored by Meta).
- Replaces `accountAnchor` for the account split. `accountAnchor` is removed if nothing else uses it.
- Cadence unchanged: every 1 min while any tracked post is under 60 min old, else every 5 min (`accountIntervalMinutes`).
- `VIEWS_BREAKDOWNS` order becomes `['follow_type', 'follower_type']` (the working name first saves a failing call during detection). Detection logic is otherwise unchanged.

### 5.2 Empty responses

- Keep storing the snapshot with NULL values when Meta returns `{"data":[]}` or no breakdown results (it is evidence).
- Log with `console.warn` (Workers logs): `account split: Meta returned no data for window since <ISO>`, and set `report.accountSplitEmpty = true` on the tick report. **Not** via `note()`: `note()` writes `report.error` → `account.last_error` → the Home health badge turns to "error", and an empty answer can be legitimate (e.g. just after Pacific midnight). (Our call.)
- No new table or column for this; the UI derives "Split unavailable" from the data (5.4).

### 5.3 Day rollover

- On a poll whose current Pacific midnight is later than the newest stored snapshot's `window_since`, and that stored window is exactly the previous Pacific midnight, the collector first makes one extra call for the previous window (`since` = previous Pacific midnight) and stores it as a **closing snapshot** with `window_since` = previous midnight and the same `captured_at` as the new-day snapshot.
- This needs two snapshots in the same capture minute with different `window_since`, so `account_snapshot`'s primary key becomes `(account_id, capture_minute, window_since, metric, breakdown_value)` (migration 0006, a table rebuild that keeps all rows).
- Every query that pivots `account_snapshot` (`POST_ACCOUNT_SQL`, `OVERVIEW_RECENT_VIEWS_SQL`, `LAST_ACCOUNT`-style lookups in `src/worker/db.ts`) must `GROUP BY capture_minute, window_since` (not `capture_minute` with `MIN(window_since)`), so a closing and a new-day snapshot stay two points.
- If the closing call fails or is empty, skip it; the first new-day snapshot alone is used (covers midnight → t).
- Known limit: Meta may still add late views to the previous day after the closing call; those are lost.

### 5.4 Attribution (pure functions in `src/shared/metrics.ts`)

1. `metaUpdates(points)`: from account points sorted by `t`, ignoring NULL snapshots, emit updates per section 4. Across a window change: if a closing snapshot of the old window exists at the same `t`, the update's delta = (closing − last old value) + first new-window value; otherwise it is just the first new-window value, with `from` = the new window's midnight. Deltas are clamped at 0.
2. **Baseline** (views on older content): the per-minute follower and non-follower rates from updates with `t` in `[postedAt − 120 min, postedAt)`, total delta / total covered minutes. None → `baseline_missing` (existing quality flag, existing behaviour: no subtraction).
3. For each update with `t > postedAt`: `f = max(0, dF − bF·minutes)`, `nf = max(0, dNF − bNF·minutes)` over its `[from, t)`. `share = nf / (f + nf)`. If `f + nf = 0` after subtraction but `dF + dNF > 0`, use the raw share `dNF / (dF + dNF)` (the baseline over-subtracted; a raw ratio beats none). Only an update with `dF + dNF = 0` has no ratio. (Our call.)
4. For minute `m` (start `s = postedAt + m min`), with "update" meaning any update with `t > postedAt` (with or without a ratio; any change from Meta proves it is alive) and "ratio update" one that has a share:
   - **measured**: a ratio update with `from ≤ s < t` exists → `estNonFollower = dViews·share`, `estFollower = dViews·(1 − share)`, `splitUpdateAt = t`.
   - **projected**: otherwise, if some ratio update has `t ≤ s` or covers an earlier minute of this post, and `s < lastUpdate.t + 30 min` (lastUpdate = the newest update of any kind) → the newest ratio update's share at or before `s` (or, inside a no-ratio update's range, the previous ratio update's share); `splitUpdateAt` = that ratio update's `t`.
   - **none**: no ratio update has arrived since posting yet **and** `now < s + 30 min` (still plausibly waiting) → no estimate.
   - **unavailable**: every other minute without an estimate: `s ≥ lastUpdate.t + 30 min` (our call: 30 min), or no ratio update came within 30 min of the minute (including a finished post that never got one, and all-NULL snapshots) → no estimate.
   - Existing `gap` (no media point) and `overlap` (next post started) quality flags keep their meaning. `no_account_data` is removed from `Quality`.
5. Projected minutes are revised automatically: once the next update arrives they fall inside its `[from, t)` and become measured (our call).
6. The API reads account snapshots for `[postedAt − 120 min, postedAt + 120 min]` (was ±60), so the batch that lands after minute 59 (lag) is included.

### 5.5 API shape (`src/shared/types.ts`, `src/shared/api-types.ts`)

- `MinuteRow` gains `split: 'measured' | 'projected' | 'none' | 'unavailable'` and `splitUpdateAt: number | null`.
- `PostDetail` gains `metaUpdates: { t: number; from: number; follower: number; nonFollower: number; share: number | null }[]`: the updates that cover any of minutes 0–59 (raw account deltas before baseline subtraction, so the tooltip can say "Meta counted N account views"), oldest first.
- `AccountOverview.recentViews` reads the newest **non-null** snapshot of the **current** Pacific window and gains `asOf` = the capture time at which that value was first observed. If the current window has no non-null snapshot yet, `recentViews` is `null` and the tile shows its existing empty state with the text `Waiting for today's first follower update`. `windowSince` keeps its meaning (now a Pacific midnight). (Our call.)
- `Traction.nonFollowerShare` sums measured and projected minutes (unchanged formula).

### 5.6 Demo mode must behave like Meta

`FakeIgClient.accountViewsByFollowType(since, until)`:
- Returns `{follower: null, nonFollower: null, breakdown: null}` (Meta's `{"data":[]}`) unless `since` is exactly a Pacific midnight.
- Reports `breakdown: 'follow_type'` (was `'follower_type'`, the name real Meta rejects).
- Ignores `until`. Values are the Pacific-day-so-far from `demoAccountViews`, evaluated at the last **batch time**: batches land every 12 minutes, 3 minutes late (our call, inside the observed range). So the value is unchanged between batches.
- `scripts/seed-demo.ts` writes account snapshots the same way (Pacific window, batched values), so a finished seeded post shows measured minutes or, for one seeded post, unavailable minutes. Projected minutes show only on a live (in-progress) seeded post, whose latest minutes are not yet covered by a Meta update.

## 6. UI (mockup: `.playwright-mcp/split/mockup.html`, screenshots `.playwright-mcp/split/mock-*.png`; not committed)

Tokens and components are DESIGN.md's; nothing new except the items marked **new**, which are added to DESIGN.md.

### 6.1 Hover/tap box (both charts)
Same box style as the current ECharts tooltip (surface, hairline border, radius 8, 12px text, padding 8×12, width about 250px).
1. Title: `Minute N · h:mm PM` (15m stage, Home) or `Minutes A to B` (1h stage, "(so far)" when partial).
2. `Views · exact` and the number.
3. Non-followers and Followers with the series key, `~` before the numbers when projected; key drawn dashed when projected.
4. Hairline, then the source line:
   - Measured: badge **Measured** (signal-soft fill, signal-text) + `Meta update at h:mm PM`; note: `Meta counted N account views from h:mm to h:mm PM, X% non-follower. Shared across those minutes by each minute's views.`
   - Projected: badge **Projected** (ink 8% fill, ink-2) + `from the h:mm PM update`; note: `Uses that update's X% non-follower share. Replaced when Meta reports again, usually within 10–15 min.`
   - None: badge **No split yet**; note: `Waiting for Meta's first account update since posting, usually within 10–15 min.` Only the views row is shown.
   - Unavailable: badge **Split unavailable** (warn 14% fill, warn text); note: `Meta hasn't sent follower counts for N min (last at h:mm PM). Shown as all views.`, or, when no update arrived since posting, `Meta hasn't sent follower counts since this post went up.` Only the views row.
   - A 5-minute point mixing sources: in the tooltip one pill per source with its minute count (e.g. a Measured pill and `3 min`, a Projected pill and `2 min`), and the note `Hover the 15m view for each minute's source.`
- Times are shown in the viewer's local time zone.

### 6.2 Post chart (`StagedChart`, split stages 15m and 1h)
- **new:** a "Projected" band: ink 6% fill from the last update's minute to the newest minute, with a 1px dashed ink-3 left edge and an 11px ink-3 "Projected" label at its top left. Drawn with an ECharts `markArea`.
- **new:** projected and mixed points use a hollow dot (surface fill, 1.8px series-coloured stroke); measured points keep the filled dot. The existing dotted in-progress step is unchanged.
- **new:** "Meta update" marks: short 2px ink-3 ticks just under the time axis at each update time within the window.
- Legend adds `○ Projected`, shown only when projected points exist. Header layout unchanged.
- None/unavailable minutes: the split series have no value there (gap in the lines); the minute still shows in the tooltip and table with its views. A step with no split at all (none/unavailable only) draws a neutral `--ink-3` "All views" line with no area, and the legend shows "All views" only then.
- "Show as table" gains a **Split** column with the badge (Measured / Projected / No split yet / Split unavailable; mixed → plain text with both counts, e.g. `Measured 3 min · Projected 2 min`, and no pill).

### 6.3 Home hero chart (`FirstHourChart`, SVG)
- The chart stays cumulative and stacked (follower boundary = cumulative total × cumulative estimated follower share, as `heroModel.ts` does today, carrying the share forward over none/unavailable minutes so the area never has holes). The hover box is **per minute** (same box as 6.1: that minute's exact views and its split and source), plus one extra row `Total so far` with the cumulative views. (Our call.)
- **new:** pointer interaction: `pointermove`/`pointerdown` on the plot shows a 1px ink-3 vertical guide and the same box for the minute under the pointer; `pointerleave` hides it. Tap works on touch. Box placement stays inside the tile. Below 640px the box renders in flow below the plot instead of overlaying it.
- Same "Projected" band and update ticks as 6.2. The follower boundary line is dashed inside the band.
- Legend adds `Projected` (band swatch) and `Meta update` (tick swatch) when they occur.
- Footnote under the legend when split is shown **and at least one projected minute exists** (measured-only posts get no footnote): `Split is measured from Meta's account counts up to h:mm PM; after that it is projected until Meta reports again.` The existing "All views · follower split not available yet" line becomes: none → `All views · waiting for Meta's first follower update`; unavailable → `All views · Meta hasn't sent follower counts since h:mm PM`.
- Keyboard: the plot is focusable (`tabindex=0`); Left/Right move the selected minute and show the box; Escape hides it. The chart's `aria-label` keeps summarising totals and adds how many minutes are measured/projected.

### 6.4 Account views by audience tile
- Footnote changes from "since <relative>" to `Today (Pacific day) · as of h:mm PM`. Empty state: `Waiting for today's first follower update`.

### 6.5 States to verify
Measured only (post finished), measured + projected (live), no split yet (first minutes), unavailable (Meta empty), 1h mixed bucket, 12h/60h stages unchanged; desktop 1440×900 and mobile 390×844; light and dark.

## 7. Change list

| Keep | Change | Add | Remove |
|---|---|---|---|
| Exact per-minute views and their quality flags `gap`, `overlap`, `baseline_missing` | Collector window → Pacific midnight; breakdown order | Split source per minute + `metaUpdates` in the API | Every-minute account delta assumption (`accountDelta`) |
| Stages, steps, colours, chart look | Attribution per Meta batch | Day rollover closing snapshot + migration 0006 | `no_account_data` quality value (callers: `StatusBadge`, `minuteSeries`, `chartStages`, tests) |
| Baseline subtraction concept | Audience tile footnote; API reads ±120 min; baseline window 60 → 120 min before the post; account pivot queries group by `window_since` too; fake reports `follow_type` | Empty-response log line, "Split unavailable" state | `accountAnchor` if unused |
| Traction formulas | Fake client and seed behave like Meta | Hover box on Home; Split table column; projected band, hollow dots, update ticks | |

## 8. Approaches considered

- **A. Batch ratio applied to the live view curve (chosen).** Keeps the minute-level shape from exact views; only the split steps. Honest labels per minute.
- B. One headline share per post. Smallest change, but loses the over-time view.
- C. Account-level daily split only. Simplest, but says nothing about a specific post.

## 9. Tests that encode the Meta findings

Fixtures copied from the real responses of 2026-12-06 (account id replaced with `17840000000000000`):
- `tests/fixtures/account-follow-type-real.json`: the full real body with `UNKNOWN=1, FOLLOWER=23, NON_FOLLOWER=1417`, `title`, `description`, `id`.
- `tests/fixtures/account-empty.json`: `{"data":[]}`.
- `tests/fixtures/error-100-follower-type.json`: the real error-100 body for `follower_type`.
  (This came from the 07:38Z window test; the poll five minutes later already read 1442/23/1418. Two different calls, both real.)
- `tests/fixtures/poll-2026-12-06.json`: the 16 polled day-so-far values (07:43–07:58 UTC; one change at 07:51: 1442/23/1418 → 1523/27/1495) and the post's views.

Required tests (in addition to updating existing ones):
1. `pacificMidnight`: 2026-12-06T07:38Z → 2026-12-05T08:00Z; 2026-12-06T08:00Z → itself; a July date → 07:00Z; both 2026 DST-change days (Mar 8, Nov 1) at times before and after 02:00 local.
2. Client: with the real error-100 fixture for `follower_type` and the real fixture for `follow_type`, detection returns `follow_type` and FOLLOWER 23 / NON_FOLLOWER 1417 (UNKNOWN ignored); with `follow_type` first, a remembered `follow_type` makes one request.
3. Client/collector: the empty fixture yields NULL values, stores the snapshot, and logs the note; the remembered name is not forgotten on an empty answer.
4. Collector: at 2026-12-06T07:43Z with a post at 05:28:25Z, the request has `since=1796457600` (2026-12-05T08:00Z), not the post time; `window_since` stored accordingly.
5. Collector rollover: polls at 07:59Z and 08:00Z on 2026-12-06 make a closing call for the 2026-12-05 window and store both snapshots in the same minute (migration 0006 PK).
6. `metaUpdates` on the poll fixture: exactly one update at 07:51, delta F=4, NF=77, `from` = 07:43 (first observation).
7. `minuteSeries`: measured minutes inside an update's `[from, t)`; projected after the last update; revised to measured when a later update is appended; `none` before the first post-update while `now < s + 30 min`; `unavailable` 30 min after the last update, when all post-post snapshots are NULL, and for a finished post that never got a ratio update; raw-share fallback when the baseline over-subtracts; a zero-delta update keeps minutes projected and resets the 30-min timer; mixed 5-minute buckets in `chartStages`.
11. Health: an empty Meta answer does not set `account.last_error` (Home health badge stays healthy) and sets `accountSplitEmpty` on the tick report.
12. Same-minute closing + new-day snapshots come back from `POST_ACCOUNT_SQL` as two points.
8. Fake client: returns empty for a non-midnight `since`, identical values for different `until`, and values that only change on batch boundaries.
9. Migration 0006: existing rows survive; schema and query-plan tests updated for the new PK.
10. UI (vitest + Playwright on demo data): tooltip text for each state, Split table column, Home hover/tap and keyboard, projected band and hollow dots visible, at 1440×900 and 390×844.

## 10. Left to the builder
Exact ECharts mechanics for the ticks and hollow symbols; how `FirstHourSeries` carries per-minute source data; file split of new pure functions; wording of test names.
