# Frozen frames (Task 11)

Frozen frame = a requestAnimationFrame gap above 25 ms on the phone profile (390x844, 3x DPR, 4x CPU slowdown).
Frames come in steps of 16.7 ms, so in practice "frozen" means 33 ms or more.

Tools added: `scripts/perf/trace.mjs` (CDP trace per moment, main-thread breakdown), `scripts/perf/frames-shots.mjs`
(deterministic stills at 0/80/160/240/420 ms: every running animation is paused and seeked), `scripts/perf/frames-diff.mjs`
(pixel diff of two sets). `measure.mjs` had a bug that is fixed here: every moment left its frame loop running, so
`janky` counted each frozen frame once per earlier moment (that is why `before.json` shows 25 janky frames for
`toPosts2`). `worst` was never affected. Numbers below use the fixed counter at both ends (`frames-base.json` is HEAD
before this task, `after.json` is after it; 1 tracked post, 5 runs, median).

## Result, phone profile: worst frame (ms) / frozen frames

| Moment | Before | After |
|---|---|---|
| toPosts | 83 / 6 | 67 / 1 |
| openPost | 133 / 1 | 67 / 1 |
| toGrowth | 33 / 2 | 33 / 1 |
| toHome | 50 / 1 | 33 / 1 |
| toPosts2 | 50 / 5 | 33 / 1 |
| openTrackedPostFromHome | 67 / 1 | 50 / 1 |
| scrollPosts | 17 / 0 | 17 / 0 |
| Home reopen (phone-warm), `longest` / `tbt` | 53 / 3 | 0 / 0 |

Desktop is unchanged or better (`openPost` 67 -> 33). Reopen with 16 tracked posts (demo after 15 simulated posts),
four runs each: before one long task of 171-192 ms and frames `183-200, 33, 50-83, 50`; after no long task and
frames `33, 50, 33` (`.tmp` measurement script, not committed).

What is left is one first frame per moment. Details under "Documented exceptions".

## What filled the long frames (trace at HEAD, phone, 4x)

- **Posts, every frame of the entrance (toPosts2: 20+ frames of 33 ms):** `UpdateLayoutTree` 18-28 ms in every frame
  of the 420 ms animation. The Posts rows carry three `view-transition-name`s each (thumb, title, views); with 24
  rows that is 72 transition layers, 73 `-ua-view-transition-fade-in` animations, and the browser recalculates style
  for all of them every frame. Removing the names (experiment, CSS injected) dropped toPosts2 from 12 frozen frames
  to 1.
- **Post open (133 ms):** one task of 55 ms of script (React render of the whole post screen, with two forced
  layouts: `SegmentedControl` and `ViewsChart` measured themselves in `useLayoutEffect`, 11-15 ms each) plus the
  chart's creation and first paint (`echarts.init` + `setOption` 9 ms, then the first canvas paint, where
  `brushText` alone is 17-20 ms at 4x) in the same task as the render.
- **Growth, Home (33-50 ms):** the same shape: React render 13-35 ms, then ECharts creation 7-22 ms in the same task.
- **Reopen with many tracked posts:** every tracked card creates its chart in the first commit: 7-20 ms each, one
  task of 80-190 ms for 12+ cards.

## Fixes, one row each (phone, 4x, frames > 25 ms during the tap)

| # | Cause | Change | Measured |
|---|---|---|---|
| 1 | 72 named transition layers on Posts | `VT_ROWS = 12`: only the first 12 rows carry names; the tapped row is named at the tap (`nameRowForMorph`, in `onClickCapture`) and again when its list is shown again. Same morph, same names on every row anyone can see. | toPosts2 janky 20 -> 2 (frames timeline), `tbt` same |
| 2 | Chart built in the screen's own task | `EChart` creates the chart in its own task after the first frame (rAF then setTimeout), one chart per task. `build` is read through a ref so refreshes before creation are not lost. Draw-in gate, fade, and sizes untouched. | openPost first task 55 -> 31 ms; toGrowth 42 -> 26 |
| 3 | Forced layouts in the commit | `ViewsChart` / `GrowthChart` no longer measure width in `useLayoutEffect` (width is only read when someone points at the chart; the ResizeObserver reports it after the first layout). `SegmentedControl` skips its first synchronous measure (the ResizeObserver does it; until then the active button paints its own fill, which the component already did for first render). | openPost task 31 -> 18 ms, no forced style/layout in it |
| 4 | Below-the-fold blocks rendered in the first task | `Later` (one rAF) for the Similar/Comments grid and the Gaps list on the post screen; Posts renders the first 12 rows and the rest one frame later. Everything deferred is invisible in the first frames (staggered entrance delays of 120 ms and more, or below the screen). | toPosts2 0-1 frozen |
| 5 | A dozen charts created at once on Home | Chart queue: on-screen charts first, one per frame; below-the-screen charts wait for an idle gap that can hold one and are drawn finished (the draw-in would be over before anyone scrolls there). | reopen with 16 cards: 190 ms task -> none |
| 6 | `toLocaleString` per row title | `formatAbsolute` uses one cached `Intl.DateTimeFormat` (same options, same output). | small (about 2 ms per 24 rows at 4x) |

Tried and rejected (changes the look, measured and checked against screenshots):

- `content-visibility: auto` on the Posts rows: halved layout (24 -> 16 ms) but the paint containment it adds changes
  how the named elements inside the rows are captured: rows 10-11 faded together with their row at 420 ms instead of
  keeping their text at full strength, and content moved 1 px. Screenshot diff vs before: 2 % of the pixels at
  240-420 ms. Reverted.
- Mounting the Home tracked cards progressively: breaks `reopen.spec.ts` (saved list must be complete on first frame)
  and `home-multi-post.spec.ts`. Reverted; the chart queue (fix 5) covers the cost instead.
- Removing `filter: blur(4px)` from `stagger-in` (the plan's prime suspect): measured, it barely moved the
  frozen frames (toPosts2: 12 with the blur, 8 without, while removing the transition names took it to 1). The per-frame cost was the transition layers, not the blur. The
  entrance is untouched.
- `will-change` on the staggered blocks: no change (8 frozen frames).

## Visual comparison

`docs/superpowers/specs/assets/2026-12-11-perf/frames/sbs-<width>-<scheme>-<moment>-<ms>.jpg`: before on the left,
after on the right, for toPosts, openPost, openTrackedPostFromHome, toGrowth, toHome at 80, 240 and 420 ms, phone
(390) and desktop (1440), light and dark (60 images). Stills are taken by pausing and seeking every animation, so
they are exact; canvases are hidden (the chart draws on its own clock) and the first-run style tip is hidden.

Pixel diff over all five times (0/80/160/240/420), before vs after, 100 pairs:

- 80, 160, 240, 420 ms: identical, except (a) the demo data drifted between the two sessions ("+342 in the past 7
  days" became "+339", a 130x14 px region on Home and on Posts-to-Home stills), and (b) one still of toGrowth at 240
  ms in dark and light that differs between two runs of the same build (the harness races a pill transition; two runs
  of the same build disagree with each other, and the other run equals before).
- 0 ms: not comparable. The still is taken as the transition starts and the seek races it (before shows a faint
  ghost of the destination, after shows none); the same pair of runs of one build differs the same way.
- Nothing moved, no colour, no spacing, no easing change. The staggered entrance, the morph (names on the tapped
  row, post header, views figure) and the chart draw-in are the same code.
- Chart draw-in: unchanged code path (`DrawGate`, the 600 ms draw, the 620 ms fade, `redesign-motion` e2e passes). The
  only change is when the chart is created: 1-2 frames after the screen mounts (about 16-33 ms), and for charts
  below the screen, when the device is idle.

## Documented exceptions

For each remaining first frame: what the trace says, what was tried, what would change the look.

Every moment still has one frame of 33-67 ms: the frame in which the destination first appears. A trace of that
frame (JS click, 4x, `trace.mjs`) shows these tasks back to back, each below the 25 ms line but landing inside the same
vsync window:

- `toPosts`: router + start of the view transition 13-15 ms; React render of the page 13 ms; style + layout of the
  new tree 24 ms (UpdateLayoutTree 11, Layout 9, PrePaint 3); then 10 ms of style recalc per frame while the
  transition runs (fine, under a frame). First visit is about 15 ms slower than the second (`toPosts2` is 33): cold code.
- `openPost`: render 16-18 ms, style + layout 16-22 ms, chart creation 12 ms (own task).
- `toGrowth`: render 12 ms, chart creation 21-23 ms (`ECharts.setOption` 20 ms of model, series and mark-line
  work, then 17-23 ms of `brushText` in the paint frame; software canvas on the throttled main thread).
- `toHome`, `toPosts2`: render 13-15 ms and style + layout 15 ms.
- With a Playwright `click()` (mouse down and up in the same instant) the press feedback frame (about 26 ms) and the
  navigation share a frame; the spec therefore holds the press for 90 ms like a real tap.

Fixes tried for these floors and their results:

1. Moving the chart out of the render task (fix 2): worth 12-25 ms, now its own task.
2. Removing forced layouts (fix 3): worth 14 ms.
3. Rendering below-the-fold work later (fix 4): worth 3-8 ms.
4. `content-visibility` (above): worth 8 ms of layout, rejected for changing the look.
5. Splitting Growth's `setOption` into axes first and series second: not tried, the comment in `EChart.tsx` records
   that any `setOption` during the 600 ms clip animation disturbs the draw-in ("slows it"); doing it before the draw
   would change when hairlines and labels appear.
6. Further splitting React's render of one screen needs the screen's blocks mounted in separate commits. On
   Home that breaks the "saved list is complete on the first frame" contract of the reopen tests; on the post screen
   the blocks above the fold are what the morph targets.

What would change the look to go lower: dropping the shared-element morph or the staggered entrance for the first
frame, or drawing charts without the draw-in. Not done.

The spec (`tests/e2e/perf-frames.spec.ts`) fails if a moment goes above the ceilings below (baseline was 133 / 83 /
67 / 50 ms and up to 6 frozen frames): toPosts 67 ms / 2 frames, openPost 84 / 2, toGrowth 51 / 2, toHome 84 / 3,
openTrackedPostFromHome 67 / 2, median of three attempts. The ceilings are the documented floors above, not the 25 ms
target.
