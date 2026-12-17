# Follower vs non-follower split for a post's full 96 hours

Approved in chat 2026-12-17. Modify, touches UI, bounded.

## Why
The follower vs non-follower split is Inkling's differentiator. Today it stops at the first hour. The user wants to watch how the two groups grow across a post's whole tracked life.

## Current state
- Collection already covers it: the account's views by follow type are captured every 5 min (1 min while a post is in its first hour) whenever the worker ticks (`src/worker/collector.ts` account block; `accountIntervalMinutes`).
- The cap is in the calculation and display:
  - `src/worker/api.ts` reads account points only for `posted_at ± 120 min` (`POST_ACCOUNT_SQL` binds).
  - `minuteSeries` (`src/shared/metrics.ts`) builds split rows for minutes 0..59 only.
  - `captures` (`src/shared/viewsSeries.ts`) drops the split after `SPLIT_MAX_MIN = 60`.
  - `unlockedWindows` limits the split view to `15m` / `1h`.

## Goals
- Split view offers the same windows as All (15m, 1h, 6h, 12h, 48h, 96h), unlocking with post age.
- Follower and non-follower lines run to the post's 96 h point.
- Past hour 1, the same method continues: each Meta update's non-follower share (after the pre-post baseline is taken out) is applied to this post's own view deltas.
- Existing posts get it wherever account data is stored; missing stretches read as gaps, as today.
- The chart's explainer says the split gets rougher after the first hour and that a new post inside the window mixes in.

## Non-goals
- No change to data collection or polling cadence.
- No new per-post attribution model.
- No shading of the stretch after the next post (on the later list).

## Keep (regression-tested)
- First-hour split values and the minute rows used by traction, Non-follower share and the Driving panel.
- The All view.
- "Why the lines start late" (split gap, first hour only).
- New followers insight.

## Approaches
1. **Extend the existing method past hour 1 (chosen).** Widen the account read to 96 h and keep applying update shares to the post's view deltas. Cheapest, consistent with the first hour and with New followers' 2-day handling; accuracy drops as other posts contribute, which the explainer states.
2. Stop the split at the next post. Rejected by the user: lines keep going, overlap explained in copy.
3. A new attribution model across posts. Out of scope.

## Left to the builder
- Whether extended split rows are per-minute or coarser past hour 1, as long as the first-hour minute rows and the API's existing first-hour fields are unchanged, and the payload stays reasonable.
- Exact explainer wording, kept short and plain (see the docs-concise and metric-provenance principles).
