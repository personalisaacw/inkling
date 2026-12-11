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
| 4 | Below-the-fold blocks rendered in the first task | `Later` (one rAF) for the Similar/Comments grid and the Gaps list on the post screen; Posts renders the first 12 rows (plus the row the user came back from, so the back morph still has its target) and the rest one frame later. Everything deferred is invisible in the first frames (staggered entrance delays of 120 ms and more, or below the screen). | toPosts2 0-1 frozen |
| 5 | A dozen charts created at once on Home | Chart queue: on-screen charts first, one per frame; below-the-screen charts wait for an idle gap that can hold one and are drawn finished (the draw-in would be over before anyone scrolls there). A scroll listener and a 400 ms idle timeout start a waiting chart as soon as it is on screen, so none stays blank (`src/web/charts/chartQueue.ts`, `tests/web/chartQueue.test.ts`). | reopen with 16 cards: 190 ms task -> none |
| 6 | `toLocaleString` per row title | `formatAbsolute` uses one cached `Intl.DateTimeFormat` (same options, same output). | small (about 2 ms per 24 rows at 4x) |

Tried and rejected (changes the look, measured and checked against screenshots):

- `content-visibility: auto` on the Posts rows: halved layout (24 -> 16 ms) but the paint containment it adds changes
  how the named elements inside the rows are captured: rows 10-11 faded together with their row at 420 ms instead of
  keeping their text at full strength, and content moved 1 px. Pixel diff of the same build with and without the rule
  (desktop light, toPosts; two runs of the build without the rule are identical, 0 pixels): 3.3 % of the pixels differ at
  80 ms, 5.6 % at 160, 3.6 % at 240 and 2.3 % at 420. Pictures: `content-visibility-diff-160.jpg` and
  `content-visibility-diff-420.jpg` in `docs/superpowers/specs/assets/2026-12-11-perf/` (the parent of `frames/`; without | with | difference). Reverted.
- Mounting the Home tracked cards progressively: breaks `reopen.spec.ts` (saved list must be complete on first frame)
  and `home-multi-post.spec.ts`. Reverted; the chart queue (fix 5) covers the cost instead.
- Removing `filter: blur(4px)` from `stagger-in` (the plan's prime suspect): measured, it barely moved the
  frozen frames (toPosts2: 12 with the blur, 8 without, while removing the transition names took it to 1). The per-frame cost was the transition layers, not the blur. The
  entrance is untouched.
- `will-change` on the staggered blocks: no change (8 frozen frames).

## Visual comparison

All under `docs/superpowers/specs/assets/2026-12-11-perf/frames/`. Before on the left, after on the right (the red bar
between). Stills are taken by pausing and seeking every animation, so they are exact. The simulated posts in the demo
database are random, so titles in the list differ between the two sessions; layout, colour, spacing and timing do not.

- `sbs-<width>-<scheme>-<moment>-<ms>.jpg`: toPosts, openPost, openTrackedPostFromHome, toGrowth, toHome and
  backToPosts (back from a row below the 12th, the F3 case) at 0, 80, 160, 240 and 420 ms, phone (390) and desktop
  (1440), light and dark (120 images). Charts are hidden here (their draw-in runs on its own clock) and the first-run
  style tip is hidden.
- `charts-<width>-light-<moment>-<ms>.jpg`: the same moments with the charts visible (60 images): the growth chart
  draw-in at 160 ms (line half drawn, markers in place, same in both), the post chart, Home cards.
- The segmented control's indicator on Growth (Week / Month / 3 months / All): present in the first rendered frame in
  both builds (`sbs-390-light-toGrowth-080/160/240.jpg`: the dark Month pill sits in the same place). It is the one
  place where `SegmentedControl` skips its synchronous first measure; the active button paints its own fill until the
  observer reports, so there is no frame without the pill.
- `sbs-390-light-backToPosts-*`: the morph back to the list. The row that was open is named in the first commit
  (F3), so it flies back to its place in both builds.

Chart start, phone 4x, three runs each (`scripts/perf/chart-start.mjs`, ms from the tap to the canvas; coverage is how
much of the chart's width is inked every 100 ms):

| Chart | Before | After |
|---|---|---|
| Growth chart (on screen) | canvas at once; coverage 95 95 50 68 78 88 90 93 (draw-in) | canvas 3-13 ms later; coverage 95 95 25 60 75 85 90 93 (the same climb) |
| Post chart, below the fold on a phone (top at 964 px of 844) | canvas 280-330 ms after the tap | canvas about 800-1000 ms after the tap (waits for idle time or its 400 ms timeout) |
| Post chart, scrolled on screen 150 ms after the tap | canvas 3-7 ms after the scroll | canvas 17-26 ms after the scroll (one frame: the scroll listener starts it at once) |
| Home, last tracked card scrolled to on reopen | finished at once | finished at once |

The post chart is below the screen on a phone, so its later creation is not seen: the moment it scrolls on screen the
queue creates it on the next frame. This is why the queue has a scroll listener and an idle timeout (F4). Before that
fix a chart scrolled to within the first second could stay blank until the device went idle.

Pixel diff over all five times, before vs after (`frames-diff.mjs`): 80, 160, 240, 420 ms identical apart from list
titles and counters that drifted between sessions (random simulated posts, "+342 in the past 7 days" becoming "+339").
0 ms: the still is taken as the transition starts, so the harness raced it; now it seeks, waits two frames, seeks again
and screenshots at once, which gives the same first state in both builds. Nothing moved, no colour, no spacing, no
easing change. The staggered entrance, the morph and the chart draw-in are the same code. The only change is when the
chart is created: 1-2 frames after the screen mounts (about 16-33 ms), and for charts below the screen, when the device
is idle.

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
5. Splitting Growth's `setOption` (axes and labels in the first task, series in the next): measured with the spec's own
   harness, median of 3 attempts: toGrowth 33 / 1 (attempts 67/33/33), the same as without; toHome got worse (50 / 3
   against 67 / 2). No gain, and it would change when axes and series appear. Not shipped.
6. Creating charts only after the transition is over (`data-vt` cleared): toPosts 33 / 1 (from 50), toHome 67 / 1, but
   toGrowth and openPost unchanged, and every chart starts at least 420 ms later than now. That changes the draw-in
   start (look change). Not shipped. Splitting plus waiting together was worse (openPost 67).
7. Charts are not the floor: with the charts removed entirely (NOCHART trace) toGrowth's worst frame is still 33 ms.
   The JS-click trace shows each task under 25 ms (router 13-15, render 13-18, style + layout 15-24) landing in the
   same vsync window.
8. Keeping the destination mounted (probes, not shipped; only Growth and Posts were measured, no other route). The
   earlier argument that style and layout cannot be done ahead was wrong for a mount that is hidden but laid out
   (`visibility: hidden`, absolutely positioned: it still gets style and layout; only `display: none` /
   `content-visibility: hidden` skip them). Probe: the screen is rendered in the root 800 ms after load, hidden that way,
   and shown when the path matches (the route itself renders nothing). Spec harness (`PERF=1`), median of 5, two runs each.
   - Growth (`toGrowth`): `33 ms / 1 frozen frame` both runs (attempts 33/33/33/33/33); unprobed `33 / 1` (50/33/33/33/33).
     No gain (that probe's view transition was not checked for being aborted; Growth has no named elements to collide).
   - Posts, first probe (CORRECTION): `toPosts` 17 ms / 0 and `toPosts2` 17 / 0, and the still looked different. That probe
     was invalid: the hidden list kept its `view-transition-name`s, and `visibility: hidden` elements still count for name
     collisions, so the browser aborted the view transition (`InvalidStateError: Snapshot capture failed`). With no view
     transition there is no transition work, which is why the frame went away. Not a valid result.
   - Posts, valid probe (patch: `.superpowers/sdd/2026-12-11-open-and-navigation-speed/keep-mounted-posts.patch`, not
     shipped): the list is mounted once in the root, hidden (`visibility: hidden`, `height: 0; overflow: hidden`, absolute,
     `inert`, names stripped by CSS while hidden), and when shown it replays the stagger (clears `data-staggered`, restarts
     each row's animation, sets `data-vt-arrival` inside a view transition). The route renders a slot that shows it from a
     layout effect, so the swap happens inside the view transition's update. The tapped-row morph works both ways (names
     of rows past the 12th are cleared on the next tap). Spec harness, `PERF=1`, median of 5, two runs each, same session:
     - probed `toPosts` 50 ms / 1 (67/50/50/50/50) and 50 / 1 (67/33/33/50/50); `toPosts2` 50 / 1 (all 50) and 50 / 1 (50/50/33/50/50)
     - unprobed `toPosts` 50 / 1 (83/33/50/50/50) and 50 / 1 (50/33/33/50/50); `toPosts2` 33 / 1 (33/33/50/33/33) and 33 / 1 (50/33/50/33/33)
     So with the look kept, the frozen frame stays (toPosts2 is, if anything, one step worse). Rendering the list was never
     the cost: the first frame is the view-transition capture and swap.
   - Stills, base vs probe, light, `keep-mounted/keepmounted-<width>-light-<moment>-<ms>.jpg` (toPosts and backToPosts, five
     times each; shipped on the left, probe on the right): phone identical at all 10 stills (0 pixels differ). Desktop:
     80-420 ms identical apart from at most 0.02 % of pixels at 80/160 ms of toPosts; at 0 ms a faint ghost of the new list's
     header row shows through (2.1 % of pixels in toPosts, 1.5 % in backToPosts) plus live-data drift.
   - Cost of the kept list (phone, Home open, from a script, not the spec): +975 DOM nodes (811 to 1786), 29 more hidden post
     links in the document (35 against 6), JS heap 8.4 MB to 9.4 MB. Not focusable (the tab order still has the same 6 post
     links, the wrapper is `inert`). It stays subscribed to `['posts']` (shared with Home, so no extra requests: 0 in 35 s in
     both builds) and re-renders its 24 rows on every data change and on the 15 s `useNow` tick while hidden. Scroll position
     behaves as today (back from a post and a tab switch both land at 0 in both builds). Size of the change: 2 files (`root.tsx`,
     `posts.tsx`), about 50 added lines, plus the hand-written replay of the entrance, which has to track `styles.css`.
   - Verdict: not worth it. It keeps the look but not the saved frame, and adds a hidden screen's cost.
9. Further splitting React's render of one screen needs the screen's blocks mounted in separate commits. On Home that
   breaks the "saved list is complete on the first frame" contract of the reopen tests (tried; `reopen.spec.ts:36`,
   `home-multi-post.spec.ts:31`, `redesign-spotlight.spec.ts:58` failed; reverted); on the post screen the blocks
   above the fold are what the morph targets.

What would change the look to go lower: dropping the shared-element morph or the staggered entrance for the first
frame, or drawing charts without the draw-in. Not done.

The spec (`tests/e2e/perf-frames.spec.ts`) fails if a moment goes above the ceilings below. They come from the spec's
own printed numbers (median of 5 attempts, three runs each), strictly below the old code and one step above the new:

| Moment | Old code (dc36daf) worst ms / frozen | New code | Ceiling |
|---|---|---|---|
| toPosts | 50-67 / 7-8 | 33-50 / 1 | frozen <= 3 |
| openPost | 100 / 1 | 50-67 / 1 | worst <= 84 |
| toGrowth | 50 / 1 | 33 / 1 | worst <= 33 |
| toHome | 117 / 2-3 | 50-67 / 2-3 | worst <= 84 |
| openTrackedPostFromHome | 50 / 1 | 33-50 / 1 | none (cannot be told apart) |

It is tagged `@perf` and skipped by the default e2e run; opt in with `PERF=1 E2E_PORT=8799 npx playwright test tests/e2e/perf-frames.spec.ts`. It is timing-based; rerun before
trusting a failure on a busy machine. Run against dc36daf (temporary worktree) it failed 4 of 5 in all three runs.
