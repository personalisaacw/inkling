# Open and navigation speed: design

Date: 2026-12-11. Status: approved by Isaac 2026-12-11. Branch: `perf-smoothness` (from `main` at `babed07`).

## Intent

Isaac wants Inkling to feel instant on the phone (installed PWA) and on desktop in five moments: **opening the app, reopening it, switching tabs, opening a tab for the first time, and tapping a post**. He asked for up to 100x, or proof of the ceiling where 100x is not physically possible. Functionality and the visual look must stay the same; a change is allowed only if it looks the same at normal speed.

## Goals

1. Get each of the five moments as close to its physical ceiling as the architecture allows (table below).
2. No frozen frames (a frame longer than 25 ms) when switching tabs or opening a post on the phone profile. **Isaac decided:** fix every frozen frame unless the fix would vastly change the look. A remaining frozen frame is acceptable only with proof: a profile naming the work in that frame, the fixes tried, and before/after screenshots or recordings showing why each fix changes the look. "Probably can't" is not accepted.
3. Prove every gain with before/after numbers from one committed, repeatable script.
4. Do the performance and test fixes #8–#12 from `docs/UI-PERF-FIXES.md`.

## Non-goals

- UI fixes #1–#7 in `docs/UI-PERF-FIXES.md` (they change looks; separate work).
- Scroll performance (measured already smooth: 0 janky frames on phone profile).
- New features, new screens, new wording.
- Approach C below (putting Home's data inside the HTML).

## Anti-goals (a failure even if faster)

- Anything that looks different at normal speed: layout, colour, motion choreography, the view-transition morph into a post, the staggered entrance, the chart draw-in.
- Numbers that stay old. Old numbers may show briefly on reopen; they must always refresh on their own, same as today.
- A signed-out user seeing anything other than today's sign-in behaviour.
- Making the live site or the collector slower or more expensive.

## Measured today and the ceiling

Script: `scripts/perf/measure.mjs` (the draft that produced this table, now in the repo; it imports Playwright by an absolute path, which the plan fixes). The table is indicative (median of 3); the official baseline is re-measured at `babed07` with the committed script, median of 5. Local seeded demo, Chromium. **Phone profile** = 390×844, 3x DPR, 4x CPU slowdown, 20 Mbps / 60 ms RTT. **Desktop** = 1440×900, no throttling. Median of 3 runs. "Usable" = first post card on Home is in the DOM.

| Moment | Phone today | Desktop today | Ceiling and why |
|---|---|---|---|
| First open (empty cache) | usable 0.89 s, 371 KB transferred | 0.13 s | ~0.3 s phone. Floor = HTML round trip + JS download/parse + API round trip; JS parse on a 4x-slowed CPU dominates, so it scales with bytes on the Home path. |
| Reopen (service worker warm) | usable 0.27 s, largest paint 0.66 s | 0.12 s, 0.56 s | ~0.05–0.1 s. Floor = start JS from cache + first render; with cached data no network is on the critical path. |
| Tab switch (data cached) | 36–164 ms, worst frame 50–83 ms | ~50 ms, worst 50 ms | One frame (8 ms at 120 Hz, 16 ms at 60 Hz). Nothing can be shown before the next screen refresh. |
| Open a post | 218 ms, worst frame 133 ms | 144 ms, worst 67 ms | One frame to respond, then the existing 420 ms morph (that motion is the look; it stays). |
| Open Growth first time | 36 ms locally (data on same machine) | 50 ms | One frame plus one API round trip if not prefetched; one frame if prefetched. |

**Why not 100x.** 100x of the fastest measured moment (desktop Home, 0.12 s) is 1.2 ms, and 100x of a 164 ms tab switch is 1.6 ms. Both are shorter than one screen refresh (8.3 ms at 120 Hz), the earliest any change can appear. A first open also needs at least one network round trip to Cloudflare (measured 17–70 ms from Toronto to the live site). Realistic targets: ~3x first open, ~3–5x reopen, tab switch and post open within one or two frames with no frozen frames.

**Gap between "usable" and "largest paint".** Content is in the DOM at 0.12 s but the largest paint lands at 0.56 s on desktop. That gap is the deliberate staggered entrance (420 ms + 40 ms steps). It is the look and stays; it is not counted as slowness. What is fixed is jank during it (see 4).

## Approaches

- **A. Client only:** code-split, prefetch on intent, cached data on reopen, cheaper animation paint.
- **B. A + server (chosen by Isaac):** also trim unused payload, fewer sequential D1 round trips, docs fixes #8–#10. Fewer and smaller network trips matter most on a phone connection, which A alone can't touch.
- **C. B + inline Home data in the HTML:** saves one round trip on first open only, but requires putting the HTML behind Cloudflare Access and changes sign-in. Rejected.

## Decisions Isaac made

- Approach B.
- On reopen, the last-seen numbers may show immediately ("numbers can be old as long as they do update"). They must refresh automatically without user action.
- Visual look unchanged; a minimal change is allowed only if it looks the same.

## The design (what changes)

### 1. Reopen: show the last data instantly
- Persist the React Query cache for the list-level queries (`health`, `posts`, `account-overview`, `growth`, `goal`; plus the details of the tracked posts) to local storage, restore it synchronously before the first render, so Home renders with data on the first frame instead of the skeleton.
- Restored data must be treated as stale, so every query refetches on mount exactly as on a cold start today. Existing polling/backstop intervals are unchanged.
- A cache "buster" tied to the build, so a deploy that changes response shapes never renders an old shape. Drop entries older than ~24 h.
- **Session expiry (builder's call, made in review):** a `SessionExpiredError` from any refetch clears the persisted cache and removes the cached query data, so the screen falls back to today's sign-in state ("Sign in to see your posts"). Today's behaviour is kept exactly: an expired session never shows old numbers.
- **Offline or failing reopen (Isaac decided):** show the saved numbers, the same as losing connection mid-session today; queries keep retrying on their normal intervals and the numbers update as soon as a refetch succeeds. No new UI. Saved data older than 24 h is never restored, so a reopen after that falls back to today's skeleton/error behaviour.

### 2. First open: start the API calls in parallel with the JavaScript
- An inline script in `index.html` (like the existing surface script) starts the Home requests (`/api/posts`, `/api/health`, `/api/account/overview`, `/api/growth?range=week&tz=…`, `/api/goal?tz=…`) while the JS bundle downloads. The query functions use those in-flight responses on their first call, once, then fetch normally. Same `redirect: 'manual'` handling so session expiry is classified the same way.
- Only on the `/` route; other routes are left as they are.

### 3. Smaller Home bundle
- Lazy-load the Growth route like the Post route already is, so `echarts` and Growth code leave the main bundle. Home does not use `echarts` (its first-hour chart is not an ECharts chart; verify).
- After Home has rendered and the browser is idle, preload the lazy route chunks (Growth, Post) so the first visit to them never waits on a download.
- Target: Home's JS on the critical path well under half of today's 330 KB gzip. Verify with the build report.

### 4. Tabs and posts respond on the next frame
- Router preloading on intent (pointer down / touch start, and hover on desktop) for tab links and post links: fetch the route chunk and warm the query (`warmPost` already exists for posts; Growth gets the same with the saved range per fix #9).
- **Preload the tracking posts (Isaac's idea).** When Home is idle, prefetch the detail of every post Home is tracking (`trackedPosts()` in `src/web/home/trackedPosts.ts`: the not-yet-complete posts, or the newest one). These are the posts most likely to be tapped. Demo: 1 post, ~60 KB each. Never prefetch the whole list. Safety cap: at most 5 (builder's call), newest first. Prefetch once when Home settles and again when the tracked set changes; no extra background polling (the post page's own refresh interval still runs once it's open). Their details are included in the persisted cache, so after a reopen a tracked post opens instantly too.
- Because data is warm on tap, `warmPost`'s up-to-800 ms hold is rarely hit; its behaviour is unchanged.
- Find and remove the frozen frames measured on phone (worst 83–133 ms on Posts and post open). Profile first; do not guess. Prime suspect: the entrance keyframes animate `filter: blur(4px)` on every staggered block (`src/web/styles.css:290`), which is expensive to paint. Allowed fix only if it looks the same at normal speed (for example, keep the blur on a single composited layer, or drop it if before/after screenshots at mid-animation are indistinguishable at normal speed). Other suspects to check: synchronous layout reads during view transitions, ECharts init during the morph.

### 5. Server: fewer and smaller responses
- `/api/account/overview` returns a 30-day follower series (`followers`, ~98 KB in the demo and growing) that no web code reads. Stop querying and sending it (keep the field out of the response type, update tests). Verify nothing else (worker, scripts, tests) depends on it.
- `loadGrowth` (`src/worker/growth.ts`) runs 4 dependent D1 round trips (account → first/recorded hour → all hours → posts → snapshot batch). Collapse to as few as possible (target 2) by batching independent statements (`db.batch`) and using the account subquery instead of a prior lookup. Same response, byte-for-byte, in existing tests.
- Fix #10: read only the hours the requested range and `compareToUsual` need.
- Fix #8: cache `Intl.DateTimeFormat` per time zone in `growthOption.ts`.
- Fix #9: Growth's first request uses the saved range (one request).

### 6. Tests
- Fix #11 (flaky transition e2e) and #12 (Home tile checks) from `docs/UI-PERF-FIXES.md`.
- Every existing unit, worker and e2e test keeps passing unchanged, apart from the overview type change.

## Proof (definition of done for this work)

- `scripts/perf/measure.mjs` committed, with a short README note on how to run it against the local demo (never the live site).
- Before/after table for every moment above, phone and desktop, median of 5 runs, in the final report.
- Before/after screenshots at 1440×900 and 390×844, light and dark, of Home, Posts, a post, Growth, plus a mid-entrance frame, showing no visible difference.
- Bundle report before/after.
- `npx vitest run`, `npm run typecheck`, `npx playwright test` all green.

## Left to the builder

- Session-expiry handling (decided in review): see design item 1.
- Persister implementation (TanStack's official persist packages or a small hand-rolled one); prefer whichever adds fewer bytes to the Home path.
- Exact mechanics of handing the early `fetch` promises to the query functions.
- How to collapse the Growth round trips.
- Which jank fix, after profiling.
