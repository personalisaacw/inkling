# Home: one card per tracked post — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Home shows one views card per post still being tracked (under 48 h), newest first, each with a thumbnail; the Non-followers and Capture tiles leave Home.

**Architecture:** A pure selector picks the posts; `HeroTile` gains a thumbnail, a per-card heading id and a "latest or not" heading; a new `TrackingPosts` list renders one `HeroTile` per post (each with its own `usePost`); `index.tsx` becomes two columns on desktop (cards left, sticky support tiles right).

**Tech Stack:** React 19 + TanStack Router/Query, Tailwind, Vitest (node project, `renderToStaticMarkup` for components), Playwright e2e against the demo server.

**Spec:** `docs/superpowers/specs/2026-12-10-home-multi-post-design.md`

## Global Constraints

- "Tracking" = `post.status !== 'complete'`. Nothing tracking → newest post only. No posts → existing empty state.
- Card graphs keep their gap shading. Only the Capture tile (and the Non-followers tile) are removed from Home.
- Followers and Account-views-by-audience tiles stay unchanged.
- Collision rule: a parallel branch `weekly-goal` edits the same grid in `src/web/routes/index.tsx` (adds `<GoalTile />` after the hero, replaces the hero's `lg:row-span-4` with a `.home-hero` class). Do not touch `styles.css` `.home-hero`, `GoalTile`, or anything under `src/web/goal/`. Keep `index.tsx` edits to the post area and the support column.
- Use `DESIGN.md` tokens only (spacing, radius `rounded-control`, text sizes). No new colours.
- Existing e2e locators target `section[aria-labelledby="latest-heading"]`: the **first** card keeps id `latest-heading`; later cards use `post-heading-<id>`.

## Orchestrator rulings (not in the spec)

- Heading text: live → `Live · N min` (unchanged); first card not live → `Latest post` (unchanged); any later card not live → `Tracking`.
- `NonFollowerTile` and `CaptureTile` have no other callers: delete them from `SupportTiles.tsx`.
- Desktop sticky offset: the header is `sm:sticky sm:top-0 sm:min-h-16`, so the support column uses `lg:sticky lg:top-20`.
- Demo seed is not changed; e2e gets a second tracked post by clicking **Simulate new post**.

## Review Focus

1. A tracked post with no thumbnail URL (all demo posts) → `Thumb` shows its type label, card layout doesn't shift. (Task 2 test)
2. Thumbnail image 404 → falls back to the label (existing `Thumb` `onError`); long two-line caption beside the thumbnail doesn't overflow at 390 px. (Task 3 e2e overflow check)
3. Two cards on screen → heading ids are unique, so each `section` has a distinct accessible name. (Task 2 test + Task 3 e2e)
4. One post's detail request fails → only that card shows "Chart unavailable"; others render. (Task 3 e2e)
5. All posts complete → exactly one card (newest), headed `Latest post`. (Task 1 test)

---

### Task 1: Selector and heading rule

**Files:**
- Create: `src/web/home/trackedPosts.ts`
- Modify: `src/web/home/heroModel.ts` (heading)
- Test: `tests/web/trackedPosts.test.ts` (new), `tests/web/heroModel.test.ts` (add cases)

**Interfaces:**
- Produces: `export function trackedPosts(posts: PostSummary[]): PostSummary[]`
- Produces: `heroModel(post, detail, now, opts?: { latest?: boolean })`; `opts.latest` defaults to `true` (current callers unchanged).

- [ ] **Step 1: Write failing tests**
  - `trackedPosts([])` → `[]`.
  - Given `[complete(3 d old), tracking(2 h), tracking(30 h)]` in arbitrary order → returns the two tracking posts, newest `postedAt` first.
  - All complete → returns `[newest]` (length 1).
  - Does not mutate its input array.
  - `heroModel(post(120), undefined, NOW, { latest: false }).heading === 'Tracking'`; `heroModel(post(120), undefined, NOW).heading === 'Latest post'`; `heroModel(post(10), undefined, NOW, { latest: false }).heading === 'Live · 10 min'`.
- [ ] **Step 2:** `npx vitest run tests/web/trackedPosts.test.ts tests/web/heroModel.test.ts` → new tests FAIL.
- [ ] **Step 3:** Implement both (sort a copy by `postedAt` desc, filter `status !== 'complete'`, fall back to `[sorted[0]]`).
- [ ] **Step 4:** Same command → PASS; `npm run typecheck` → clean.
- [ ] **Step 5:** Commit `feat(home): tracked-posts selector and Tracking heading`.

### Task 2: HeroTile thumbnail and per-card heading

**Files:**
- Modify: `src/web/home/HeroTile.tsx`
- Test: `tests/web/heroTile.test.ts` (new, `renderToStaticMarkup`; wrap in nothing — if `Link` needs a router, mock `@tanstack/react-router` with `vi.mock` returning a plain `<a>`)

**Interfaces:**
- Consumes: `heroModel(..., { latest })` from Task 1.
- Produces: `HeroTile` props add `headingId?: string` (default `'latest-heading'`) and `latest?: boolean` (default `true`). Section `aria-labelledby` and the `h2` `id` both use `headingId`.

- [ ] **Step 1: Write failing tests**
  - Renders `<img` with `src` = `post.thumbnailUrl` when set.
  - With `thumbnailUrl: null, mediaProductType: 'REELS'` renders the `Reel` label (from `Thumb`).
  - `headingId: 'post-heading-x'` → markup contains `aria-labelledby="post-heading-x"` and `id="post-heading-x"`, and no `latest-heading`.
  - `latest: false` on a 2 h old post → contains `Tracking`.
- [ ] **Step 2:** `npx vitest run tests/web/heroTile.test.ts` → FAIL.
- [ ] **Step 3:** Put `<Thumb url={post.thumbnailUrl} type={post.mediaProductType} size={56} />` in a `flex items-start gap-3` row with the caption + posted-time block (caption keeps its `line-clamp-2` and view-transition name; text block `min-w-0`). Thread `headingId` and `latest`.
- [ ] **Step 4:** Test → PASS; `npm run typecheck`; `npx vitest run --project shared` → all green.
- [ ] **Step 5:** Commit `feat(home): thumbnail and per-card heading on the post card`.

### Task 3: Home lists every tracked post (UI)

**Files:**
- Create: `src/web/home/TrackingPosts.tsx`
- Modify: `src/web/routes/index.tsx`, `src/web/home/SupportTiles.tsx` (delete `NonFollowerTile`, `CaptureTile` and now-unused imports)
- Test: `tests/e2e/redesign-home.spec.ts` (update + add), `tests/e2e/home-multi-post.spec.ts` (new)

**Interfaces:**
- Consumes: `trackedPosts` (Task 1), `HeroTile` `headingId`/`latest` (Task 2), `usePost(id)` from `src/web/api.ts`.
- Produces: `export function TrackingPosts({ posts, now }: { posts: PostSummary[]; now: number })` — one `HeroTile` per post, each in its own child component calling `usePost(post.id)`; index 0 gets `headingId="latest-heading" latest`, others `headingId={\`post-heading-${post.id}\`} latest={false}`. Wrapper: `flex flex-col gap-4 lg:gap-5`.

Layout in `index.tsx` (the `.stagger` grid stays the ref target for `armStagger` and `useSpotlight`):
```
<div class="stagger grid grid-cols-1 gap-4 lg:grid-cols-12 lg:gap-5 lg:items-start">
  <div class="lg:col-span-8"> <TrackingPosts/> </div>
  <div class="flex flex-col gap-4 lg:gap-5 lg:col-span-4 lg:sticky lg:top-20"> Followers, Audience </div>
</div>
```
Drop the single `usePost(newest.id)` call from `HomePage`. Simulate button still shows when any post exists.

- [ ] **Step 1: Update existing e2e to the new Keep/Remove list**
  - `home stacks on mobile`: support tile count `>= 2` (was 4); keep the "hero above every support tile" and no-horizontal-scroll checks.
  - `home shows "Chart unavailable"…`: drop the `'–'` support-tile assertion (that was the Non-followers tile); keep the Chart unavailable check.
  - Add to `redesign-home.spec.ts`: Home has no `Non-followers` metric label and no `Capture` label outside the cards (`page.locator('[data-tile="support"]')` contains neither).
- [ ] **Step 2: New `tests/e2e/home-multi-post.spec.ts`** (pattern: the Simulate test in `redesign-home.spec.ts`)
  - After clicking Simulate: `page.locator('section[aria-labelledby]').filter({ has: page.getByRole('img', { name: /^Views over time/ }) })` count ≥ 2 within 30 s; first one's heading matches `/^Live/`, a later one's heading is `Tracking` (the seeded ~30 h post).
  - Every card contains an image or a type-label thumbnail (`img` or text `Reel|Post`) before its caption.
  - Desktop 1440×900: after scrolling to the last card, the Followers tile's bounding box is still within the viewport (sticky).
  - Mobile 390×844 with two cards: `document.documentElement.scrollWidth <= 390`; both cards above the Followers tile.
  - Route `**/api/posts/<simulated id>` to 500 (read the id from the first card's Open post link href) → that card shows `Chart unavailable`, the other card still shows its chart.
- [ ] **Step 3:** `npx playwright test tests/e2e/redesign-home.spec.ts tests/e2e/home-multi-post.spec.ts` → new/updated assertions FAIL.
- [ ] **Step 4:** Implement `TrackingPosts`, the `index.tsx` layout, and delete the two tiles.
- [ ] **Step 5:** `npm run typecheck && npx vitest run --project shared` → green; Playwright command from Step 3 → PASS; then the regression set `npx playwright test tests/e2e/redesign-final.spec.ts tests/e2e/split-home.spec.ts tests/e2e/demo.spec.ts` → PASS.
- [ ] **Step 6: UI verify loop** (UI-WORKFLOW.md): state the expectation, then with `npm run demo` running, Simulate once and screenshot Home at 1440×900 and 390×844 (top, and scrolled to the second card), in light and dark surface; check hover/focus on Open post; check console. Compare against the "before" screenshots the orchestrator took. Save screenshots under `docs/superpowers/specs/assets/2026-12-10-home-multi-post/`.
- [ ] **Step 7:** Commit `feat(home): one card per tracked post, sticky account tiles`.

## Later (not this branch)

- Seed a second tracked demo post so Home shows two cards without Simulate.
