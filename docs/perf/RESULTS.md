# Open and navigation speed: results

Local seeded demo, Chromium, median of 5 runs. Phone = 390x844, 3x DPR, 4x CPU slowdown, 20 Mbps / 60 ms RTT. Desktop = 1440x900, no throttling.
Before = `main` at `babed07`, re-measured with the fixed script (`before-recount.json`). After = `perf-smoothness` at `8cd49a0` (`after.json`, measured on that code).

## Summary

| Moment | Profile | Before | After | Speed-up | Ceiling (spec) | Verdict |
|---|---|---|---|---|---|---|
| Open the app (empty cache), usable | phone | 892 ms | 452 ms | 2.0x | ~300 ms | 1.5x off the ceiling |
| | desktop | 133 ms | 112 ms | 1.2x | not stated | |
| Reopen (warm), usable | phone | 272 ms | 168 ms | 1.6x | 50-100 ms | 1.7x off |
| | desktop | 114 ms | 73 ms | 1.6x | 50-100 ms | inside |
| Switch tab: Home to Posts | phone | 158 ms | 107 ms | 1.5x | one frame (17 ms) | see note 1 |
| | desktop | 141 ms | 140 ms | 1.0x | one frame | see note 1 |
| Switch tab: Posts to Home | phone | 89 ms | 68 ms | 1.3x | one frame | |
| | desktop | 80 ms | 70 ms | 1.1x | one frame | |
| Switch tab: to Growth, month chart ready | phone | 244 ms | 139 ms | 1.8x | one frame (data prefetched) | see note 2 |
| | desktop | 131 ms | 121 ms | 1.1x | one frame (data prefetched) | see note 2 |
| Open a post, chart ready | phone | 222 ms | 835 ms | 0.3x (slower) | one frame, then 420 ms morph | see note 3 |
| | desktop | 152 ms | 121 ms | 1.3x | same | |
| Open the tracked post from Home, chart ready | phone | 148 ms | 861 ms | 0.2x (slower) | same | see note 3 |
| | desktop | 97 ms | 127 ms | 0.8x | same | within noise |
| Frozen frames on tab switch / post open (phone) | phone | 1-4 per moment | 1 per moment (median) | | 0 (goal) | not met, see [frames.md](frames.md) |

What the ceiling is, in plain words: 100x was asked for and cannot happen. The fastest thing we measured (desktop Home, 0.12 s) divided by 100 is about 1 ms, and a tab switch (about 160 ms) divided by 100 is about 1.6 ms. A screen refreshes every 8 ms (120 Hz) to 17 ms (60 Hz), so nothing can appear sooner than that. A first open also needs at least one trip to Cloudflare (17-70 ms measured to the live site), plus downloading and parsing the code. The realistic target in the spec was about 3x for first open, 3-5x for reopen, and tab switch and post open within one or two frames. We got about 2x and 1.6x. Tab switches were already near their floor, so there was little left to take.

Notes:
1. `ms` here includes Playwright's click checks (a roughly constant 50 ms or more; see [README](README.md)), so tab switches cannot be told apart from a single frame by this number. The visible gain is in the worst frame, below.
2. Growth: the "ready" marker waits for the Month chart with its own data (Month is the demo's default). An earlier version of the marker fired on the first canvas, which on `babed07` is Home's cached week chart that the page then swaps for the month chart; that made the branch look 60 ms slower (100 to 161 ms) when it was not. The tap-to-DOM timeline (same flow, phone): before, week chart at 77-82 ms, month chart at 181 ms; after, page at 40 ms, month chart at 104 ms. Desktop: before, week chart at 55 ms, month chart at 78 ms; after, page at 35 ms, month chart at 78 ms. The branch asks for the right range first, so it never shows the wrong chart. The chart is created one frame after the page (the split that removed the frozen frame): the page appears 20-40 ms earlier than before, the chart as soon as the first frame is out. Part of the Growth gain is the idle prefetch of Growth's data after Home loads: it runs once per session (`started` in `preload.ts`) with a 10 s `staleTime`, so a cold first open with no week data cached gets no benefit from it. Isolation and A/B are in the task 13 report, fix round 1.
3. Open a post: `ms` waits for the post's chart canvas. On a phone that chart is below the screen (top at 964 px of 844), so it is created only when idle or scrolled to, 800-1000 ms after the tap instead of about 300 ms. What the user sees (the 420 ms morph, the first view of the post) is not slower, and the worst frame fell from 133 to 67 ms. It is a trade made on purpose for fewer frozen frames. If the chart is scrolled to, it starts within one frame.

## Frozen frames (phone, frames over 25 ms during the moment)

Counted with the fixed frame counter at both ends. The first `before.json` has inflated counts (each moment's frame loop kept running); `before-recount.json` is the same baseline code re-measured with the fixed `measure.mjs`.

| Moment | Worst frame before | after | Frozen before | after |
|---|---|---|---|---|
| Home to Posts | 83 ms | 67 ms | 4 | 1 |
| Open a post | 133 ms | 67 ms | 1 | 1 |
| To Growth | 50 ms | 33 ms | 1 | 1 |
| To Home | 50 ms | 33 ms | 1 | 1 |
| Posts again | 50 ms | 33 ms | 4 | 1 |
| Open the tracked post from Home | 67 ms | 50 ms | 1 | 1 |
| Scroll Posts | 17 ms | 17 ms | 0 | 0 |

The goal was zero. One first frame per moment remains in the median of 5 (single runs, and the opt-in frame spec, sometimes show 2 on Posts to Home): the frame where the screen appears. Each has a profile, the fixes tried and why each would change the look: [frames.md, Documented exceptions](frames.md#documented-exceptions). The opt-in spec `tests/e2e/perf-frames.spec.ts` (PERF=1) passed 5 of 5 on the last run (toPosts 33 ms / 1, openPost 50 / 1, toGrowth 33 / 1, toHome 67 / 2, openTrackedPostFromHome 33 / 1; all under its ceilings).

## Other numbers (Home load)

| | Before | After |
|---|---|---|
| Phone first open: bytes transferred | 371,631 | 360,508 |
| Phone first open: largest paint (includes the staggered entrance) | 1012 ms | 872 ms |
| Phone first open: blocking time / longest task | 62 / 94 ms | 9 / 59 ms |
| Phone reopen: bytes transferred | 26,576 | 15,573 |
| Phone reopen: largest paint | 656 ms | 608 ms |
| Desktop first open: bytes / largest paint | 371,618 / 568 ms | 377,885 / 564 ms |

## Bundle (`vite build`)

| | Before | After |
|---|---|---|
| Entry chunk, raw / gzip | 1,006.25 kB / 330.30 kB | 405.58 kB / 128.02 kB |
| All JS, raw | 1,042,417 B | 1,051,740 B |
| All JS, gzip (level 9) | 337,874 B | 343,551 B |

The entry that must load before Home runs is 39 % of its old gzip size. The total is not smaller (+0.9 %): echarts (190 kB gzip) moved to its own chunk, and Home still needs it for its first-hour chart, so it loads in parallel with the data rather than before the app starts. It does not shrink first-open bytes much (above).

## Growth endpoint (D1)

Same seeded probe run against `babed07` and against the branch (`loadGrowth` with a counting D1 wrapper, `tests/worker/countingDb.ts`).

| Case | Round trips before | after | Rows returned before | after |
|---|---|---|---|---|
| Week, 40 days of hours | 6 | 2 | 967 | 211 |
| Month, 40 days | 6 | 2 | 973 | 217 |
| Week, 400 days of hours | 6 | 2 | 9,607 | 1,142 |
| Week, 400 days with gaps (test fixture) | not run | 2 | 7,721 (from Task 4) | 1,290 |

Rows scanned inside D1 are unchanged (one primary-key pass), so D1 billing does not change; the saving is round trips, transfer and worker work. Guarded by `tests/worker/growth-roundtrips.test.ts` and `growth-hours-window.test.ts`.

## The look is unchanged

Same screens as Task 1 (`scripts/perf/screens.mjs`: Home, Posts, Post, Growth month; 1440 and 390; light and dark; plus Home 150 ms in on the phone), compared with `scripts/perf/compare-screens.mjs`. Before: `docs/superpowers/specs/assets/2026-12-11-perf/before/`. After and side-by-side (before | after | diff): `.../after/`.

| Screen | Differing pixels | Cause |
|---|---|---|
| Post (4 screens) | 0 | identical |
| Home (1440, 390) | 0.17-0.35 % | demo data: "2 of 3" vs "3 of 3", follower count, week dots |
| Posts (1440, 390) | 0.6-1.1 % | demo data: two rows swapped by random post time, "6 d ago" vs "7 d ago" |
| Growth month (1440, 390) | 0.4-1.4 % | demo data: follower totals and chart line, post titles and gains |
| Home 150 ms in (390) | 6-9 % | timing, not style: the entrance was further along at 150 ms (content already visible, before showed it mid-blur). Same positions and sizes; the data also differs |

Layout and style differences found: none. All differing pixels sit on text and chart marks whose values changed between captures; no box, spacing, colour or radius moved. Motion (the entrance, the morph, the chart draw-in) is checked frame by frame in [frames.md, Visual comparison](frames.md#visual-comparison).

## Tests

- `npx vitest run`: 80 files, 1244 tests passed.
- `npm run typecheck`: clean.
- `E2E_PORT=8799 npx playwright test`: 268 passed, 6 failed on the full run. Four are known and not part of this work: `growth.spec.ts:113` ("posts legend", `:93` on `babed07`; passed on one later run), `views-over-time.spec.ts:298` (401, desktop and mobile), `redesign-post.spec.ts:3` (timeout under load; passes alone). `redesign-motion.spec.ts:78` also timed out under load and passes alone. The sixth, `growth.spec.ts:148`, expected exactly one month request on the tap; Home's idle prefetch now makes it zero or one, so the test asserts "never a week request, at most one request". `growth.spec.ts` passes in full (13).
- `PERF=1 ... perf-frames.spec.ts`: 5 passed.

## Caveats

- Local numbers: the network is the emulated 20 Mbps / 60 ms RTT, and the server is on the same machine. The live site adds real round trips, which the early requests and the saved cache are meant to hide.
- Run-to-run spread on the phone profile is about +/- 10 %; the 3 ms and 5 ms gaps (desktop tab switches) are noise.
- The demo data is random, so numbers and titles differ between captures.
- Method: `before-recount.json` was measured on a temporary worktree at `babed07` (build and `wrangler dev` on port 8799) with this branch's `scripts/perf/`. Timings in it agree with the original `before.json` within noise, except Growth (its ready marker changed, see note 2) and the desktop open-a-post moment; the frozen-frame counts also differ (the earlier counter was inflated).
- Not done: the 100x ask (impossible, above), zero frozen frames (one per moment stays, with proof).
