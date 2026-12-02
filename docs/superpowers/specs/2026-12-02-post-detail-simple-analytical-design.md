# Post detail: Simple and Analytical views (design)

Date: 2026-12-02. Status: awaiting approval. Classification: modify, touches UI, architectural.

**Visual reference (binding for layout, spacing and colour):** `docs/superpowers/specs/assets/2026-12-02-post-detail/sketch.html` and the five PNGs beside it. Open the HTML in a browser; the view button and the range switch work. Numbers in it are made up.

## 1. Current state

- `src/web/routes/PostPage.tsx` renders, top to bottom: back link, `Header` (thumbnail, caption, "Posted 23 min ago", status badge, Instagram link), `Totals` (eight `MetricCard`s, numbers only), `TractionStrip` (below 1024px), the "Estimated follower split" panel (`MinuteSplitChart`) beside `TractionPanel`, two `BucketChart`s (hours 1 to 12, hours 12 to 60), and "Capture gaps".
- `MinuteSplitChart` (`src/web/components/charts/MinuteSplitChart.tsx`) is an ECharts chart: follower and non-follower areas **stacked**, a black total-views line, a vertical axis with gridlines, hatched bands for flagged minutes, and a legend that explains the flags.
- `GET /api/posts/:id` (`src/worker/api.ts`) returns `PostDetail` (`src/shared/api-types.ts`): the post summary, per-minute rows, 5-minute and hourly buckets, traction, gaps. It has no data about other posts and no comments.
- The collector (`src/worker/collector.ts`) stores cumulative metrics per post in `media_snapshot` every minute for the first hour, every 5 minutes to hour 12, hourly to hour 60. It never reads comments. The token has `instagram_business_basic` and `instagram_business_manage_insights` only.
- Reels do not return `follows` or `profile_visits` (`REEL_METRICS` in `src/worker/ig/client.ts`), so those two are `null` for reels.
- Colour: one accent, signal orange `#c2410c`; series are blue (follower) and orange (non-follower). No dark surface exists in light mode.
- The header time re-renders every 15 seconds through `useNow()`.
- Tests: pure functions in `tests/shared` and `tests/web` (node, no DOM), worker and API tests in `tests/worker` (D1 in Miniflare), one Playwright file `tests/e2e/demo.spec.ts` against `npm run demo:ci` (8 seeded demo posts). There are no React component tests.
- What depends on the changed parts: Home and Posts use the accent and series tokens; `tests/e2e/demo.spec.ts` asserts the text "Estimated follower split"; `tests/worker/query-plans.test.ts` checks every SQL in `HOT_QUERIES` uses an index.

## 2. Change list

| Keep | Change | Add | Remove |
|---|---|---|---|
| Back link, thumbnail, caption, status badge, Instagram link | Header time: "Posted 23 min ago" becomes "23 min ago" and stops ticking (section 3.1) | View toggle button, Simple (default) and Analytical | `Totals` row of `MetricCard`s on this page (replaced by the band and the grid) |
| Mobile traction strip, traction panel, hours 1 to 12, hours 12 to 60, capture gaps: unchanged, same order, below the new sections | Follower split chart: simpler, unstacked, magenta (section 3.4) | Stats band (Simple) and metric grid with a Last 5 / Last 15 switch (Analytical) | From the split chart: subtitle, vertical axis labels, gridlines, total-views line, flag bands and flag legend |
| Waiting, loading, not-found and error states of the page | Accent and series colours: orange and blue become Instagram magenta, app-wide (section 3.6) | "Most similar post" and "Top comments" sections under the chart | |
| Existing API fields and their values | `PostDetail` gains fields (section 4) | Refresh button on the post page | |
| Collector capture schedule and gap handling | Collector also fetches comments (section 5) | Permission `instagram_business_manage_comments` in `docs/SETUP.md` | |

Every Keep row needs a regression check: the existing test suite and e2e file must stay green (with the one renamed heading), and the kept sections must look the same in before and after screenshots.

## 3. Behaviour

### 3.1 Header
- Time reads `23 min ago` (the output of `formatRelative`, no "Posted"). The exact time stays in the `title` attribute.
- It is computed once and recomputed only when the post data reloads (manual Refresh or the existing automatic reload) or when the view is switched. It does not tick on a timer.
- The existing `RefreshButton` is added to the back-link row, right-aligned.
- The view toggle is a 44×44 square icon button at the right of the header, `aria-label="Analytical view"`, `aria-pressed` true when Analytical is on (solid ink background when pressed).

### 3.2 Simple view (default)
- A dark band (`--band`) listing each metric: Views, Reach, Likes, Comments, Shares, Saves, Follows, Profile visits, in that order.
- Each metric shows one number and, beside it, an arrow icon with a percent: up-right arrow in green for above average, down-right arrow in red for below, no arrow and neutral colour for exactly 0%.
- The percent compares this post with the average of the **last 5 earlier posts at the same age** (section 4.2). The Simple view always uses 5.
- Below 1024px: one row per metric (label left, percent, number right, 44px rows). From 1024px: one row of columns, number large, label under it, percent under that.
- A metric whose value is `null` for this post is left out (a reel shows six). A metric with no usable comparison shows its number and no percent.

### 3.3 Analytical view
- A two-button switch, "Last 5 posts" and "Last 15 posts", above a grid of metric boxes: two columns below 1024px, four from 1024px.
- Each box: label, percent (same rules, against the chosen range), the number, "avg of last N: X", a thin line of this post's value since posting, then a bar per earlier post (oldest left, grey) with this post as the last bar in the accent colour and a dashed line at the average.
- N in the text is the number of earlier posts actually available, so with 7 earlier posts and "Last 15" selected it reads "avg of last 7".
- In the grid "Profile visits" is labelled "Visits" so it fits two columns.
- The chosen view and range are remembered per device (`localStorage`); if storage is unavailable the defaults apply.

### 3.4 Follower vs non-follower chart
- Title "Follower vs non-follower"; legend "Non-follower" and "Follower"; time axis only.
- Two overlapping (not stacked) areas. Non-follower is the main colour and is drawn on top; follower is the lighter colour.
- The hover tooltip stays, and keeps its "(est.)" wording and "Data:" quality line. That is now the only place the estimate label and minute-level quality appear on this chart; the Capture gaps list below is unchanged.

### 3.5 New sections under the chart
Side by side from 1024px, stacked below.

**Most similar post.** The earlier post (among the last 15) whose first-hour views curve is closest to this one so far (section 4.3). Shows thumbnail, caption (links to that post), relative posted time, "91% match", and a small chart: the other post's first hour as a dashed grey line, this post so far as a solid accent line. Empty state when no earlier post qualifies: "Not enough earlier posts to compare yet."

**Top comments.** Up to three comments, most liked first: username, relative time, text (clamped to three lines), like count. Empty state: "No comments yet." If the token lacks the permission: "Comments need one more Instagram permission. See docs/SETUP.md." Comment text is always rendered as plain text.

### 3.6 Colour (app-wide token change)
Exact values, light | dark:

| Token | Light | Dark |
|---|---|---|
| `--accent` | `#c13584` | `#f06ba8` |
| `--accent-soft` | `#fbeaf3` | `#2a1420` |
| `--series-nonfollower` | `#c13584` | `#f06ba8` |
| `--series-follower` | `#d98abb` | `#8e4a6e` |
| `--band` (new) | `#1c1917` | `#24221f` |
| `--band-ink` (new) | `#f2efea` | `#f2efea` |
| `--band-ink-2` (new) | `#b4aea6` | `#b4aea6` |
| `--band-line` (new) | `#34302c` | `#3a3733` |
| `--band-good` (new) | `#4ade80` | `#4ade80` |
| `--band-bad` (new) | `#f87171` | `#f87171` |

The grey and band values in this table are superseded by section 3.7.

`DESIGN.md` and `PRODUCT.md` are updated in the same work: the accent is one flat Instagram magenta (the gradient stays on the never-do list), the stats band is the single permitted dark surface, and the follower series is deliberately lighter than the 3:1 rule (about 2.6:1 on white), because it is the secondary series and is always named in the legend.

### 3.7 Neutral hue retune (added 2026-12-02, owner chose "Option A")

The greys were tinted yellow-brown (hue about 56° to 85° in OKLCH) to sit beside the old orange. Beside magenta (hue 350°) they look muddy. Every grey keeps its lightness and tint strength and moves to hue 350°. Text contrast is unchanged (ink-3 on paper 5.5:1, dark ink-3 on dark surface 5.0:1). Light `--surface` stays `#ffffff`. These values replace the grey values above and in `styles.css`:

| Token | Mode | Old | New |
|---|---|---|---|
| `--paper` | light | `#faf8f5` | `#fbf7f9` |
| `--ink` | light | `#1c1917` | `#1c191a` |
| `--ink-2` | light | `#57534e` | `#585254` |
| `--ink-3` | light | `#6b645d` | `#6c6266` |
| `--line` | light | `#e7e2da` | `#e9e0e4` |
| `--paper` | dark | `#121110` | `#121111` |
| `--surface` | dark | `#1a1917` | `#1b1819` |
| `--ink` | dark | `#f2efea` | `#f4edf0` |
| `--ink-2` | dark | `#b4aea6` | `#b6acb0` |
| `--ink-3` | dark | `#8f887f` | `#91858a` |
| `--line` | dark | `#2b2926` | `#2c282a` |
| `--band` | light | `#1c1917` | `#1c191a` |
| `--band` | dark | `#24221f` | `#252123` |
| `--band-ink` | both | `#f2efea` | `#f4edf0` |
| `--band-ink-2` | both | `#b4aea6` | `#b6acb0` |
| `--band-line` | light | `#34302c` | `#352f31` |
| `--band-line` | dark | `#3a3733` | `#3b3638` |

`DESIGN.md` wording changes from "warm-neutral paper" to neutrals that share the accent's hue at very low strength ("rose-neutral"), with the rule: if the accent hue ever changes, the neutrals move with it.

### 3.8 Chart stages (added 2026-12-02, owner approved)

Supersedes the parts of 3.4 about the axis and the tooltip, and removes the "Hours 1 to 12" and "Hours 12 to 60" bar charts from the Keep list: this one chart replaces them. Reference sketch: `docs/superpowers/specs/assets/2026-12-02-post-detail/chart-stages.html` (and `.png`).

The chart never draws more than about 12 points, joined by straight lines with a small dot on each point, so it reads as sharp, like Fathom. The step between points grows with the window:

| Stage | Window | One point per | Shows | Reached when the post is |
|---|---|---|---|---|
| `15m` | first 15 minutes | 1 minute | follower vs non-follower (estimated) | any age |
| `1h` | first hour | 5 minutes | follower vs non-follower (estimated) | 15 minutes or older |
| `12h` | first 12 hours | 1 hour | all views, one line | 60 minutes or older |
| `60h` | first 60 hours | 6 hours | all views, one line | 12 hours or older |

- **Default stage** follows the post's age: under 15 min `15m`, under 60 min `1h`, under 12 h `12h`, otherwise `60h`. It keeps following the age until the owner picks a stage; the choice lasts for the visit only.
- **Switch:** four buttons `15m`, `1h`, `12h`, `60h` in a group labelled "Time window", on the legend row, `aria-pressed` on the active one, at least 44px tall. Stages not yet reached are disabled.
- **Title and legend:** split stages keep "Follower vs non-follower" with "Non-follower" and "Follower". The other two stages are titled "Views" with one legend item, "All views", in the main colour.
- **A point** is the views in its step, drawn at the step's midpoint. A step still in progress is scaled by the time its captured data covers (not the clock, since snapshots arrive every 5 minutes after the first hour and hourly after hour 12) and its segment is dotted.
- **Split values** are the sum of the per-minute estimates in the step. If no minute in the step has an estimate, the step has no split value and the lines break there.
- **Time axis:** `15m`: 0, 5 min, 10 min, 15 min. `1h`: 0, 15 min, 30 min, 45 min, 60 min. `12h`: 0, 3 h, 6 h, 9 h, 12 h. `60h`: 0, 12 h, 24 h, 36 h, 48 h, 60 h. No vertical axis labels or gridlines.
- **Tooltip:** the step's range ("Minutes 10 to 15", "Hour 3", "Hours 12 to 18"), then "Followers (est.)" and "Non-followers (est.)" or "Views". On split stages a last line reads "Data: OK", or "Data: includes missed or lower-quality minutes" when any minute in the step is flagged. An in-progress step adds "So far, scaled to a full step".
- **Show as table** stays under the chart, collapsed, listing the current stage's points.
- No new API fields and no new Instagram calls: the first hour comes from `minute`, hours 1 to 12 from `fiveMin`, hours 12 to 60 from `hourly`.

## 4. Data

### 4.1 New `PostDetail` fields
```ts
points: MediaPoint[];              // every snapshot of this post, oldest first
compareAgeMin: number | null;      // age in minutes of this post's latest snapshot; null if none
previous: PreviousPost[];          // up to 15 earlier posts, newest first
similar: SimilarPost | null;
comments: { items: TopComment[]; error: 'permission' | 'other' | null; fetchedAt: number | null };
```

### 4.2 Comparison
- "Earlier posts" are posts of the same account with `posted_at` before this post, newest first, at most 15. All post types are included.
- Each earlier post contributes its metric values from its last snapshot taken at or before `compareAgeMin` minutes after it was posted. An earlier post with no such snapshot contributes nulls.
- For one metric: average the non-null earlier values in the chosen range (the newest 5 or 15). No usable comparison when there are no non-null values or the average is 0. Otherwise `deltaPct = round((value / avg - 1) * 100)`.

### 4.3 Similarity
- A post's views curve is its cumulative views at each whole minute 0..60, carrying the last known value forward, 0 before the first snapshot.
- Compare minutes 1..n where n = min(60, floor(`compareAgeMin`)). Needs n ≥ 3.
- `match = 1 − Σ|a_i − b_i| / Σ max(a_i, b_i)`. If the denominator is 0 there is no match value.
- The similar post is the candidate with the highest match; ties go to the newer post.

## 5. Comments retrieval
- `GET https://graph.instagram.com/v26.0/{media-id}/comments?fields=id,text,username,like_count,timestamp&limit=50`, permission `instagram_business_manage_comments`. One page only, so "top" means most liked among the 50 newest.
- Cadence per tracked post: every 5 minutes until hour 12, hourly until hour 60, then never. Subject to the existing rate-limit guard.
- Each fetch replaces that post's stored comments.
- A failed comments fetch never fails the tick, never records a capture gap and never sets the account's last error (so health stays green). The failure kind is stored on the post and shown in the section. A token error still aborts the tick as it does today.
- Demo mode returns deterministic fake comments; the demo seed inserts them for the seeded posts.
- Comment text and usernames are stored in D1. The dashboard is private behind Cloudflare Access.

## 6. Out of scope (later list)
- Dropping or moving traction, the bucket charts or capture gaps.
- Follower-vs-non-follower split of anything other than views.
- Comment replies, pagination beyond 50, replying or moderating.
- Comparing only against posts of the same type.
- A manual light/dark switch (the app follows the system setting).

## 7. Manual check after deploy (owner)
Add `instagram_business_manage_comments` to the Meta app, generate a new token, `npx wrangler secret put IG_ACCESS_TOKEN`, then open a recent post and confirm Top comments fills in within 5 minutes. This endpoint was confirmed from Meta's documentation, not by a live call.
