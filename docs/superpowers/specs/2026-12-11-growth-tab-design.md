# Growth tab: follower growth, explained simply

Date: 2026-12-11 · Status: approved 2026-12-11 · Live checks for 100+ follower accounts: `docs/NEEDS-LIVE-TESTING.md` · Path A (new feature), touches UI, architectural.
Mockups: `assets/2026-12-11-growth-tab/` (`placement.html`, `growth-page.html`, `growth-page-v2.html`, **`growth-page-v3-simple.html` is the approved direction**). Open them in a browser; they are static HTML.

## 1. Intent

The creator opens Inkling and wants two answers: **"How am I trending?"** and **"Which moments moved my number?"** Today the only follower view is a 30-day sparkline on Home's Followers tile.

The users are creators, now the owner and later friends the owner sets up, who are **not data-savvy**. The page must be understandable on first sight with no explanation, and must still answer the questions a newcomer has: *what does this mean, is this good, why is this empty, how do you know?* Simplicity is the product here, not a style.

Why a tab: the owner wants a top-level **Growth** destination that will later hold more account-growth views. Followers are the first.

## 2. Goals, non-goals, anti-goals

**Goals**
- A third tab, **Growth** (`/growth`), in the floating pill nav: Home · Posts · Growth.
- Answer first: one plain sentence about the selected period, then a word-based comparison with the creator's own usual, then one chart, then the posts that came before jumps.
- Honest about cause. Instagram doesn't report follows per Reel. Inkling sees the follower total over time and when posts went up, so all wording is about **timing** ("in the 2 days after your reel"), never cause.
- Works from day 1 of a new account, with states that teach what will appear and when.
- For accounts with 100+ followers, fill in up to ~90 days before recording started from Instagram's daily follows and unfollows, clearly labelled as rebuilt.
- Home keeps a **slim Followers tile** (count plus change over the past 7 days) that opens Growth.
- Write the data-presentation philosophy into `DESIGN.md` so future data screens follow it whatever their look.

**Non-goals (this feature)**
- Other growth metrics (reach, profile visits, views totals). The tab is built so they can be added later, but none are added now.
- Follows and unfollows shown separately in the UI. Everything shown is the change in the total.
- Comparisons with other accounts, benchmarks, goals or targets for followers.
- Notifications ("your trends are ready").
- Multi-account support (unchanged: one account per deployment).

**Anti-goals (a failure even if it works)**
- Any wording that claims a post *caused* followers ("brought you", "drove", "because of").
- Jargon on the page: net, delta, median, baseline, 48h, 7D, correlation, attribution.
- % changes, which mislead on small numbers (+200% for 1 → 3).
- Red or alarm styling for a normal dip; celebration styling for a gain (PRODUCT.md: "no celebration, no growth-hack energy").
- A chart stretched over days with no data, or a blank area with no words.
- More than one chart on the page.

## 3. Constraints

- Follow `DESIGN.md` (tokens, surface styles, motion table, never-do list, chart conventions) and `PRODUCT.md`.
- Instagram API facts:
  - The profile `followers_count` gives the current total only.
  - `follows_and_unfollows` (period `day`, `metric_type=total_value`) and `follower_count` return nothing for accounts under 100 followers.
  - Account insights are kept about 90 days.
  - Per-media `follows` is not returned for Reels.
- Data already captured: `account_profile_snapshot` gets the follower total every 5 to 15 minutes (`src/shared/schedule.ts:25`), kept forever. The live account has data from 2026-12-03 onward.
- The owner's account is under 100 followers, so the rebuilt-history path **cannot be checked live** by the owner. It is built against fixtures and the probe script, and must fail quietly.

## 4. Approaches considered

1. **Compute on request from raw snapshots.** No new table. But every visit re-reads up to tens of thousands of rows for long ranges, and the rebuilt history has nowhere to live.
2. **Keep a small rollup table and compute the words in a shared module. Chosen.** The collector keeps an hourly table of the follower total; rebuilt days from Instagram go into the same table, marked as rebuilt. The endpoint reads the rollup for the chart and the exact snapshots around each post for the moments. All words and comparisons come from pure functions in `src/shared/growth.ts`.
3. **Send raw snapshots to the browser.** Rejected: the payload grows forever and the phone does the work.

Refinement chosen during design: the rollup is **hourly (UTC hour), not daily**. A stored daily table would bake in one time zone. Hourly rows let the endpoint group days in the viewer's time zone (the same zone resolution as the weekly goal, `src/worker/goal.ts:26-62`), and they stay small: about 2,200 rows for 3 months, about 8,800 for a year.

## 5. What the user sees

### 5.1 Navigation
- `NAV_TABS` gains `{ to: '/growth', label: 'Growth', icon: 'growth' }` after Posts.
- New 16px line icon `growth`: a rising line, Lucide `trending-up` geometry at 1.75px stroke.
- `/growth` has no sub-screens yet. The active index maps `/growth` (and future `/growth/*`) to 2.
- The pill must fit three tabs at 320px wide, in both normal and shrunk sizes. Hold-and-slide and the bubble already measure from the DOM (`PillNavBar.tsx:30-40`).

### 5.2 Home: slim Followers tile
- Replaces the current `FollowersTile` content. It shows the label "Followers" (icon `followers`), the count (`.metric`), and one line in `--ink-2`:
  - "+3 in the past 7 days", "−2 in the past 7 days" or "No change in the past 7 days". Uses a U+2212 minus.
  - With less than 7 days recorded: "+3 since you started" (no date on Home).
- **No sparkline.** The whole tile is a link to `/growth` (stretched link, like the goal tile), with the press feedback (scale .97) and a trailing chevron `›` in `--ink-3`.
- Accessible name: "Followers: 58, up 3 in the past 7 days. Open Growth".
- Same position in the right column as today. The bento rule "never equal-sized repeats" still holds because the tile is visibly shorter than the goal and audience tiles.
- Loading, error and no-account states as today.

### 5.3 Growth page, top to bottom (phone first; see `growth-page-v3-simple.html`)

1. **Title** "Growth" (page heading, 1.25rem / 650).

2. **Headline sentence**, 1.25rem / 650 / `--ink`, one sentence. Templates (P = period phrase, N = absolute change):
   - Gained: "You gained N followers in P." (N = 1: "You gained 1 follower in P.")
   - Lost: "You lost N followers in P."
   - Flat: "Your follower count didn't change in P."
   - P is "the past 7 days", "the past month", "the past 3 months", or for **All** "since [D MMM]". If the selected range is longer than the recorded and rebuilt history, P is "since you started on [D MMM]" (only possible for Week; see 5.4).
   - **Getting started (all points, recorded or rebuilt, span less than 24 hours):** "You have N followers." plus a second line in `--ink-2`, 0.875rem: "We started counting [today | yesterday]. Check back tomorrow to see how you're growing and which posts stand out." Nothing else on the page except the "How we know" line. *(Builder-check ruling: the mockup's "2 of 7 days" bar is dropped. It could only ever read "1 of 7", because from day 2 the normal page shows, and the learning chip ("Learning what's usual for you · N of M days") carries the progress.)*

3. **Comparison chip**, a pill directly under the sentence (11px / 600, radius 999, padding 3×9):
   - "More than a usual [week|month|3 months]": `--signal-soft` fill, `--signal-text` text.
   - "About a usual [week|month|3 months]" and "Less than a usual …": `--ink` 7% fill, `--ink-2` text. Less is **neutral, never red**.
   - Not enough history: "Learning what's usual for you · N of M days", same neutral style, where M = 3 × the range length (21, 90, 270).
   - **All** shows no chip.
   - Rule, in `growth.ts`:
     - "Usual" is the **median change** over the earlier non-overlapping windows of the same length, taken back-to-back from the start of the current window, using only fully covered windows. At least 2 earlier fully covered windows are needed; the chip shows "Learning…" until 3 × the range length of history exists.
     - **More** when the change is at least the median plus `max(2, 0.25 × |median|)`. **Less** when it is at most the median minus the same margin. Otherwise **About**.
     - The absolute floor of 2 followers stops tiny bases producing a label.
   - *(Builder-check rulings)*
     - **Rebuilt days count as history for "usual" and for the learning count**, because they are Instagram's own daily totals. The (i) sheet's "Rebuilt days" paragraph already says they are close, not exact.
     - **A window is "fully covered"** when the data (recorded or rebuilt) has a point within 26 hours of both its start and its end. Window change = the value at the point nearest the end minus the value at the point nearest the start.
     - **The learning count N** = whole days from `firstPointAt` to now, capped at M.

4. **Range switch**: `SegmentedControl` with **Week · Month · 3 months · All** (7, 30, 90 days, everything), with the existing hold-and-slide and a 44px target.
   - A range is disabled until history covers it. Week is always enabled; All needs more than 7 days.
   - The default is the longest enabled of Month or Week. The choice is remembered per device (`localStorage` `gd-growth-range`) and clamped to an enabled range on load.

5. **Chart tile** (one chart only):
   - The current count as `.metric` (2rem), with "followers now" in `--ink-3`, then the line chart.
   - The chart is an ECharts line following the post chart's conventions:
     - 3px `--signal`, straight segments, no area, no smoothing.
     - No gridlines except hairlines at the min and max, with only **min and max Y labels** (12px `--ink-3`; exact numbers below 100,000, compact above, because compact would collapse close values like 1,204 and 1,246 to the same label). The Y range is padded 8% so the line never touches the edges, and Y never starts at 0 because counts are large and changes small.
     - X labels at the start and end of the range (12px `--ink-3`, "5 Dec", "Today").
   - Points: one per hour for Week, the last value of each day (viewer's time zone) for Month and 3 months, and one per day (or one per week past 365 days) for All. Today's point is the latest value.
   - **Post markers:** a hollow circle (9px, `--surface` fill, 1.6px `--ink` stroke) on the line at each post's time, value interpolated between neighbouring points, for every post in the range. Several posts within 60 minutes share one marker. Markers are not clickable on the chart; the list below is the way in.
   - **Gaps:** a stretch with no captures for more than 2 hours (Week) or a missing day (others) breaks the line. Nothing is filled in, and there is no band or hint.
   - **Rebuilt days** (5.6): drawn as a 2px `--ink-3` line dashed `6 5`, joining the recorded line at the first recorded point. A one-item legend under the chart reads "Dashed: rebuilt from Instagram's daily counts", shown only when rebuilt points are on screen. Post markers get a matching one-item legend "○ your posts" (12px `--ink-3`) on the same row when both show.
   - **Drag readout:** the same interaction as the post chart (pointer drag, snap to points, arrow keys, Esc), showing the date (and time for Week) with "N followers". There is no hover-only information.
   - `aria-label` summary, e.g. "Followers over the past month, from 1,204 to 1,246, 3 posts marked."
   - Draw-in on first render and on range change only (600ms, the existing chart draw-in rule).
   - With fewer than 2 points in the range there is no chart; the tile shows only the count.

6. **"After your posts"**: a tile with the label "After your posts" and a list of up to **3** rows.
   - Each row:
     - The thumbnail (30×38, radius 6).
     - Text: "**+N** in the 2 days after your [D MMM] reel" ("reels" when grouped; the type word comes from `media_product_type`: reel, post, carousel → "post", story).
     - A chevron. The whole row links to the post (`/posts/$id`, the first post of a group). 44px or taller.
   - A post still inside its first 2 days reads "**+N** so far, since your [D MMM] reel went up".
   - The top row, when there are 2 or more rows, has a second line in `--ink-3`: "Your biggest jump in [P]".
   - **Which posts:**
     - Posts whose time is inside the range and whose window has a capture within 30 minutes before the post time (the start value).
     - Window end: the capture closest to post + 48h (within ±60 min), or the latest capture if the post is younger.
     - Posts within 60 minutes of each other are grouped into one window, from the first post to the last post + 48h.
   - **Sort:** largest change first. Show only rows with N > 0; if none, the tile reads "None of your posts in [P] were followed by a jump." Posts from before recording started are not listed.
   - Losses are never listed (the list answers "what moved it up").

7. **"How we know" line**, 0.75rem `--ink-3`, below the list, always visible: "We line up your follower count with when you posted. Instagram doesn't tell us who followed or why." Then a "More" link (`--signal-text`, 44px target) that opens the **(i) sheet** (`BottomSheet`, the post chart's pattern) titled "How Growth works":
   - **How we know.** "Inkling checks your follower count every few minutes. When it goes up soon after you post, we show it here."
   - **What we can't know.** "Instagram doesn't say who followed because of which post, or who unfollowed. A jump after a post is a good sign, not proof. Every number is followers gained minus followers lost."
   - **What "usual" means.** "We compare with your own past weeks or months, never with other accounts. It appears once we have about three times the period recorded."
   - **Gaps.** "If Inkling couldn't check for a while, that stretch is left blank, never guessed."
   - **Rebuilt days** (only when present). "Before Inkling started counting on [D MMM], we rebuilt your history from Instagram's daily counts of follows and unfollows. These days are close, not exact."
   - **Show as table** disclosure: Date · Followers · Change (one row per day, newest first; rebuilt days marked "rebuilt").

8. **Page states**
   - Loading: skeleton in the shape of the sentence, chip, switch, chart and list.
   - Error: the shared `QueryError` with Retry.
   - No account: the existing no-account empty state.
   - Paused or failing capture: no special UI here; Home's capture health owns it.

### 5.4 Edge cases (all must have tests)
- Day 1 (one snapshot) and fewer than 7 days: as in 5.3.2 and 5.3.3.
- A range longer than history: disabled. Week with fewer than 7 days uses "since you started on …".
- A quiet period: the flat sentence, an "About a usual …" chip, and the empty "After your posts" text.
- Big numbers: the compact metric with the exact value in the tooltip, e.g. 12,431 → "12.4K" in the metric and "12,431" in the sentence, which always uses exact numbers with thousands separators.
- Time zones: days in the viewer's zone (the goal's resolution, falling back to UTC). A post marker is placed by its timestamp.
- Two posts minutes apart (live data: 8 Dec): one row, "reels".
- A post before recording (live data: 2 Dec): not listed.
- Daylight saving days (23h or 25h): daily grouping uses calendar dates, not 24h steps.
- Rebuilt plus recorded overlap on the first recorded day: recorded wins.

## 6. Data and API

### 6.1 Migration `0009_follower_growth.sql`
- `follower_hour (account_id INTEGER NOT NULL, hour INTEGER NOT NULL /* epoch ms of the UTC hour start */, followers INTEGER NOT NULL, source TEXT NOT NULL CHECK (source IN ('recorded','rebuilt')), PRIMARY KEY (account_id, hour))`.
- Backfill from existing snapshots in the migration: the last non-null `followers_count` in each UTC hour, `source='recorded'`.
- `account` gains `follower_rebuild TEXT` (NULL = not tried; `'done'`, `'unavailable'`, or `'running:<ISO date reached>'`).

### 6.2 Writes
- `insertProfileSnapshot` also upserts `follower_hour` for the capture's hour (`followers` = this capture's value, so the row ends as the hour's last value; `source='recorded'`, overriding a rebuilt row).
- **Rebuild job** (collector, after the profile capture, best effort, never blocks or pauses other captures):
  - Runs only when `followers_count >= 100` and `follower_rebuild` is NULL or running.
  - Each tick asks Instagram for up to 10 days, walking back from the day before the first recorded day, at most 90 days back. It calls `GET /{ig-user-id}/insights?metric=follows_and_unfollows&period=day&metric_type=total_value&breakdown=follow_type&since=<day start>&until=<day end>` once per Pacific day.
  - Going backwards from the first recorded count: `count(day−1 end) = count(day end) − follows(day) + unfollows(day)`. One `rebuilt` row is written at the hour of each Pacific day end.
  - Any `unsupported_metric` or `permission` error, or an empty first response, sets `'unavailable'` and the job stops. Other errors leave the state as is for a later tick. Reaching 90 days or a day with no data sets `'done'`.
- The response shape of `follows_and_unfollows` with `breakdown=follow_type` is **not verified**. The task adds it to `scripts/probe.ts` and parses defensively: with a breakdown, the `follow_type` results `FOLLOWER` (follows) and `NON_FOLLOWER` (unfollows) are expected; with no breakdown, the job sets `'unavailable'`. The fixture comes from Meta's documented example. This is a known risk; see Open items.

### 6.3 Endpoint `GET /api/growth?range=week|month|3months|all&tz=<IANA>`
- Response type `GrowthResponse` in `src/shared/api-types.ts`:
  - `now`, `range`, `tz`.
  - `enabledRanges[]`.
  - `firstRecordedAt` and `firstPointAt` (rebuilt included).
  - `current` (count) and `change` (in the range).
  - `comparison`: `{ kind: 'more'|'about'|'less' } | { kind: 'learning', have: number, need: number } | null`.
  - `points: { t, followers, rebuilt }[]`, already resampled for the range.
  - `posts: { id, postedAt, type, thumbnailUrl }[]` (markers).
  - `moments: { postIds[], start, end, change, inProgress }[]` (top 3).
  - `homeSummary`: `{ current, change7d, sinceStart: boolean }`.
- The words are built on the client from this data by `growth.ts` (pure functions shared with tests).
- Uses the goal's time-zone resolution. Each new SQL statement is registered in the query-plan list (`db.ts`) so `query-plans.test.ts` checks it uses an index.
- `/api/account/overview` keeps working. The slim Home tile reads `homeSummary` from `/api/growth?range=week`, so Home and Growth agree. The old sparkline field can stay unused for now; removing it is on the Later list.

### 6.4 Shared module `src/shared/growth.ts` (pure, unit-tested)
- `bucketPoints(hours, range, tz, now)`, `rangeAvailability(firstPointAt, now)`, `compareToUsual(points, range, now)`, `findMoments(snapshots, posts, range, now)`, and `headline(…)`, `chipText(…)`, `momentText(…)`, `homeHint(…)` returning the exact strings in 5.2 and 5.3.
- Every string in this spec has a test asserting it verbatim.

## 7. Demo mode
- `scripts/seed-demo.ts` seeds **120 days** of hourly follower rows, replacing the 15 daily rows. The curve has a slow drift, jumps in the 2 days after seeded demo posts, and a few small dips. The first 20 days are `rebuilt` rows, so the dashed path and legend are demonstrable.
- `demoFollowers(t)` in `demoCurves.ts` is updated so live ticks continue the same curve without a jump.
- The demo account stays above 100 followers.
- *(Builder-check rulings)*
  - The seed sets `account.follower_rebuild = 'done'`, so the rebuild job never runs in demo. The fake client gets no `follows_and_unfollows` method, and the rebuilt-legend e2e sees exactly the 20 seeded rebuilt days.
  - The seed moves the account's `created_at` back to 120 days.
  - `demoFollowers(t, postTimes)` takes the demo post times. Its curve is the drift, plus a jump spread over the 48 h after each post time, plus fixed small dips at set day offsets. `fake.me()` reads the demo post times from the `media` table (the same rows the seed writes), so seeded hours and live ticks come from one function and the line never breaks at the seed/live boundary. "Simulate new post" therefore also produces a jump over the following 2 days.

## 8. DESIGN.md and PRODUCT.md changes (part of this feature)

**DESIGN.md**
- Navigation: three tabs, Home · Posts · Growth.
- Components: Growth page, slim Followers tile, "After your posts" list, comparison chip.
- Charts: the follower chart (min/max labels, post markers, rebuilt dashed line).
- Motion: nothing new.
- A **new top-level section, "Showing data to people"**. These principles apply to every screen that presents data, whatever its visual design. Each principle carries its source:
  1. **Answer first.** One plain sentence answers the screen's question before any number or chart (YouTube Studio Insights, Google Analytics generated insights).
  2. **Compare with the person's own normal, in words.** "More than a usual month", never a % and never against other people (Strava's weekly range, YouTube's "typical", Oura's personal averages).
  3. **Plain words only.** No net, delta, median, baseline, 48h, 7D, attribution. Ranges are named (Week, Month). Exact numbers in sentences, compact numbers in metrics.
  4. **One chart, one job.** Position and length only. Min and max labels instead of a full axis. Mark events on the line, not in a second chart (NN/g pre-attentive dashboards, YouTube's upload markers).
  5. **Say timing, not cause, unless the platform measures cause.** "In the 2 days after your reel", never "brought you" (Spotify for Artists' hedged language, Substack's "correlate").
  6. **Teach in the empty state.** Say what will appear, when, and why it's empty, with progress ("2 of 7 days") (Apple Fitness "Needs more data", Oura's two-week learning, NN/g empty states).
  7. **Show how you know, visibly.** One always-visible sentence on the method; details in the (i) sheet. Nothing essential lives only behind a "?" or in a tooltip (NN/g tooltip and progressive-disclosure guidance).
  8. **No alarm for normal life.** Dips are neutral; gains are not celebrated.
  9. **Never fill in what wasn't measured.** Gaps stay blank; rebuilt or estimated values are visibly different and named.
  10. **Small numbers stay absolute.** No % on small bases (Screen Time's confusing % jumps).

  Each new data screen's spec must state how it meets each principle.

**PRODUCT.md**
- "What it must do" gains Growth.
- Users notes that later users may be friends who are not data-savvy.
- Home's account overview becomes "slim followers tile that opens Growth".

## 9. Testing and verification
- Unit (`tests/shared/growth.test.ts`): every function and every string; the comparison margins; DST days; grouping; moments with missing start captures; rebuild maths.
- Worker:
  - Migration and backfill SQL.
  - The `follower_hour` upsert on profile capture.
  - `/api/growth` for each range, empty, day 1, rebuilt overlap, and tz.
  - The rebuild job with the fake client: success, unavailable, partial, 90-day stop.
  - Query plans.
- Web unit: `pillNav.test.ts` (three tabs, `/growth` → 2), `icon.test.ts` (growth).
- E2E (demo, `E2E_PORT=8798`):
  - Growth tab nav: href, active state, 44px targets, hold-and-slide to Growth, Tab order.
  - Home tile opens Growth.
  - Range switch and disabled states.
  - Sentence and chip text.
  - "After your posts" row opens the post.
  - The (i) sheet and table.
  - The rebuilt legend.
  - No console errors.
  - Update existing pill specs that loop over `['Home','Posts']`.
- UI verify loop (UI-WORKFLOW):
  - Desktop 1440×900 and mobile 390×844, plus 320 wide for the pill.
  - Light and dark, all three surface styles.
  - States: loading, error, day 1, learning, established, quiet, rebuilt.
  - `/impeccable critique` and `audit` with no open P0/P1.

## 10. Left to the builder
Exact component file names and splits, the ECharts option structure (modelled on `viewsOption.ts`), the SQL details, skeleton shapes, and desktop layout. For desktop: the same single column, max width about 40rem and centred in the content area, because a one-column reading order is the point.

## 11. Open items and risks
- **The rebuild response shape is unverified** (6.2) and cannot be tested live on the owner's account. Mitigation: probe-script check, defensive parsing, and fail-quiet to `'unavailable'`.
- The pill with three tabs at 320px is unmeasured. Checked in the verify loop; if it doesn't fit, shrink `min-width` for three tabs only.

## 12. Later list
- Remove the unused follower sparkline data from `/api/account/overview`.
- More growth metrics in the Growth tab.
- Show follows and unfollows separately for 100+ accounts.
- A notification when "usual" becomes available.
