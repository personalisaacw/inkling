# Views over time, pace, gaps and a cleaner post page

Date: 2026-12-09. Status: approved by the owner on 2026-12-09.

**Visual references (binding):** `assets/2026-12-09-views-over-time/`.
- That folder holds the approved demo (`demo-v3.html`), 17 screenshots of every state, and a README listing where the demo and this document differ.
- Every UI task's verify loop compares against these screenshots.
- Where they disagree, this document wins.

## 1. Why

Live testing showed four problems:

1. The post chart plots **views per step**, so it spikes up and down. The owner wants Instagram's "Views over time" instead: one running-total line that only climbs, compared against their usual post.
2. "Velocity: 6 views / min" has no reference point, so nobody can tell whether 6 is good. The owner's goal: *see how explosive the growth is right now, compared with my other posts at the same age, to judge how well outreach is going.*
3. Charts look blocky and jittery in every time window.
4. The page shows too much at once compared with Instagram. Capture gaps look like a bug to a new user. The follower grey is almost the same as the "All views" grey.

The owner also wants audience demographics (country, gender). The API can't supply them per post (see 9.4), so this design only adds a placeholder.

## 2. Goals, non-goals, anti-goals

**Goals**
- A post chart that reads at a glance like Instagram's, while every number you can read stays exact.
- A pace number that says whether the post is speeding up or slowing down compared with your usual post at the same age.
- One chart style across the post chart, the Home chart and the sparklines.
- Gaps are obvious and explained once, without nagging.

**Non-goals**
- Real audience demographics. Only a "Coming soon" tab is built.
- Changing how the follower split is estimated (`shared/metrics.ts` math stays).
- Changing the stats tile's numbers or the "vs your last 5" percent calculation.
- New capture frequencies before 12 h.

**Anti-goals** (failure even if it technically works)
- The drag readout shows an in-between value the curve made up, rather than a real capture.
- Decimal estimated views ("~2.4 followers").
- The gap hint reappears for someone who already dismissed it on another device.
- A smoothed line that suggests views went down. A running total never falls.

## 3. Constraints found in the code and the API

- Capture schedule (`shared/schedule.ts`): every 1 min for the first hour, every 5 min to 12 h, hourly after that. The longer windows therefore have sparse raw data.
- The follower split exists only while account snapshots are read: up to 120 min after posting (`SPLIT_WINDOW_MIN`, `splitSource.ts`). The Follower vs Non-follower view can therefore only offer the 15m and 1h windows.
- `usualCurve` today is the **mean** of earlier posts' **first hour** only (`api.ts:248`, `shared/usual.ts meanCurve`). It needs to become a median over 48 h.
- Sign-in is Cloudflare Access (`worker/auth.ts`). The JWT is verified, but its identity isn't read yet. "Once per account" needs the JWT's subject or email.
- Capture gaps are already recorded with reasons (`POST_GAPS_SQL`, `expected_at` and `reason`).
- DESIGN.md currently says the post chart uses "straight lines (no smoothing)", about 12 points, 5px dots, area fills and no vertical axis. This design replaces that section (see 8).

## 4. Approaches considered

Every option below has a source listed beside it.

**4.1 Chart form**
- **A (picked): one total line, with the follower/non-follower split in the drag readout.**
  - Closest to Instagram.
  - Apple HIG: keep the chart simple and reveal detail on demand.
  - Avoids stacked-area misreading (EU Data Viz Guide, Datawrapper).
- **B:** A plus a muted "your usual" line.
  - Folded into the pick: the owner chose A *with* the usual line.
  - This is Instagram's "typical" pattern, and Metabase's advice for cumulative charts.
- **C:** filter chips that swap between lines.
  - Partly adopted as the second view (see 5.2).

The known weakness of a total line is that people misread rate changes on it 4–7× more often (MeasuringU), and a rising total can hide a slowdown (Heap). The usual line and the pace number cover that weakness.

**4.2 Smoothness**
- **Picked: Instagram-like.**
  - About 15–24 points per window, every point a real capture.
  - Straight segments, 3px line, round joins, no dots.
  - Measured from Instagram's own chart: roughly one point every 15 min on a 6 h axis, straight lines.
  - Backed by Datadog and Robinhood, which scale the interval with the range.
- **Rejected:**
  - Every capture joined by a monotone curve: accurate, but each burst shows as a wobble.
  - The same few points with a curve: barely different from the pick.
  - A step line: keeps the staircase look.
  - A line plus per-step bars: more ink than needed.

**4.3 Velocity definition**
- **Picked: pace.** Views in the latest stretch, divided by the median your earlier posts got in that same stretch at the same age.
  - Same-age comparison: Instagram, YouTube, Spotify.
  - Median over mean, so one viral post doesn't skew it (Planoly).
- **Rejected:**
  - Total-so-far vs usual: it lags, and the chart's usual line already shows it.
  - Rank of N: hides how big the lead is.
  - A typical-range band: needs about 5+ posts and more space.
  - views/min with a "usual" next to it: still hides bursts and decay.

**4.4 Information density**
- **Picked: Instagram-clean, but with today's % deltas kept on the stats.**
  - Instagram Help: definitions sit behind (i).
  - NN/g: progressive disclosure, at most 2 levels.
  - Apple HIG: summarise the main message.
- **Rejected:**
  - Today's density.
  - Verdict word plus number everywhere.

**4.5 Gap explanation**
- **Picked: striped band plus a one-time hint, then a dotted bridge.**
  - Datawrapper: range highlights, stripes, and a dashed line for assumed data.
  - NN/g: dismissible help that can be recalled.
  - Apple HIG: don't hide critical information behind interaction.
- **Rejected:**
  - A status chip that disappears on its own.
  - A chip with an (i) reason.

**4.6 Follower colour**
- **Picked: periwinkle.** The current follower grey `#6E7B94` is only ΔE 6.9 from the ink-3 grey (minimum 15).
  - Dark `#A5B4FC` passes every check: ΔE 15.3 vs grey, CVD 9.2 vs teal, 3:1 contrast.
  - Light `#6D83D9` passes against teal: ΔE 17.9, CVD 14.2, 3:1.
- **Rejected:** light slate `#E2E8F0`. It passes too, but the owner preferred periwinkle.

## 5. The design

### 5.1 Post chart: "Views over time"
Tile order: title "Views over time" with an (i) button, two chips, the time-window switch, the readout slot, the chart, then the legend under the chart.

**Chips:** **All** (default) and **Follower vs Non-follower**. They look like Instagram's: pill buttons, the selected one filled with ink at 12%, the other outlined. They act as a two-option toggle group with `aria-pressed`.

**Time windows:** 15m, 1h, 6h, 12h, 48h. Each window unlocks at an age (15m at 0, 1h at 15 min, 6h at 60 min, 12h at 6 h, 48h at 12 h). The default is the smallest window that holds the post's current age. On the Follower vs Non-follower view only 15m and 1h can be selected. If a longer window is active when you switch to that view, it falls back to 1h.

**Resampling** (one point per step, all on the capture grid):

| Window | Step | Points |
|---|---|---|
| 15m | 1 min | 15 |
| 1h | 3 min | 20 |
| 6h | 15 min | 24 |
| 12h | 30 min | 24 |
| 48h | 2 h | 24 |

- Each plotted point is the real cumulative value captured at that time.
- The newest capture is always added as the last point, so the line ends at "now".
- The real captures on each side of a gap are always added too, so a bridge spans the real gap. The demo used step edges here, which was wrong.

**Lines:**
- **All view:**
  - "This post" is a 3px `--signal` line with round caps and joins, straight segments, no dots and no area fill.
  - "Your usual" is a 2px `--ink-3` line, dashed `6 5`.
  - The usual line covers the whole window, even past the post's current age.
- **Follower vs Non-follower view:** non-followers as a 3px `--signal` line, followers as a 3px `--series-follower` line, both cumulative estimates. There is no usual line in this view.
- A point is drawn only where a run has a single capture.

**Axes:**
- Y axis in the Instagram style: hairline `--line` gridlines at 0, a middle value and the top, with compact `--ink-3` labels (0, 2.5K, 5K). No label sits on the top line.
- X axis labels sit at the window's ticks.
- Y max is 1.12 × the largest value on screen, including the usual line.

**Readout slot** (fixed height, so the chart never jumps):
- **Idle, All view:** "**736** views at 1 h · `↑ 1.5× your usual`" (a signal-soft pill; neutral with ↓ when below 1). Under it, in ink-3: "Drag the chart for followers vs non-followers".
  - **The pill is the "so far" ratio, not pace:** this post's views at its latest capture ÷ the usual curve at that same age. It is the readout form of the gap between the two lines. The owner chose to show "so far" only on the chart and pace only in the list, so the two never sit side by side.
  - Rounded to 1 decimal. ↑ and signal tone when the rounded value is ≥ 1.0.
  - No pill when there is no usual curve (fewer than 3 earlier posts).
- **Idle, Follower vs Non-follower view:** "**92%** of views from non-followers at 1 h", then the two estimates with series dots.
- **While dragging:**
  - The readout shows the age and clock time, the exact total views, `Non-followers ~523` and `Followers ~55`, and, on All, `Usual 280`.
  - It snaps to the nearest plotted capture.
  - A 1px `--ink-3` guide line runs down the chart, with a knob on each line.
  - Inside a past gap it shows instead: "21 min – 27 min after posting · No captures here · The dotted line joins the captures either side (162 and 241 views)."
- **How dragging works:** press and drag anywhere on the plot. Pointer capture is on and `touch-action: pan-y`, so vertical scrolling still works. Lifting the finger clears the readout on touch; leaving the chart clears it with a mouse. The whole plot is the hit target. Arrow keys on the focused plot step through points, as the Home chart does today.

**(i) sheet:** a bottom sheet with short definitions (This post, Your usual, Striped area, Dotted line, Follower vs Non-follower are estimates and first hour only), then a "Show as table" disclosure listing each plotted point (age, views, ~followers, ~non-followers). This replaces the visible "Show as table" link. The chart's `aria-label` summary stays.

### 5.2 Estimates as whole numbers
- Every estimated follower or non-follower number shows as `~` plus a whole number.
- A value above 0 and below 1 shows as `<1`. Exactly 0 shows as `0`.
- Exact numbers (views) never carry `~`.
- This applies everywhere split numbers appear: post readout, sheet table, Home readout.

### 5.3 Pace (replaces Velocity)
- **Definition:** `pace = views gained in the latest stretch ÷ median views your earlier posts gained in that same stretch of their life`.
  - The stretch is 15 min while the post is under 1 h old, 1 h up to 12 h, and 6 h after that.
  - "Earlier posts" means the last 10 earlier posts that have reached the stretch's end age.
  - Each post's views at an age come from its captures, interpolated linearly between the two captures around that age.
- **Cold start:** with fewer than 3 such posts there is no verdict. Show "47 views in the last 15 min" and no ×.
- **Edge cases** (orchestrator's calls):
  - **Younger than the stretch** (e.g. minute 7): compare 0–7 min with earlier posts' 0–7 min.
  - **Stretch crosses a gap:** use cumulative values at the stretch's two ends. A running total makes that valid; views in a gap still count once capture resumes.
  - **Capture has ended (48 h):** pace freezes at the last capture and the row says "at 48 h".
  - **Live gap:** pace uses the last capture as "now" until capture resumes.
- **Display:** "2.4×" with "Faster" or "Slower" (Faster when ≥ 1.0 after rounding to 1 decimal, so the colour never contradicts the number).
- **Where it appears:** it replaces Velocity in the post page's "What's driving it" list. Home has no velocity tile; its hero keeps the "× your usual" chip, which becomes the same "so far" ratio as 5.1, against the new median.
- **The (i) text:** "Views in the latest stretch (15 min in hour 1, 1 h to 12 h, 6 h after) vs the median your earlier posts got in that same stretch."
- The stretch lengths are the orchestrator's call; no source covered rolling windows. Tune them after live use.

### 5.4 "Your usual" curve
- **What it is:** at each capture age up to 48 h, the median cumulative views of the last 10 earlier posts that have reached that age. It's computed on the server and returned in post detail (replacing the first-hour mean `usualCurve`).
- **Cold start:** with fewer than 3 posts there is no usual line, no pill and no legend item.
- **Drawing:** straight segments (the median is smooth on its own). The demo applied light smoothing; this is a deliberate simplification so no chart uses interpolation.
- **The readout's "Usual" value:**
  - Readout points sit on the capture grid, so the usual value is read at the same age.
  - Only for the newest capture, which can fall between grid ages, is it interpolated linearly between the two grid ages around it.
  - The usual line is a reference built from other posts, not a capture of this one, so the anti-goal about made-up values covers this post's line only.

### 5.5 Post page layout (Instagram-clean)
From top to bottom:
1. **Tabs:** **Overview | Audience** with a "Soon" badge. Underline tabs, `role="tablist"`. Overview is the default.
2. **Stats tile:** unchanged, keeping the `↗ 114%` deltas.
3. **Views over time:** 5.1.
4. **"What's driving it"** with an (i) button. Subtitle: "Compared with your usual post at the same age." One row per metric (Pace, Breakout minute, Non-follower share, Shares + saves per 100 views, Reach / views, Follows per 1k non-follower views): name on the left, value on the right, and a verdict word under the value (Faster/Slower for pace, Higher/Lower for the rest).
   - A verdict shows only where a same-age baseline from 3+ earlier posts exists. Breakout has none.
   - The help sentences move into the (i) sheet.
   - **Which rows get a verdict** (orchestrator's call, chosen to use data the server already reads at the same age through `PREV_AT_AGE_SQL`):

     | Row | Value | Verdict |
     |---|---|---|
     | Pace | see 5.3 | Faster / Slower |
     | Shares + saves per 100 views | **one value**, computed over the post's whole life so far (replaces "early, late") | vs the median of earlier posts at the same age |
     | Reach / views | so far | vs the median of earlier posts at the same age |
     | Non-follower share | first-hour value, as today | None: earlier posts' splits aren't stored per age |
     | Follows per 1k non-follower views | first-hour value, as today | None: same reason |
     | Breakout minute | as today | None |

   - Verdict tone: "Higher" uses `--signal-text`. "Lower" uses `--ink-2`, never red, because lower isn't always worse (reach/views).

**Removed:**
- The three-metric strip (`TractionStrip`).
- The Traction panel's inline help sentences and its "How the first hour is going" subtitle.
- The visible "Show as table".

Everything else on the page stays: header, thumbnail, title, refresh, top comments, similar post, and so on.

### 5.6 Audience tab (placeholder)
A tile containing:
- "AUDIENCE · Coming soon" (label, then a neutral pill)
- **"Where your viewers are from"**
- "Country, age and gender of the people watching. Instagram only shares this once an account has 100 followers."
- A neutral progress bar, and "**57** of 100 followers" using the live follower count.

When the count reaches 100, the copy changes to "You've reached 100 followers. Audience details are coming soon." No API calls are made.

### 5.7 Capture gaps

**What counts as a gap:**
- Consecutive real captures further apart than 1.5 × the expected interval at that age.
- Or, while the post is inside its capture window, no capture for longer than 1.5 × the expected interval up to now.
- **Source of truth** (orchestrator's call): the band, bridge and hint follow this **timing rule on the captures**, because it is what is visible on the line.
  - The recorded `capture_gap` rows and their reasons stay as they are. They still feed the posts list's `gapCount` and the Capture gaps list (both Keep), but they don't draw anything.
  - "since 9:41 PM" in the hint is the last capture's time.

**While the gap is happening (live):**
- The line ends at the last capture with a single 7px dot.
- A striped band (diagonal `--ink` 10% stripes, 8px tile) runs from the last capture to now, labelled "No data yet" (11px `--ink-3`) at the top.
- A **one-time hint** shows under the chart until dismissed:
  - Text: "**Why the line stops:** Instagram hasn't sent new numbers since 9:41 PM. The striped area is the time with no data. We keep trying every minute and fill the line in once it's back. You can find this again under (i)."
  - A **Got it** button.

**After the gap:**
- The band stays.
- The two real captures either side are joined by a 2px dotted line (`2 4`) in the series colour, on both views.
- Dragging into the gap shows the gap readout (5.1).

**Hint memory:**
- Once per account, on any device.
- New D1 table `user_flags (subject TEXT, flag TEXT, set_at INTEGER, PRIMARY KEY (subject, flag))`, with `subject` taken from the verified Access JWT (`sub`, falling back to `email`).
- Endpoints: `GET /api/me/flags` returns `{ flags: string[] }`; `PUT /api/me/flags/gap-hint` returns 204.
- In demo or unauthenticated mode, `subject = 'local'`.
- The client fetches flags once per session. Until they arrive it doesn't show the hint, so the hint never flashes for someone who already dismissed it.

### 5.8 Home chart
- **Form:** the All view at a glance. "This post" plus "Your usual", drawn exactly like 5.1. There are no chips, no time switch and no split lines.
- **Window:** picked automatically as the smallest of 15m, 1h, 6h, 12h or 48h that holds the post's current age. That's the orchestrator's reading of "just the current time"; the owner should check it.
- **Readout:** the same as the post chart. Idle: views and "× your usual". While dragging: exact views plus the ~split.
- **Rendering:** the Home chart should share the post chart's code (one component with a compact mode), replacing the hand-built SVG `FirstHourChart`. That's the orchestrator's call, made for consistency.
- Gaps on Home use the band and dotted bridge too, but not the hint; the hint lives on the post page.

### 5.9 Every other chart
The "Most similar post" sparkline and Home's follower sparkline use the same line style: straight segments, round joins, about 20–30 resampled real points, no dots except the current end dot where one exists today.

### 5.10 Capture stops at 48 h
- `mediaIntervalMinutes`: `<60 → 1`, `<720 → 5`, `<2880 → 60`, else `'final'`.
- Comments polling stops at 48 h.
- Hourly buckets cover 720–2880.
- Posts already captured to 60 h keep their data, but the charts show up to 48 h.
- Every other place that hard-codes 3600 / 60 h moves to 2880 / 48 h: `chartStages.ts`, `api.ts:205`, `StagedChart.tsx:86` and the aria-label text.

## 6. Change list (modify path)

| Keep (needs a regression test) | Change | Add | Remove |
|---|---|---|---|
| Follower-split estimation math (`metrics.ts`) | Post chart: per-step → cumulative, Instagram-like | Follower vs Non-follower chip view | `TractionStrip` |
| Stats tile values and % deltas | Windows 15m/1h/12h/60h → 15m/1h/6h/12h/48h | Pace + cold start | Inline Traction help sentences |
| Capture cadence under 12 h | Velocity → Pace (post page) | Usual median curve to 48 h | Visible "Show as table" (moves into sheet) |
| Breakout rule | Usual: first-hour mean → 48 h median | Striped gap band, dotted bridge, gap readout | ECharts axis tooltip on post chart (replaced by readout) |
| Split-source copy and badges for measured/projected (see 9.1) | Home chart: SVG stacked → All view at a glance | One-time hint + `user_flags` + endpoints | Per-step bars/area fills and 5px dots on the post chart |
| Posts list, comments, similar post content | Follower colour → periwinkle (dark `#A5B4FC`, light `#6D83D9`) | Audience tab placeholder | |
| Accessible summary on the chart | Capture stops at 48 h | Overview / Audience tabs | |
| | Estimates whole numbers, `<1` | (i) sheets | |

## 7. Done means
- Unit tests cover: resampling (points per window, gap boundaries, newest point); the usual median (with the outlier case and fewer than 3 posts); pace (each stretch length, cold start, rounding of Faster/Slower); `est()` formatting; the gap detection rule; the flags endpoints.
- E2E tests (demo mode) cover: chips and window disabling; drag readout values on both views; gap band, hint dismiss and persistence after reload; Audience tab; Home chart without a switch.
- Regression tests exist for every Keep row.
- UI-WORKFLOW verify loop at 1440×900 and 390×844, dark and light, for these states: no gap, live gap, past gap, cold start (no usual), and a split with no data yet. No console errors.
- DESIGN.md updated (see 8).

## 8. DESIGN.md changes (done in the same branch)
- **Charts section:** replace the "never more than about 12 points… straight lines (no smoothing)" paragraph and the stage table with 5.1 (windows, resampling, line spec, y gridlines, readout, and no area fills or dots on the post chart).
- **Tokens:** set `--series-follower` to `#6D83D9` (light) and `#A5B4FC` (dark). Record the validator numbers.
- **Add components:** chips, tabs, readout slot, (i) bottom sheet, gap band and hint, Audience placeholder.
- **Motion:**
  - The chart draw-in no longer has an area fade.
  - The bottom sheet needs a motion entry: 300ms ease-out rise; a fade under reduced motion.
  - The hint uses the existing 200ms fade.
- **Projected split marks:** see 9.1.
- **Home bento:** the hero chart becomes the All view at a glance (5.8). The other tiles are unchanged.

## 9. Open items

**9.1 Measured/projected follower-split marks (decided by the owner, 2026-12-09):**
- On the Follower vs Non-follower view, projected stretches of both lines are dashed (`6 4`).
- The drag readout adds one line, "Projected from the 9:41 PM update". Measured shows nothing extra.
- Where there's no split ("No split yet" / "Split unavailable"), the split lines break and the readout says "No follower split yet".
- Dropped: the separate "Projected" band, the hollow projected dots and the Meta update ticks.
- The split numbers still carry `~`, and DESIGN.md's split-source badges go away with the tooltip.

**9.2 Builder's calls:**
- Exact component split.
- How post detail returns usual and pace (new fields, or replacing `usualCurve` and `traction.velocityPerMin`).
- Interpolation of earlier posts' values between captures.
- Whether the Home chart can reuse the post chart without ECharts weight issues; fall back to SVG with the same rendering rules if not.
- Bottom-sheet implementation.
- How same-age baselines for the Higher/Lower verdicts are queried.

**9.3 Later list (not this branch):**
- In light mode, teal vs the ink-3 usual line has low colour-blind separation (CVD ΔE 2.9). The dashes carry it today; consider a darker usual grey.
- Tune pace stretches against real posts.
- Long-press to start dragging, if accidental drags happen while scrolling.

**9.4 Audience, for the record** (Meta v27 docs):
- No demographic breakdowns exist on media insights.
- `follower_demographics` needs 100+ followers.
- `engaged_audience_demographics` needs 100+ engagements in this week or this month.
- Differencing snapshots to get per-post demographics is infeasible: only calendar windows exist, and data can lag up to 48 h.
- Revisit at 100 followers with read-only probe calls first.
