# Post insights: watch time, interactions, profile activity

Date: 2026-12-12 · Status: draft for approval · Visual source of truth: branch `spike/post-metrics-demo` at `361f964` (draft PR #3), file `src/web/components/post/InsightTiles.tsx` and the screenshots in `docs/superpowers/specs/assets/2026-12-12-post-metrics-demo/`.

## Why
The owner wants the per-post numbers top creators use to learn from a post after posting: whether the opening held people, how much of the reel they watched, whether it spread, and what it did for the profile. Today the post page has views, reach, likes, comments, shares, saves, a non-follower share and pace, but nothing on watching behaviour, and follows / profile visits are always empty for Reels because Instagram doesn't report them per Reel.

Approachability for new users is the top design priority: the first view is only names, numbers and a comparison with the owner's usual post. Every explanation is one tap away, never on the page.

## Goals
1. Three new tiles on a post's Overview tab, named after Instagram's own Insights sections: **Watch time** (Reels only), **Interactions**, **Profile activity**.
2. Real data from Instagram where it exists, honest estimates where it doesn't, and every number labelled as **From Instagram**, **Worked out** or **Estimated** inside its explainer sheet.
3. Every row compares with the owner's usual post (Higher / Lower) when there's enough history.

## Non-goals
- The retention curve (only in the Instagram app): a separate project, brainstormed later (screenshot import).
- Changing the 96-hour capture work (branch `feature/capture-96h`); this builds on top of it.
- Account-level audience demographics or best-time-to-post (blocked under 100 followers anyway).
- Changing Growth.

## Anti-goals (a failure even if it works)
- Two different numbers for the same thing on one screen (e.g. stats strip "Profile visits 71" vs tile "~13").
- Explanations, helper lines or sentences cluttering the first view.
- An estimate that reads like a measurement (no `~`, no "Estimated" label).
- Extra Instagram calls that risk another app restriction.

## What the owner decided (binding)
- Metrics: hook (watched past 3 s), average watch time with reel length, views per account (rewatch signal), shares (sends), reposts, total interactions, profile visits (estimate), new followers (estimate). Saves-per-reach and velocity are out (already covered or not wanted).
- Profile visits estimate is split between posts **by views**; new followers estimate is split **by non-follower views** (followers can't follow again).
- Estimates cover each post's **first 2 days**.
- Every metric has a hidden-by-default explanation of how it's calculated and whether it's measured or estimated.
- Layout, names and copy as in the approved demo (revision 2): rows show name, bold value, verdict, trailing `›`; tile titles with an (i) button; the only footnote is "~ Estimated. Tap for how." under Profile activity.
- Drivers loses "Reach / views" and "Follows per 1k non-follower views".
- The stats strip / metric grid hides Follows and Profile visits on Reels (owner approved the revised demo whose PR stated this).

## Data: what comes from where

| Row | Source label | Instagram field / formula |
|---|---|---|
| Watched past 3 seconds | Worked out | `1 − reels_skip_rate` (Reels only; Instagram marks skip rate "estimated, in development"; may be empty on low-reach Reels) |
| Average watch time | From Instagram (value) / Worked out (share) | `ig_reels_avg_watch_time` (ms) shown in seconds, plus `of L s` where L = reel length; verdict compares avg ÷ L |
| Views per account | Worked out | `views ÷ reach` |
| Shares | From Instagram (count) | `shares`; verdict compares shares ÷ reach |
| Reposts | From Instagram | `reposts` |
| Total interactions | From Instagram (count) | `total_interactions`; verdict compares total_interactions ÷ reach |
| Profile visits | Estimated | see Estimates |
| New followers | Estimated | see Estimates |

Also stored, not shown yet: `ig_reels_video_view_total_time` (useful for the retention project).

### Capture
- Add `reels_skip_rate`, `ig_reels_avg_watch_time`, `ig_reels_video_view_total_time`, `reposts` to the Reel metric list and `reposts` to feed/story lists in `src/worker/ig/client.ts`. Same single insights request per capture: **no extra calls**. The existing rejected-metric removal (`MAX_METRIC_REMOVALS`) must keep working; raise it if needed so four new metrics can't exhaust it.
- New nullable columns on `media_snapshot` (migration `0010_post_insights.sql`): `skip_rate REAL`, `avg_watch_ms INTEGER`, `total_watch_ms INTEGER`, `reposts INTEGER`.
- **Reel length:** new nullable `media.length_ms INTEGER` and `media.length_checked_at INTEGER`. Once per Reel (first capture after detection, retried at most 3 times, then left null), the Worker reads `media_url` for that media (one `GET /{media-id}?fields=media_url` — one extra call per Reel, ever) and fetches the video's MP4 header with an HTTP Range request (first 64 KB; if no `moov` box is found, one suffix range for the last 512 KB), parses `mvhd` duration ÷ timescale, and stores ms. Never downloads the whole file. This is untested against Instagram's CDN; Task 1 of the plan must prove it on a real Reel URL via `npm run probe` before anything depends on it. If it fails, length stays null and Average watch time shows seconds only, with its verdict comparing seconds.
- **Account profile visits:** add the account insight `profile_views` (`metric_type=total_value`, window from Pacific midnight to now, like the existing account views call), hourly while any post is under 2 days old (one call per hour). Stored in `account_snapshot` as `metric='profile_views'`, `breakdown_value=''`. See "Settled after the builder check" for how slices are derived.
- Followers come from the existing `follower_hour` (recorded) table; account views split by follower type come from the existing `account_snapshot` `views` rows.

### Estimates (computed in the API when the post page loads, never stored)
For a post P and each slice s (an hour, or a day if profile_views is daily-only) inside P's first 2 days:
- `P views in s` = increase in P's cumulative views across s (from `media_snapshot`, interpolated at slice edges).
- **Profile visits** for P = Σ_s account profile visits in s × (P views in s ÷ account views in s).
- **New followers** for P = Σ_s follower change in s × (P non-follower views in s ÷ account non-follower views in s), where P non-follower views in s = P views in s × P's non-follower share (the existing first-hour estimate, `traction.nonFollowerShare`; if null, the account's non-follower share in s).
- Account views in s = sum of the `views` FOLLOWER + NON_FOLLOWER account rows covering s.
- A slice with zero or missing account views, or missing follower/profile data, contributes nothing and the result is marked partial; the sheet says "Some hours are missing, so this is a low guess."
- Follower change can be negative (unfollows); the estimate is clamped at 0 for display and the sheet says it's followers gained minus lost.
- While P is under 2 days old the estimate is "so far" (in the sheet only).
- Shown rounded with `~`; values between 0 and 1 show `<1` (existing convention).

### Comparison with usual (verdicts)
- Usual = median over the last 10 earlier posts that have the value (Reels only for the Watch time rows), at least 3, else no verdict. Same Higher / Lower colours and wording as Drivers (`src/web/post/driving.ts` `verdictFor`).
- Compare ratios, read at the same post age where possible (earlier posts' value at their snapshot nearest this post's age).
- Small-number rule (DESIGN.md principle 10): verdict on Shares only when reach ≥ 1,000; on Total interactions only when reach ≥ 100. Reposts and estimates never get a verdict.

## UI (as the approved demo, revision 2)
- Placement: after the Views-over-time / Drivers row, before Most similar post / Top comments. From `lg`, three columns (two for non-Reels); stacked below.
- Rows: full-width `<button>`s ≥ 44px; name 15px left; bold 17px value right with verdict under it; `›` in `--ink-3`. Estimated values prefixed `~`. Missing value `–` (sheet explains why: e.g. "Instagram shares this once more people have watched").
- Row sheet (`BottomSheet`): title, source chip (From Instagram / Worked out / Estimated), "What it tells you", "How it's worked out" (with this post's numbers and any rate / "so far" / partial note), "Good to know". Copy from the demo's `InsightTiles.tsx`, adjusted to real formulas above.
- Tile (i) sheet: two sentences on what the section covers + "Tap a row to see how each number is worked out."
- Hide Follows and Profile visits in the stats strip and analytical metric grid for Reels.
- Remove Drivers' "Reach / views" and "Follows per 1k non-follower views" rows.
- Demo mode: replace the spike's synthesized `insight` with the real code path fed by seeded snapshot values (seed adds the new columns, `length_ms`, and `profile_views` account rows), so demo and live share one code path.
- Follow DESIGN.md "Showing data to people"; record in DESIGN.md: the three tiles, row pattern, source chips, and the estimate method under principle 7 (method lives in the sheet by the owner's explicit choice; the "~ Estimated. Tap for how." line is the always-visible pointer).

## Constraints
- Private app, Cloudflare Worker + D1, React; existing patterns and tokens only (DESIGN.md).
- Instagram call budget: no extra per-capture calls; one call per Reel ever (media_url); one account call per hour while a post is under 2 days old.
- Plain words in UI copy (no "attribution", "delta", "median", "48h", "net").
- Git identity `Isaac Wang <personalisaacw@gmail.com>`, no Claude attribution.

## Approaches considered
1. **Columns + read-time estimates (chosen).** New snapshot columns in the same insights call; estimates computed in the API from data already captured. Cheap on calls, estimates can be refined without migrations, demo and live share one path.
2. Store estimates in a table updated by the collector. Faster page loads, but every formula change needs a backfill, and wrong early numbers persist.
3. Keep everything in the `raw` JSON and parse on read. No migration, but slow queries and fragile parsing for every page view.

## Settled after the builder check (calls marked as mine)
1. **Slices (my call).** Account `views` and `profile_views` are running totals for the Pacific day (Meta only answers windows starting at Pacific midnight; see `src/worker/collector.ts` account capture). A slice is the interval between two consecutive account captures of that metric on the same Pacific day; its value is the difference of the two totals. The first slice of a day runs from midnight (total 0) to the first capture; the last slice of a day uses the closing-day value the collector already records on the first poll after rollover. `profile_views` is captured with the same since-midnight window, hourly while any post is under 2 days old, so no hour-sized window is ever requested and the probe only has to confirm `profile_views` answers at all. P's views in a slice are interpolated from `media_snapshot` at the slice's edges (captures are every 1 / 5 / 60 min by post age, dense enough). Followers in a slice come from `follower_hour` at the slice edges (interpolated).
2. **Probe gate (my call).** Plan Task 1 is the probe (`npm run probe` additions: `profile_views` with a since-midnight window; `media_url` + MP4 header length on one real Reel). Tasks that depend on a failed probe item are dropped, not the plan: if `profile_views` fails, the Profile visits row shows `–` with the sheet saying Instagram doesn't share profile visits for this account yet; if the length read fails, Average watch time shows seconds only.
3. **Missing data (my call).** A slice missing any input contributes nothing and marks the estimate partial (sheet: "Some hours are missing, so this is a low guess."). Negative slice changes in views count as 0; negative follower change is kept (unfollows) and the final estimate is clamped at 0.
4. **Verdicts for new columns (my call).** Skip rate, average watch time and reposts exist only from the deploy onward and can't be backfilled. Their verdicts appear once 3 earlier Reels have the value; until then no verdict, and the sheet's "Good to know" says "Higher or Lower appears once 3 earlier reels have this number." Shares, total interactions and views per account use existing columns and compare at once.
5. **Rejected metrics (my call).** Raise `MAX_METRIC_REMOVALS` to 6. A rejected or empty `reels_skip_rate` degrades quietly to `–`; it is never a capture error.

## Left to the builder
File split inside `src/shared` / `src/worker` / `src/web`, exact SQL, MP4 box parsing details, test fixtures, sheet copy wording within the rules above.
