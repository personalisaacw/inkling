# Swipe Navigation (phones) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Follow-the-finger swipe navigation on phones (Home ⇄ Posts ⇄ Growth pager, back-swipe from a post) that delivers every frame on time with per-frame work at the measured floor.

**Architecture:** On phones the Shell renders all three tab pages side by side in viewport-sized clips (never hidden), the active page owning the window scroll; a single controller arbitrates touches once, drives one transform per moving element directly from touch handlers and an rAF spring, and commits the URL after the settle. Inactive pages are frozen during gestures and refreshed at rest through a gesture-aware background queue.

**Tech Stack:** React 19, TanStack Router 1.170, TanStack Query 5.107, Tailwind 4, Vitest (node env for `tests/web`), Playwright (Chromium, CDP touch), Cloudflare Worker demo env.

**Spec:** `docs/superpowers/specs/2026-12-12-swipe-navigation-design.md` (binding). Throwaway reference implementation (read, do not copy blindly): `.claude/worktrees/swipe-nav-spike/src/web/swipe/` on branch `spike/swipe-nav`. Spike baseline numbers: `docs/perf/swipe-baseline-*.log`.

## Global Constraints

- Phones only: `(max-width: 639.98px) and (pointer: coarse)`. Desktop/tablet behaviour and pixels unchanged.
- Tuned values (spec §5), verbatim: EDGE 20px, SLOP 14px, LOCK_RATIO 2, COMMIT 0.5, deceleration r 0.998 (projection ×499 ms), spring response 0.30 s, ζ 1.0 (slow/cancel/pill tap/reduced motion) and 0.85 after a flick (|v| > 0.5 px/ms), rubber c 0.55, back parallax −30%, back dim 0.10 × (1 − progress), back edge shadow ≈ rgba(0,0,0,0.04) ~12px blur.
- A swipe does exactly what the equivalent tap does (same history entry, same landing position).
- Never `display:none`, `<Activity>`, height-0 collapse or visibility toggles on neighbour pages. Animate only `transform` and `opacity`. `will-change: transform` only during a gesture.
- No React state updates per frame; transforms written directly to elements.
- E2E: port 8787 belongs to other sessions. Run `E2E_PORT=8798 npx playwright test …`; perf specs with `PERF=1`. Never stop processes you did not start. A full e2e run rewrites `docs/superpowers/specs/assets/2026-12-09-floating-pill-nav/after/final-blur-stripes.png`; restore it with `git checkout` before committing.
- Commits: run `git config --show-origin --get-all user.email` before the first commit; only `personalisaacw@gmail.com` may be in effect. Author `Isaac Wang <personalisaacw@gmail.com>`. **No Claude attribution** (no Co-Authored-By, no "Generated with Claude Code"). Conventional prefixes (`feat(swipe):`, `test(swipe):`, `perf(swipe):`, `docs(swipe):`).
- After every task: `npm run typecheck`, `npm test`, and the e2e specs listed in the task plus `tests/e2e/swipe-keep.spec.ts` (the Keep regression gate from Task 1).
- UI tasks (5, 6, 7, 10) include the UI-WORKFLOW verify loop: state the expectation, screenshots at 390×844 (touch) and 1440×900, relevant states, console clean.

## Review Focus

1. **Width change / rotation across 640px** (phone rotated, split view): the layout switches between pager and `<Outlet/>` without losing the route, leaving stray transforms, or breaking scroll. → Task 5 test `switches layout across 640px without losing the route`.
2. **Second finger or `touchcancel` mid-swipe**: extra touches are ignored; a cancel springs back to the page it started on, never commits. → Task 6 tests `ignores a second finger` and `touchcancel springs back`.
3. **Interrupting a slide** (pill tap during a settle, swipe during a pill slide, two quick pill taps): ends on exactly one tab, URL matches the visible page, one history entry per tap. → Task 6 test `interrupts and retargets without double navigation`.
4. **Browser back/forward on phones** (history pop after swipes): the visible page follows the URL with the slide; a pop to a post shows the post. → Task 5 test `history back after a swipe shows the previous tab`.
5. **Remembered scroll beyond new content height** (list got shorter, or a page's saved offset exceeds its height): clamps to the bottom, never shows blank space. → Task 5 test `clamps a remembered offset to the page height`.

---

### Task 1: Before screenshots and the Keep regression gate

**Files:**
- Create: `tests/e2e/swipe-keep.spec.ts`
- Create: `docs/superpowers/specs/assets/2026-12-12-swipe-nav/before/` (screenshots)

**Interfaces:** Produces the regression gate every later task runs.

- [ ] **Step 1:** Capture "before" screenshots with a Node script using the repo's `playwright` package (not the Playwright MCP) against `E2E_PORT=8798 npm run demo:ci`: Home, Posts, Growth, a post detail at 390×844 (isMobile, hasTouch, DSF 3) and 1440×900. Save as `before/<screen>-<w>.png`.
- [ ] **Step 2: Write `swipe-keep.spec.ts`** (phone profile unless stated). Tests:
  - `pill hold-drag moves the bubble and navigates` (hold 200ms on Home tab, drag to Growth, release → URL `/growth`).
  - `opening a post from a list row morphs` (row's `th-`/`tt-`/`vv-` names exist on both screens; `document.startViewTransition` called once).
  - `back link returns to the list at the row` (open post from a row scrolled to y≈600, tap "← Posts", row in view).
  - `long-press on the background opens the style gallery`.
  - `chart drag scrubs the readout` (Growth chart: readout text changes during a horizontal drag starting mid-chart).
  - `segmented control thumb drag changes the value`.
  - `pill shrinks after scrolling down 120px and returns on scroll up`.
  - `stagger entrance plays on first load` (the first screen's `.stagger` gets `data-staggered`).
  - Desktop project: `desktop tab click crossfades and resets scroll to top` (1440×900; scroll Posts to 600, click Home then Posts → `scrollY` 0, `startViewTransition` called).
- [ ] **Step 3:** Run `E2E_PORT=8798 npx playwright test tests/e2e/swipe-keep.spec.ts`. Expected: all PASS on unchanged code (green baseline).
- [ ] **Step 4: Commit** `test(swipe): keep-behaviour regression gate and before screenshots`.

### Task 2: Gesture parameters and physics (pure)

**Files:**
- Create: `src/web/swipe/params.ts`, `src/web/swipe/physics.ts`
- Test: `tests/web/swipePhysics.test.ts`

**Interfaces:**
- Produces (`params.ts`): `export const SWIPE = { edge: 20, slop: 14, lockRatio: 2, commit: 0.5, decel: 0.998, response: 0.3, zetaFlick: 0.85, zetaSettle: 1, flickSpeed: 0.5, rubber: 0.55, backParallax: 0.3, backDim: 0.1, pauseMs: 80, sampleWindowMs: 100 } as const; export const PHONE_QUERY = '(max-width: 639.98px) and (pointer: coarse)';`
- Produces (`physics.ts`):
  - `rubber(x: number, c: number, d: number): number`
  - `interface Sample { t: number; x: number }`; `releaseVelocity(samples: Sample[], releaseT: number): number` (px/ms)
  - `project(offset: number, v: number, r?: number): number` → `offset + v * r / (1 - r)`
  - `settleTarget(args: { offset: number; v: number; width: number; index: number; count: number }): number` → target page index (≤ 1 page away, clamped to `[0, count-1]`), commit when `|project| > commit × width`
  - `backCommits(offset: number, v: number, width: number): boolean`
  - `springZeta(v: number, reducedMotion: boolean): number`
  - `springStep(state: { x: number; v: number }, to: number, dt: number, response: number, zeta: number): { x: number; v: number }` (sub-steps ≤ 1/240 s; mass 1, k = (2π/response)², c = 4πζ/response; v in px/s)
  - `springAtRest(x: number, v: number, to: number): boolean` → `|x−to| < 0.5 && |v| < 5`

- [ ] **Step 1: Write failing tests** in `swipePhysics.test.ts`:
  - `rubber(0, .55, 390) === 0`; `rubber(390, .55, 390)` ≈ 138.4 (±0.1); monotonic and `< d`.
  - `releaseVelocity` uses only samples within 100 ms of the last, ≤ 3 samples; returns 0 when `releaseT − last.t > 80`.
  - `project(0, 0.4)` ≈ 199.6; `project(10, 0, .998) === 10`.
  - `settleTarget`: width 390, index 0: offset −234, v 0 → 1; offset −117, v 0 → 0; offset −40, v −0.5 → 1 (flick); index 2, offset −300 → 2 (clamped); offset −800 → never more than 1 page.
  - `backCommits(200, 0, 390)` true; `(150, 0, 390)` false; `(60, 0.4, 390)` true; `(250, -0.5, 390)` false.
  - `springZeta(0.6, false) === 0.85`; `springZeta(0.2, false) === 1`; `springZeta(0.9, true) === 1`.
  - Spring integration: from 0 to 390, v0 0, response 0.3, ζ 1 never exceeds 390 and reaches rest within 1 s of 1/60 steps; with ζ 0.85 and v0 2000 px/s it overshoots by < 5% and rests within 1.2 s; a non-zero v0 changes the first step's x (velocity hand-off).
- [ ] **Step 2:** `npx vitest run tests/web/swipePhysics.test.ts` → FAIL (module missing).
- [ ] **Step 3:** Implement both files (the spike's `physics.ts` is a reference; split integration into the pure `springStep`).
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5: Commit** `feat(swipe): tuned gesture parameters and physics`.

### Task 3: Touch arbitration (pure)

**Files:**
- Create: `src/web/swipe/arbiter.ts`
- Test: `tests/web/swipeArbiter.test.ts`

**Interfaces:**
- Produces:
  - `type Mode = 'tabs' | 'post'`
  - `type StartKind = 'pill' | 'control' | 'content'` (the DOM classifier lives in Task 6; this module stays pure)
  - `type Owner = { kind: 'none' } | { kind: 'pager'; edge: 'left' | 'right' | null } | { kind: 'back'; edge: boolean }`
  - `startOwner(args: { x: number; width: number; mode: Mode; start: StartKind; standalone: boolean; fullBack: boolean }): Owner`
  - `type Lock = 'pending' | 'horizontal' | 'vertical'`
  - `decideLock(args: { dx: number; dy: number; owner: Owner; mode: Mode }): Lock` — pending until `hypot(dx,dy) ≥ 14`; edge owners lock horizontal once past slop in the allowed direction (back edge: dx > 0); otherwise horizontal iff `|dx| ≥ 2|dy|`; on a post, content start with dx < 0 → vertical (no leftward back); never re-decides (caller stores the first non-pending result).

- [ ] **Step 1: Write failing tests:**
  - `pill` → none, anywhere.
  - Standalone, tabs, x 10 on a `control` → pager edge left; x 380 (width 390) → pager edge right; x 200 on control → none; x 200 content → pager edge null.
  - Not standalone (Safari tab): x 10 content → pager edge null (edges unclaimed, content rule applies); x 10 control → none.
  - Post mode standalone: x 10 control → back edge true; x 200 content → back edge false; `fullBack: false` and x 200 → none.
  - `decideLock`: (5,3) pending; (14,7) horizontal; (14,8) vertical; edge back (15, 12) horizontal; edge back (−15, 0) vertical; post content (−20, 0) vertical.
- [ ] **Step 2:** Run `npx vitest run tests/web/swipeArbiter.test.ts` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5: Commit** `feat(swipe): once-per-touch ownership and direction lock`.

### Task 4: Gesture-aware background queue

**Files:**
- Create: `src/web/swipe/queue.ts`
- Test: `tests/web/swipeQueue.test.ts`

**Interfaces:**
- Produces:
  - `type Job = () => void | Promise<void>`
  - `createQueue(opts?: { sliceMs?: number; resumeDelayMs?: number; now?: () => number; yieldFn?: () => Promise<void> }): BackgroundQueue` with defaults `sliceMs: 8`, `resumeDelayMs: 300`, yield via `MessageChannel` (fallback `setTimeout(0)`)
  - `interface BackgroundQueue { add(job: Job, priority?: 'high' | 'low'): void; gestureStart(): void; gestureEnd(): void; idle(): Promise<void>; readonly paused: boolean }`
  - `export const backgroundQueue: BackgroundQueue` (app singleton)
- Behaviour: runs jobs in priority then FIFO order; yields to the event loop whenever the current slice has used ≥ `sliceMs`; `gestureStart` pauses before the next job; `gestureEnd` resumes after `resumeDelayMs`; a job already running is never interrupted (jobs must be small).

- [ ] **Step 1: Write failing tests** (injected `now` and `yieldFn`, fake timers): jobs run in order; high before low; yields after a job pushes elapsed ≥ 8; `gestureStart` stops further jobs; jobs resume only 300 ms after `gestureEnd`; a second `gestureStart` inside the 300 ms keeps it paused; `idle()` resolves when empty.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5: Commit** `feat(swipe): gesture-aware background queue`.

### Task 5: Phone shell: three mounted pages, pill-tap slide, scroll memory

**Files:**
- Create: `src/web/swipe/SwipeShell.tsx`, `src/web/swipe/scrollMemory.ts`, `src/web/swipe/freeze.tsx`, `src/web/swipe/activity.ts`
- Modify: `src/web/routes/root.tsx` (phones render `<SwipeShell/>` for `/`, `/posts`, `/growth`, `/posts/$id`; everything else and desktop keep `<Outlet/>`), `src/web/routes/index.tsx` and `src/web/routes/posts.tsx` (export `HomePage`, `PostsPage`), `src/web/main.tsx` (on phones, tab↔tab navigations use `viewTransition: false, resetScroll: false`; desktop unchanged), `src/web/styles.css`, `src/web/motion.ts` (suppress view-transition names on non-active pages), `src/web/api.ts` (`useNow` and list queries read `activity` to pause re-renders while inactive during gestures)
- Test: `tests/web/scrollMemory.test.ts`, `tests/web/swipeActivity.test.ts`, `tests/e2e/swipe-shell.spec.ts`

**Interfaces:**
- Consumes: `SWIPE`, `PHONE_QUERY`, `springStep`, `springAtRest`, `springZeta` (Task 2); `backgroundQueue` (Task 4).
- Produces:
  - `scrollMemory.ts`: `save(tab: 0|1|2, y: number): void; offsetFor(tab: 0|1|2, pageHeight: number, viewport: number): number` (clamped to `max(0, pageHeight − viewport)`).
  - `activity.ts`: a tiny external store: `getActivity(): { activeTab: 0|1|2|null; gesture: boolean }`, `setActivity(patch)`, `useIsLive(tab: 0|1|2): boolean` (true when it is the active tab, or when no gesture is running).
  - `freeze.tsx`: `<Frozen frozen={boolean}>` — children do not re-render while `frozen` (memo with stable props or a Suspense freeze; builder's choice per spec §10).
  - `SwipeShell` exposes to Task 6 an imperative handle `SwipeHandle { els: { track: HTMLElement; pages: HTMLElement[]; postLayer: HTMLElement | null; underlay: HTMLElement | null; dim: HTMLElement | null; shadow: HTMLElement | null }; activeIndex(): number; slideTo(index: number, v0?: number): void; setTrackX(x: number): void; settleSwap(index: number): void }` via `useSwipeHandle()` context.
- Layout rules: each page in a `100vw` clip with `contain: strict` (or `layout paint style` + explicit size), laid out side by side, all rendered; active page in normal flow for the window scroll; neighbours offset by `translateY(currentScroll − offsetFor(tab))` set **at rest**; role swap after the spring rests (`settleSwap`), target ≤ 8 ms at 4×, try reserving heights in flow first. Pill taps on phones call `slideTo(index)` (ζ 1, response 0.30) and the route changes after rest; the pill bubble is driven by the URL as today.
- Inactive pages: wrapped in `<Frozen frozen={!useIsLive(i)}>`; their data and `useNow` updates at rest are applied via `backgroundQueue.add(..., 'low')`.

- [ ] **Step 1: Unit tests (failing):** `offsetFor` clamps (`save(1, 900)`, height 1200, viewport 844 → 356); unknown tab → 0. `useIsLive` truth table over `{activeTab, gesture}`.
- [ ] **Step 2: E2E tests (failing)** in `swipe-shell.spec.ts` (phone profile):
  - `renders all three tab pages without hiding any` (three page clips present; none has `display:none`, `visibility:hidden` or zero height).
  - `pill tap slides and keeps each tab's scroll` (Posts scrolled to 700 → tap Growth → tap Posts → `scrollY` 700 ±2; no `startViewTransition` call; URL updates after the slide).
  - `only the first screen plays the stagger entrance`.
  - `post row still morphs and back link lands on the row` (re-run of the Keep cases through the shell).
  - `switches layout across 640px without losing the route` (390 → 800 → 390 on `/growth`: route stays, no inline transforms left on desktop).
  - `history back after a pill tap shows the previous tab`.
  - `clamps a remembered offset to the page height`.
  - `inactive pages do not re-render on navigation` (a render counter on HomePage via `window.__renders` behind a test-only flag, or React Profiler in dev: count unchanged when going Posts → Growth).
- [ ] **Step 3:** Run both → FAIL.
- [ ] **Step 4:** Implement.
- [ ] **Step 5:** Run unit, `swipe-shell.spec.ts`, `swipe-keep.spec.ts` (update only the phone-profile assertions the spec changes: pill tap slide, scroll memory; desktop assertions untouched) → PASS.
- [ ] **Step 6:** UI verify loop (expectation: identical screens to "before" at rest on both viewports; pill tap slides) → screenshots `after/shell-*`.
- [ ] **Step 7: Commit** `feat(swipe): phone shell with mounted pages, pill slide and scroll memory`.

### Task 6: Tab pager gestures

**Files:**
- Create: `src/web/swipe/controller.ts`, `src/web/swipe/classify.ts`
- Modify: `src/web/swipe/SwipeShell.tsx` (attach controller), `src/web/components/charts/ViewsChart.tsx`, `src/web/components/charts/GrowthChart.tsx` (`data-swipe-ignore` on the scrub container; the chart must not scrub when the swipe system owns the touch), `src/web/components/SegmentedControl.tsx` (`data-swipe-seg`, selected segment marked)
- Test: `tests/e2e/swipe-tabs.spec.ts`

**Interfaces:**
- Consumes: `startOwner`, `decideLock` (Task 3); physics (Task 2); `SwipeHandle` (Task 5); `backgroundQueue.gestureStart/End` (Task 4); `setActivity` (Task 5).
- Produces: `classify.ts`: `startKind(target: Element): StartKind` (pill = inside `.pill-nav`; control = `[data-swipe-ignore]`, inputs, horizontal scrollers, the **selected** segment of `[data-swipe-seg]`). `controller.ts`: `attachSwipe(handle: SwipeHandle, nav: { toTab(i: number): void; back(): void }, opts: { standalone: () => boolean; reducedMotion: () => boolean }): () => void` (returns detach).
- Rules: document-level `touchstart/move/end/cancel`; one non-passive `touchmove` that calls `preventDefault` only while a horizontal gesture is locked; transform written inside the touch handler; grab-point anchored; `will-change` added at lock, removed at rest; release → `settleTarget` → spring with `springZeta`; interruptible (a touch during a spring catches the current position, the next commit measured from the page actually shown); rubber past ends; second finger ignored; `touchcancel` springs back; click after a committed drag suppressed; `gestureStart` on touchstart, `gestureEnd` at rest. When the swipe system owns an edge start over a chart, the chart's scrub must not run (fix the spike defect: e.g. the chart checks a shared "owned" flag on pointerdown or the controller cancels the chart's pointer).

- [ ] **Step 1: E2E tests (failing)**, CDP `Input.dispatchTouchEvent`, one move per 16.7 ms:
  - `slow 60% left drag on Home commits to Posts`; `30% drag springs back`; `short fast flick commits`; `cannot page past Growth (rubber band, springs back)`.
  - `vertical drag scrolls and never pages`; `diagonal 1.5:1 drag scrolls` (lock ratio 2).
  - `13px move does nothing, 15px horizontal starts the drag` (slop 14).
  - `drag mid-chart scrubs and does not page`; `drag from the 20px edge over a chart pages and does not scrub`.
  - `drag starting on the selected segment moves the thumb; starting on an unselected segment pages`.
  - `pill area never starts a page swipe`.
  - `ignores a second finger`; `touchcancel springs back`.
  - `interrupts and retargets without double navigation` (flick, touch again mid-settle and drag back; also two quick pill taps).
  - `history entry per committed swipe equals a pill tap` (`history.length` +1).
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run `swipe-tabs`, `swipe-shell`, `swipe-keep` → PASS.
- [ ] **Step 5:** UI verify loop: mid-drag screenshots at 390×844 (two pages side by side, header static); console clean.
- [ ] **Step 6: Commit** `feat(swipe): follow-the-finger tab pager`.

### Task 7: Back-swipe on post detail

**Files:**
- Modify: `src/web/swipe/controller.ts`, `src/web/swipe/SwipeShell.tsx` (post layer above the Posts underlay; dim and shadow as their own composited layers animated by `opacity`; Home/Growth parked without layers), `src/web/styles.css`
- Test: `tests/e2e/swipe-back.spec.ts`

**Interfaces:** Consumes Tasks 2–6. `nav.back()` performs exactly what the "← Posts" link does.
- Rules: post moves with the finger; underlay translateX from −30% to 0 with progress; dim opacity `0.10 × (1 − p)`; shadow fixed on the post's left edge; commit via `backCommits`; leftward on a post rubber-bands; in standalone mode a non-passive `touchstart` within 20px of the left edge calls `preventDefault`; in a Safari tab the edges are not claimed (Task 3 rules); cold deep link: if the Posts underlay is not ready, show the Posts skeleton underneath.

- [ ] **Step 1: E2E tests (failing):** `edge swipe right commits to /posts at the remembered row`; `full-width swipe right from content commits`; `short back drag cancels`; `leftward drag on a post rubber-bands`; `mid-swipe shows the list at −30% parallax with dim` (assert computed transforms/opacity at ~50% progress); `back-swipe history equals tapping ← Posts`; `cold deep link back-swipe shows the skeleton underlay then the list`; `standalone left-edge touchstart is default-prevented; Safari tab is not` (emulate standalone by stubbing `matchMedia('(display-mode: standalone)')`); `reduced motion settles without overshoot`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run `swipe-back`, `swipe-tabs`, `swipe-shell`, `swipe-keep` → PASS.
- [ ] **Step 5:** UI verify loop: back-swipe at ~50% screenshot (compare with the spike's `back-50pct.png`); console clean.
- [ ] **Step 6: Commit** `feat(swipe): interactive back-swipe from post detail`.

### Task 8: Staged background warm-up

**Files:**
- Create: `src/web/swipe/warmup.ts`
- Modify: `src/web/swipe/SwipeShell.tsx`, `src/web/growth/prefetchGrowth.ts` (reuse), `src/web/routes/growth.tsx` (chunk preload hook)
- Test: `tests/web/warmup.test.ts`, extend `tests/e2e/swipe-tabs.spec.ts`

**Interfaces:**
- Consumes: `backgroundQueue` (Task 4), `SwipeHandle` (Task 5).
- Produces: `planWarmup(args: { activeTab: 0|1|2; mode: Mode; growthChunkLoaded: boolean; growthDataCached: boolean; postsReady: boolean }): WarmStep[]` with `type WarmStep = 'growth-chunk' | 'growth-data' | 'growth-tree' | 'growth-chart' | 'posts-underlay'` (one `growth-chart` per chart), and `startWarmup(handle): void` which enqueues each step as its own low-priority job.

- [ ] **Step 1: Unit tests (failing):** on Home cold: `['growth-chunk','growth-data','growth-tree','growth-chart','growth-chart']` (chart count from the Growth page; assert the order and one job per chart); chunk already loaded → starts at data; on a cold post deep link: `['posts-underlay', …]` first.
- [ ] **Step 2: E2E (failing):** `a swipe during warm-up drops no frames and finishes warm-up after` (start a drag 50 ms after first paint, rAF intervals all ≤ 16.8 ms at 1×; Growth fully rendered after settle+300 ms).
- [ ] **Step 3:** Run → FAIL. **Step 4:** Implement. **Step 5:** Run → PASS (+ `swipe-keep`).
- [ ] **Step 6: Commit** `feat(swipe): staged neighbour warm-up through the queue`.

### Task 9: Performance proof (@perf) and optimisation to the floor

**Files:**
- Create: `tests/e2e/perf-swipe.spec.ts`, `tests/e2e/helpers/swipeTrace.ts`, `src/web/swipe/meter.ts` (debug frame meter, enabled by `?swipe-meter=1`, persisted in localStorage `swipe-meter`), `docs/perf/swipe-results.md`
- Modify: any swipe file needed to hit the targets

**Interfaces:** Consumes everything. The trace helper ports the spike baseline method (`docs/perf/swipe-baseline-*.log`; original scripts in `docs/perf/swipe-baseline-scripts/` (`lib.mjs`, `run.mjs`, `analyze.mjs`, `idle.mjs`, `layers.mjs`; paths inside point at the old scratchpad and need adjusting)): phone profile, CDP CPU throttle, Chrome trace categories `devtools.timeline`, `disabled-by-default-devtools.timeline.frame`, rAF interval log, LayerTree snapshot.

- [ ] **Step 1: Write `perf-swipe.spec.ts` (@perf)** with the spec §8 assertions at 4× and 6×, 5 attempts, medians, for: slow tab commit, flick toward Growth, cancel, back commit, back cancel, swipe during warm-up:
  - zero rAF intervals > 16.7 ms (one 60 Hz step; tolerate timer jitter to 16.9) from touchstart to settle+300 ms;
  - **floor calibration**: the same gesture on a test page (`/?swipe-floor=1`, test-only) that moves identical empty clips; first-frame and last-moving-frame main-thread ms ≤ floor + 1;
  - role-swap frame ≤ 8 ms target (report), < 16.7 ms hard;
  - from touchstart to settle end: zero `Layout`, zero page-content `Paint`, no `UpdateLayoutTree` touching > 10 elements, zero React commits;
  - touchmove → frame showing it ≤ 1 frame;
  - idle 10 s on each tab at 4×: no task > 8 ms;
  - layer memory mid-swipe reported (target < 50 MB);
  - hitch time ratio 0 ms/s.
- [ ] **Step 2:** Run `PERF=1 E2E_PORT=8798 npx playwright test tests/e2e/perf-swipe.spec.ts`; record failures.
- [ ] **Step 3:** Optimise until it passes, one change per commit, re-running the spec and the full gesture suite after each. Where a target cannot be met, keep the trace, document what was tried and why the remaining cost is outside our control.
- [ ] **Step 4:** Write `docs/perf/swipe-results.md`: baseline vs final per scenario and throttle (the ×-factor for first and landing frames), floor values, exceptions with trace evidence.
- [ ] **Step 5:** Run three times on an idle machine; all PASS (timing spec).
- [ ] **Step 6: Commit** `perf(swipe): ceiling proof and results`.

### Task 10: Low Power Mode settle experiment, DESIGN.md, final UI pass

**Files:**
- Create: `src/web/swipe/settleKeyframes.ts`, `tests/web/settleKeyframes.test.ts`
- Modify: `src/web/swipe/controller.ts` (behind `SETTLE_ENGINE: 'raf' | 'waapi'` constant), `DESIGN.md` (Motion table rows: tab pager swipe and pill-tap slide; back-swipe parallax −30%, dim 0.10, edge shadow; spring response 0.30, ζ 1 / 0.85, velocity hand-off; reduced motion: no overshoot), `docs/NEEDS-LIVE-TESTING.md` (device checks)
- Screenshots: `docs/superpowers/specs/assets/2026-12-12-swipe-nav/after/`

**Interfaces:** `settleKeyframes(args: { from: number; to: number; v0: number; response: number; zeta: number; fps?: number }): { keyframes: Keyframe[]; durationMs: number }` — samples `springStep` at 60 fps into `transform: translate3d(xpx,0,0)` keyframes with `easing: 'linear'` per segment omitted (no `linear()` function, which WebKit caps at 30 fps in Low Power Mode).

- [ ] **Step 1: Unit tests (failing):** keyframes start at `from`, end at `to`, monotonic for ζ 1, duration equals the rest time from Task 2's integration ±1 frame, first-segment slope matches `v0`.
- [ ] **Step 2:** Implement; wire `waapi` settle (Web Animations on the same element; cancel and read the current transform on interrupt).
- [ ] **Step 3:** Run `perf-swipe` with each engine; keep `waapi` only if every assertion holds and the main-thread settle cost is ≤ the rAF engine; otherwise set `raf` and record why in `docs/perf/swipe-results.md`.
- [ ] **Step 4:** Add the device checks to `docs/NEEDS-LIVE-TESTING.md`: Low Power Mode settle smoothness, status-bar tap-to-top on each tab, standalone edge back vs Safari's, meter `?swipe-meter=1` hitch ms/s.
- [ ] **Step 5:** Update DESIGN.md Motion rows. Final UI verify loop: after screenshots at 390×844 and 1440×900 for every tab and a post (desktop must match "before" pixel-for-pixel; report the diff), mid-swipe and mid-back screenshots, reduced motion, console clean.
- [ ] **Step 6:** Full suite: `npm run typecheck && npm test && E2E_PORT=8798 npx playwright test` → all PASS.
- [ ] **Step 7: Commit** `feat(swipe): settle engine decision, design rows and final pass`.

## Parallelism

Independent: Tasks 1, 2, 3, 4 (run in parallel). Task 5 needs 2 and 4. Task 6 needs 3 and 5. Task 7 needs 6. Task 8 needs 4 and 5 (can run alongside 6/7 if it only touches `warmup.ts`, `growth.tsx` and a narrow hook in `SwipeShell.tsx`; otherwise after 7). Task 9 needs 1–8. Task 10 needs 9.

## Later (not in this branch)

From the spec §11: IndexedDB query persister; preload + `decode()` neighbour images; incremental boot; on-device hitch/INP telemetry; SVG renderer for small charts; swipes on `/goal`. Add anything new found during the build here.
