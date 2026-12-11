# Open and Navigation Speed Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make opening, reopening, tab switches and opening posts in Inkling reach their physical ceilings (or prove why not), with no visible change.

**Architecture:** Client: persisted query cache for instant reopen, early API fetches from `index.html`, Growth lazy-loaded so ECharts leaves the Home bundle, intent/idle preloading (tabs, tracked posts), frozen-frame removal driven by profiles. Server: drop an unused 98 KB field, collapse Growth's sequential D1 round trips, read only the follower hours needed. A committed measurement script proves every number.

**Tech Stack:** React 19, TanStack Router 1 / Query 5, Vite 8 + vite-plugin-pwa, Tailwind 4, ECharts 6, Hono on Cloudflare Workers + D1, Vitest (node + workers pools), Playwright.

**Spec:** `docs/superpowers/specs/2026-12-11-open-and-navigation-speed-design.md` (read it before any task).

## Global Constraints

- Nothing may look different at normal speed: layout, colour, type, motion choreography, the view-transition morph into a post, the staggered entrance, the chart draw-in. DESIGN.md tokens only; no new values.
- No functionality change. Old numbers may show on reopen but must refresh by themselves on the existing intervals (`LIST` in `src/web/api.ts`: 60 s stale, backstop poll, refetch on focus).
- Expired session: saved numbers are discarded and today's sign-in screen shows. Offline/failing reopen: saved numbers stay and keep retrying. Saved data older than 24 h is never restored.
- Frozen frame = a frame longer than 25 ms on the phone profile. Every one must be fixed unless the fix vastly changes the look; any that remains needs proof (profile naming the work, fixes tried, screenshots/recordings showing the look change). "Probably can't" is not accepted.
- Tracked-post prefetch: only `trackedPosts()` results, newest first, at most 5; never the whole list; no extra background polling.
- Measure only against the local seeded demo, never the live site.
- Commits: author `Isaac Wang <personalisaacw@gmail.com>` (check `git config --get user.email` before the first commit). No Claude attribution, no `Co-Authored-By`, no "Generated with" lines.
- E2E: `E2E_PORT=8799 npx playwright test …` (8787 and 8798 are taken by other sessions). Only one e2e run at a time in this worktree (they share `dist/` and `.wrangler/`). After e2e, undo any rewrite of `docs/superpowers/specs/assets/2026-12-09-floating-pill-nav/after/final-blur-stripes.png` with `git checkout -- <path>`.
- Full suite before each commit that touches app code: `npx vitest run` and `npm run typecheck`; regression e2e at the end of each client task: `E2E_PORT=8799 npx playwright test`.

## Review Focus

1. **Reopen after a deploy that changed a response shape:** old saved data must not render; app behaves like a cold open. Test in Task 9 (`build id mismatch restores nothing`).
2. **Session expired while the app was closed:** reopen must end on the sign-in screen, not old numbers. Test in Task 9 (e2e `expired session discards saved data`).
3. **Storage unavailable or full** (Safari private mode, quota exceeded, corrupt JSON): app works exactly as today, no thrown error. Test in Task 9 (`storage that throws or holds garbage is ignored`).
4. **Signed out or server error while early fetches are in flight:** same screens as today (sign-in / "Can't load"). Test in Task 10 (`early response is classified like a normal one`).
5. **Many posts tracking at once** (e.g. 12 posted in a burst): only the newest 5 are prefetched. Test in Task 8 (`prefetch caps at 5 newest tracked`).

---

### Task 1: Measurement harness and "before" baseline

**Files:**
- Modify: `scripts/perf/measure.mjs` (draft already committed)
- Create: `docs/perf/README.md`, `docs/perf/before.json`, `docs/superpowers/specs/assets/2026-12-11-perf/before/*.png`

**Interfaces:**
- Produces: `node scripts/perf/measure.mjs <baseURL> <label> [--out file.json]`, env `RUNS` (default 5). Output JSON keys: `phone-cold`, `phone-warm`, `desktop-cold`, `desktop-warm` (each `{usable, bytes, fcp, lcp, tbt, longest}` medians) and `phone-interactions`, `desktop-interactions` (each moment `{ms, frames, janky, worst, tbt, loaf}`), moments: `toPosts`, `openPost`, `toGrowth`, `toHome`, `toPosts2`, `openTrackedPostFromHome`, `scrollPosts`. `loaf` = top 3 long-animation-frame entries (`duration`, and script `sourceURL`/`sourceFunctionName`/`invoker` of the longest script) captured with `PerformanceObserver({type:'long-animation-frame'})`.

- [ ] **Step 1:** Replace the absolute Playwright import with `import { chromium } from '@playwright/test'`; add `--out`; add the `openTrackedPostFromHome` moment (fresh context, Home loaded and idle 2 s, tap the first `a[href^="/posts/"]` inside the tracking list, ready = `main canvas`); add the `loaf` capture; median over `RUNS` for interactions too (run the interaction sequence `RUNS` times, median per field).
- [ ] **Step 2:** Start the demo at the base commit: `git worktree add ../perf-baseline babed07`, symlink `node_modules`, `E2E_PORT=8799 npm run demo:ci` there. Run `RUNS=5 node scripts/perf/measure.mjs http://localhost:8799 before --out docs/perf/before.json`. Expected: JSON written with every key above, no thrown errors.
- [ ] **Step 3:** In the same baseline server, take before screenshots with a small Playwright script: Home, Posts, the tracked post, Growth (Month), at 1440×900 and 390×844, light and dark (`emulateMedia({colorScheme})`), plus Home at 150 ms after navigation start (mid-entrance) at 390×844. Save to `…/2026-12-11-perf/before/<screen>-<w>-<scheme>.png`. Stop the baseline server; remove the baseline worktree.
- [ ] **Step 4:** Write `docs/perf/README.md`: how to run the demo and the script, profile definitions (copy from the spec), what each metric means, "never against the live site".
- [ ] **Step 5:** Commit `perf: measurement harness and before baseline`.

### Task 2: Drop the unused follower series from `/api/account/overview`

**Files:** Modify `src/worker/api.ts:378-415`, `src/worker/db.ts` (`OVERVIEW_FOLLOWERS_SQL`, remove if unused), `src/shared/api-types.ts` (`AccountOverview.followers`), `tests/worker/api.test.ts:310-370`, `tests/worker/query-plans.test.ts` if it references the SQL.

**Interfaces:** Produces `AccountOverview` without `followers`. Nothing in `src/web` reads it (verify with `grep -rn "followers" src/web` against overview usage before deleting; also grep `scripts/`).

- [ ] **Step 1:** Update `tests/worker/api.test.ts` "account overview": assert `Object.keys(o)` does not contain `followers`, keep the `recentViews`/`latestFollowers`/`mediaCount` assertions; empty-account expectation becomes `{ username: null, latestFollowers: null, mediaCount: null, recentViews: null }`.
- [ ] **Step 2:** Run `npx vitest run tests/worker/api.test.ts` → FAIL on the new assertions.
- [ ] **Step 3:** Remove the query and the field.
- [ ] **Step 4:** `npx vitest run && npm run typecheck` → PASS.
- [ ] **Step 5:** Commit `perf(api): stop sending the unused 30-day follower series on overview`.

### Task 3: Growth endpoint in at most 2 D1 round trips

**Files:** Modify `src/worker/growth.ts` (`loadGrowth`), `src/worker/db.ts` if SQL needs an account subquery form. Test: `tests/worker/growth-roundtrips.test.ts` (new).

**Interfaces:** `loadGrowth(db, range, tzParam, now): Promise<GrowthResponse>` unchanged.

- [ ] **Step 1:** Write `growth-roundtrips.test.ts`: wrap the D1 binding in a counting proxy that counts awaited calls to `.first()`, `.all()`, `.run()`, `.raw()` and `db.batch()` (each counts 1); seed an account with 40 days of hours and 3 posts (reuse helpers from `tests/worker/growth-api.test.ts`); assert `count <= 2` for each range and that the response `toEqual` the response from the unwrapped, pre-change code path (snapshot the expected response once from the current implementation in the test via a fixed `now`).
- [ ] **Step 2:** Run it → FAIL (today: 6 calls in 5 sequential steps).
- [ ] **Step 3:** Round trip 1: one `db.batch` with account row, first-follower-hour, first-recorded-hour, follower hours and growth posts, using `(SELECT id FROM account ORDER BY id LIMIT 1)` in place of the bound account id and binding the post lower bound conservatively (`firstPointAt` is unknown up front: bind `now - RANGE_DAYS[requested]*DAY - 60 min`, or 0 for `all`, then filter in JS to `startAt - 60 min` once resolved; if `resolved` differs from `requested` and needs older posts, issue the posts query in round trip 2 together with the snapshot batch). Round trip 2: the snapshot batch (unchanged statements).
- [ ] **Step 4:** `npx vitest run tests/worker` → all PASS, including the unchanged `growth*.test.ts`.
- [ ] **Step 5:** Commit `perf(growth): two D1 round trips instead of five`.

### Task 4: Read only the follower hours Growth needs (docs fix #10)

**Files:** Modify `src/worker/growth.ts`, `src/worker/db.ts` (`FOLLOWER_HOURS_SQL` + new candidate SQL). Test: `tests/worker/growth-hours-window.test.ts` (new).

**Interfaces:** New pure helper in `src/shared/growth.ts`: `utcOffsetsBetween(tz: string, from: number, to: number): { offsets: number[]; transitions: number[] }` (distinct UTC offsets in ms, and instants where the offset changes). `loadGrowth` signature unchanged.

Why it isn't a simple window: `compareToUsual` takes a median over every earlier window back to `firstPointAt`, and `dailyPoints`/`dayRows`/`bucketPoints('all')` need one value per local date across all history. So read (a) every hour in `[min(startAt, now - 7d) - 1 day, now]` (hourly week chart, `change7d`, latest), and (b) for older history only the per-day candidates `dailyPoints` can pick: for each offset `o` in `offsets`, the max `hour` per `(floor((hour + o) / DAY_MS), source)`, plus every hour within 26 h of each `transition`. Then run the unchanged JS pipeline on the union (deduplicated by hour).

- [ ] **Step 1:** Write `growth-hours-window.test.ts`:
  - `equivalence`: for tz in `['America/Toronto','Australia/Lord_Howe','America/Havana','Asia/Kolkata','UTC']`, seeded random histories (400 days, random gaps, ~10% rebuilt rows, both sources in some hours' days), every range: response with narrowing `toEqual` response computed from the full hour list (call the pure functions directly on all rows for the expected value).
  - `reads fewer rows`: with 400 days of hours, the number of follower_hour rows returned to the worker (count `results.length` via the proxy from Task 3) for `range=week` is under 24 × 9 + 2 × 400 + 2 × 26 × transitions.
  - `utcOffsetsBetween`: Toronto over 2027 → offsets `[-5h,-4h]` (any order), 2 transitions; Kolkata → one offset, no transitions.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement `utcOffsetsBetween` (sample hourly offsets via a cached `Intl.DateTimeFormat` with `timeZoneName:'longOffset'`; binary-search exact transition hours) and the candidate SQL (window function or `GROUP BY` with `MAX(hour)`, offsets passed as binds; one statement per offset, all inside Task 3's batch).
- [ ] **Step 4:** `npx vitest run tests/worker tests/shared` → PASS, including Task 3's round-trip test.
- [ ] **Step 5:** Commit `perf(growth): read only the follower hours the response needs`.

### Task 5: One date formatter per time zone in the Growth chart (docs fix #8)

**Files:** Modify `src/web/charts/growthOption.ts:15-17,102`. Test: `tests/web/growthOption.test.ts`.

**Interfaces:** Internal `formatterFor(kind: 'day' | 'hour', tz: string): Intl.DateTimeFormat`, same approach as `formatterFor` in `src/worker/goal.ts`.

- [ ] **Step 1:** Add test `creates one formatter per zone and kind`: `vi.spyOn(Intl, 'DateTimeFormat')`, build the All-range option for 300 points twice in `America/Toronto` → constructor called ≤ 2 times in total. Existing option tests unchanged.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement the cache. **Step 4:** `npx vitest run tests/web/growthOption.test.ts` → PASS.
- [ ] **Step 5:** Commit `perf(chart): reuse date formatters per time zone`.

### Task 6: Growth asks for the right range first (docs fix #9)

**Files:** Modify `src/web/growth/GrowthPage.tsx:22-28,62`. Create `src/web/growth/initialRange.ts`. Test: `tests/web/initialRange.test.ts`, `tests/e2e/growth.spec.ts`.

**Interfaces:** `initialRange(stored: string | null, cachedEnabled: GrowthRange[] | undefined): GrowthRange` — if `cachedEnabled` (from `queryClient.getQueryData(['growth','week'])?.enabledRanges`, which Home already loads) is known, return `defaultRange(cachedEnabled, stored)`; otherwise return the stored value if it is a valid `GrowthRange`, else `'week'`.

- [ ] **Step 1:** Unit tests: `('month', ['week','month'])→'month'`; `(null, ['week','month'])→'month'`; `('3months', ['week','month'])→'month'`; `('month', undefined)→'month'`; `(null, undefined)→'week'`; `('junk', undefined)→'week'`. E2E: with `localStorage` range = month and Home visited first, opening Growth sends exactly one `/api/growth?range=month` and no `range=week` after the click (check the storage key name in `GrowthPage.tsx`).
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement and use in `useState` initialiser. **Step 4:** unit + `E2E_PORT=8799 npx playwright test tests/e2e/growth.spec.ts` → PASS.
- [ ] **Step 5:** Commit `perf(growth): first request uses the saved range`.

### Task 7: ECharts out of the Home bundle; preload lazy screens when idle

**Files:** Modify `src/web/routes/growth.tsx` (lazy like `routes/post.tsx`), `src/web/main.tsx`. Create `src/web/preload.ts`. Test: `tests/e2e/perf-loading.spec.ts` (new).

**Interfaces:** `preloadScreens(): void` — after the router's first `onResolved`, on `requestIdleCallback` (fallback `setTimeout(…, 1500)`), calls `import('./growth/GrowthPage')` and `import('./routes/PostPage')` once. Growth route keeps its path and behaviour; `GrowthPage` becomes the lazy component.

- [ ] **Step 1:** E2E `perf-loading.spec.ts`: (a) on a cold load of `/` with cache disabled, collect `performance.getEntriesByType('resource')` at the moment the first `a[href^="/posts/"]` appears; no `.js` URL among them may contain `echarts`, `GrowthPage` or `PostPage`, and the sum of their `encodedBodySize` for `.js` is under 150 000 bytes. (b) 3 s later, entries include the Growth and Post chunks. (c) Growth and a post still render their charts (`main canvas`).
- [ ] **Step 2:** Run → FAIL (a). **Step 3:** Implement. If ECharts still lands in the entry chunk through a shared import, find the import chain (`npx vite build` + inspect chunk contents) and break it; do not add `manualChunks` unless needed.
- [ ] **Step 4:** `npx vite build` (record the entry chunk gzip size for the final report) and full e2e → PASS.
- [ ] **Step 5:** Commit `perf: load charts only where they are used, preload screens when idle`.

### Task 8: Preload on intent; prefetch tracked posts when Home is idle

**Files:** Modify `src/web/main.tsx` (router `defaultPreload: 'intent'`, `defaultPreloadDelay: 0`), `src/web/routes/growth.tsx` (loader warms `['growth', initialRange(…)]` without blocking: fire-and-forget `prefetchQuery`), `src/web/routes/index.tsx` or `src/web/home/TrackingPosts.tsx`. Create `src/web/home/prefetchTracked.ts`. Test: `tests/web/prefetchTracked.test.ts`, `tests/e2e/perf-loading.spec.ts`.

**Interfaces:** Consumes `postQuery(id)` (`src/web/api.ts`), `trackedPosts()`, `initialRange()` (Task 6). Produces `prefetchTracked(qc: QueryClient, tracked: PostSummary[]): void` — prefetches `postQuery(id)` for the first 5 by `postedAt` desc that are not already in the cache; called from Home in an idle callback whenever the tracked id list changes.

- [ ] **Step 1:** Unit: `prefetch caps at 5 newest tracked` (12 tracked → 5 `prefetchQuery` calls, the 5 newest ids); `skips posts already cached`; `does nothing for an empty list`. E2E: on Home, after idle, exactly the tracked posts' `/api/posts/<id>` requests have gone out and no other post detail; on Posts, `hover` (desktop) / `dispatchEvent('touchstart')` (phone context) on a post link fires its detail request before any click; a tap on a tab link fires that route's chunk/data request on pointer down. Pill-nav drag still works (existing `pill-nav.spec.ts` passes).
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. `warmPost`'s 800 ms hold stays as is. **Step 4:** full e2e → PASS.
- [ ] **Step 5:** Commit `perf: preload on intent, prefetch tracked posts`.

### Task 9: Instant reopen from the saved query cache

**Files:** Create `src/web/persist.ts`. Modify `src/web/main.tsx`, `vite.config.ts` (`define: { __BUILD_ID__: JSON.stringify(<build timestamp or git sha>) }`), `src/web/vite-env.d.ts` (or the existing env d.ts) for `__BUILD_ID__`. Test: `tests/web/persist.test.ts`, `tests/e2e/reopen.spec.ts`.

**Interfaces:**
- `restoreQueryCache(qc: QueryClient, storage: Storage | null, now: number, buildId: string): boolean` — synchronous; called before `createRoot().render`. Reads key `inkling-qc`; restores only if `buildId` matches and `savedAt >= now - 24h`; hydrates with `@tanstack/react-query`'s `hydrate`, then marks every restored query invalidated (`qc.invalidateQueries({ refetchType: 'none' })`) so each refetches on mount.
- `persistQueryCache(qc: QueryClient, storage: Storage | null, buildId: string): () => void` — subscribes to the query cache; writes `dehydrate(qc, { shouldDehydrateQuery })` debounced 1 s and immediately on `visibilitychange` → hidden and `pagehide`. Allowlist of query keys: `health`, `posts`, `account-overview`, `growth` (any range), `goal`, and `post` only for ids in `trackedPosts(posts)` (max 5). Only `status === 'success'` queries.
- `clearOnSessionExpiry(qc: QueryClient, storage: Storage | null): () => void` — on any query error that is a `SessionExpiredError`: remove the storage key and `qc.resetQueries()`, so screens fall back to today's sign-in state.
- Every storage access wrapped in try/catch; failures degrade to "nothing saved".

- [ ] **Step 1:** Unit tests (node env, fake `Storage`):
  - `round trip restores allowlisted success queries and marks them stale` (`qc.getQueryState(['posts']).isInvalidated === true`).
  - `build id mismatch restores nothing`; `older than 24h restores nothing`.
  - `non-tracked post details are not saved`; `error queries are not saved`.
  - `storage that throws or holds garbage is ignored` (getItem throws, setItem throws QuotaExceeded, value `'{'`) → no throw, returns false.
  - `session expiry clears storage and resets queries`.
- [ ] **Step 2:** E2E `reopen.spec.ts` (phone viewport):
  - `reopen shows saved numbers before the network answers`: load Home, wait idle, reload with `page.route('**/api/**')` delaying every response 2 s → first post card visible within 500 ms and no `.skeleton` rendered; after the delay the API is called (`/api/posts` request seen) and a value changed on the server (run `POST /api/demo/tick` in between) is shown without user action.
  - `offline reopen keeps saved numbers`: second load with `/api/**` aborted → post card visible, no "Can't load" screen.
  - `expired session discards saved data`: second load with `/api/**` → 401 → sign-in screen text from `QueryError` appears and no post card.
- [ ] **Step 3:** Run → FAIL. **Step 4:** Implement (hand-rolled with `hydrate`/`dehydrate` from `@tanstack/react-query`; no new dependency). **Step 5:** unit + full e2e → PASS.
- [ ] **Step 6:** Commit `perf: reopen instantly from the saved query cache`.

### Task 10: Start Home's API calls from `index.html`

**Files:** Modify `index.html`, `src/web/api.ts` (`request`, `deviceTimeZone`). Create `src/web/early.ts`. Test: `tests/web/early.test.ts`, `tests/e2e/perf-loading.spec.ts`.

**Interfaces:**
- Inline script (only when `location.pathname === '/'`): `window.__early = { '<path>': fetch(path, { redirect: 'manual', credentials: 'same-origin' }) }` for `/api/health`, `/api/posts`, `/api/account/overview`, `/api/growth?range=week&tz=<tz>`, `/api/goal?tz=<tz>`, with `tz = Intl.DateTimeFormat().resolvedOptions().timeZone` encoded exactly as `api.ts` does (`encodeURIComponent`). Swallow rejections on the stored promises (`.catch` copy) so an unconsumed failure logs nothing.
- `takeEarly(path: string, init?: RequestInit): Promise<Response> | undefined` — returns and deletes the entry only for a GET with no `init` body/method; `request()` uses it instead of `fetch` when present, then classifies exactly as today.

- [ ] **Step 1:** Unit: `takeEarly returns once then undefined`; `ignores non-GET`; `early response is classified like a normal one` (opaqueredirect → `SessionExpiredError`, 500 → `ApiError` with status 500, rejected fetch → `ApiError('Could not reach the server.', null)`); a test asserting the path strings built in `index.html` equal those `api.ts` builds (read `index.html` as text and evaluate the path list with a fixed tz).
- [ ] **Step 2:** E2E: cold load of `/` → the `/api/posts` resource `startTime` is earlier than the entry JS's `responseEnd`; each Home API path is requested exactly once.
- [ ] **Step 3:** Run → FAIL. **Step 4:** Implement. **Step 5:** unit + full e2e → PASS.
- [ ] **Step 6:** Commit `perf: start Home's API calls while the app code downloads`.

### Task 11: Remove frozen frames (profile-driven)

**Files:** Decided by the profiles; prime suspect `src/web/styles.css:289-292` (`stagger-in` animates `filter: blur(4px)` on every block). Test: `tests/e2e/perf-frames.spec.ts` (new); evidence in `docs/perf/frames.md` and `docs/superpowers/specs/assets/2026-12-11-perf/frames/`.

**Interfaces:** none new.

- [ ] **Step 1:** Run `RUNS=5 node scripts/perf/measure.mjs http://localhost:8799 mid --out docs/perf/mid.json` on the current branch. For every moment with `worst > 25` on phone, record a Chromium trace (`page.context().tracing` or CDP `Tracing.start` with the `devtools.timeline` category) and write in `frames.md` what fills each long frame (script by function, style recalc, layout, paint, raster, decode) with numbers.
- [ ] **Step 2:** Write `perf-frames.spec.ts`: phone profile (4x CPU via CDP), for `toPosts`, `openPost`, `toGrowth`, `toHome`, `openTrackedPostFromHome`: no rAF delta above 25 ms during the 1.2 s after the tap (median of 3 attempts). Run → FAIL (baseline shows 50–133 ms).
- [ ] **Step 3:** Fix one cause at a time, re-measure after each, and keep a before/after row per fix in `frames.md`. For any change that touches an animation, compare screenshots at 0, 80, 160, 240, 420 ms after navigation (phone and desktop, light and dark) against the same frames before the change, saved side by side under `frames/`; acceptable only if they look the same at normal speed (state it per frame).
- [ ] **Step 4:** If a frozen frame remains, `frames.md` must contain for it: the trace breakdown, every fix tried with its measured result, and the screenshots showing how each fix would change the look. Mark that moment as a documented exception in the spec test (skip with a comment referencing `frames.md`).
- [ ] **Step 5:** Full e2e and `npx vitest run` → PASS. Commit `perf: remove frozen frames on tab switch and post open` (with `frames.md` and evidence).

### Task 12: Test fixes #11 and #12 from `docs/UI-PERF-FIXES.md`

**Files:** Modify `tests/e2e/redesign-transitions.spec.ts:57`, `tests/e2e/growth.spec.ts:~82`. Test-only; no app changes.

- [ ] **Step 1:** #11: add the same "wait for view transitions to finish" step the test already uses after the first back-navigation, before the Posts click and before the post click.
- [ ] **Step 2:** #12: add a press check (computed `transform` on the Followers tile while the mouse is down equals `matrix(0.97, 0, 0, 0.97, …)`); a focus check (focused `.followers-link` bounding box equals the tile's box within 1 px); replace `waitForTimeout(400)` with a wait for the chart element.
- [ ] **Step 3:** Prove the new checks bite: temporarily remove the press-scale CSS and the focus-ring rule, run → FAIL; restore.
- [ ] **Step 4:** `E2E_PORT=8799 npx playwright test tests/e2e/redesign-transitions.spec.ts --repeat-each=30` → 30/30 pass; `tests/e2e/growth.spec.ts` → pass.
- [ ] **Step 5:** Commit `test: stabilise transition test, add Home tile press and focus checks`.

### Task 13: "After" numbers, look-the-same proof, report

**Files:** Create `docs/perf/after.json`, `docs/perf/RESULTS.md`, `docs/superpowers/specs/assets/2026-12-11-perf/after/*.png`.

- [ ] **Step 1:** `RUNS=5 node scripts/perf/measure.mjs http://localhost:8799 after --out docs/perf/after.json`.
- [ ] **Step 2:** Same screenshot set as Task 1 Step 3 into `after/`; produce a side-by-side per screen (before | after) and confirm no visible difference, listing any pixel-level differences and why they don't show at normal speed.
- [ ] **Step 3:** `RESULTS.md`: before/after table per moment and profile, speed-up factor, the ceiling per moment from the spec and how close each result is, bundle sizes before/after (entry chunk gzip, total), Growth D1 round trips and rows read before/after, frozen frames before/after with links to `frames.md`.
- [ ] **Step 4:** `npx vitest run`, `npm run typecheck`, `E2E_PORT=8799 npx playwright test` → all PASS; paste summaries into `RESULTS.md`.
- [ ] **Step 5:** Commit `docs(perf): results`.

---

## Order and parallelism

- Task 1 first (baseline must be measured before any change).
- Server track (2 → 3 → 4) is independent of the client track and may run in parallel in a separate worktree (no e2e needed there; vitest only).
- Client track runs in order because of shared files (`main.tsx`, `api.ts`, `perf-loading.spec.ts`): 5, 6, 7, 8, 9, 10, then 11. Task 12 can go anywhere in the client track.
- Task 13 last.

## Later (not in this branch)

- UI fixes #1–#7 from `docs/UI-PERF-FIXES.md`.
