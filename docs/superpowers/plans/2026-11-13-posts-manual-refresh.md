# Posts list: minimal auto-refresh + manual Refresh — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development. Steps use `- [ ]`.

**Goal:** Stop 30s polling of the posts list (D1 read budget) and add a Refresh button that checks Instagram immediately for a new post, then reloads.

**Architecture:** New `POST /api/refresh` runs the existing idempotent `runTick` on demand (throttled). The web app drops polling to a 15-min backstop for list/health/overview, polls a post's detail every 60s only while that post is < 60 min old, and gains a `RefreshButton` on Home and Posts.

**Spec (approved in chat, 2026-11-13):** Keep automatic per-minute detection in the cron collector. Change list/health/overview refresh to: on page open/focus, on Refresh, and a 15-min backstop. Live card/live post page refresh every 60s only while that post is < 60 min old; older post pages don't auto-refresh. Add Refresh button (quiet secondary, next to the status line on Home and Posts) that calls `POST /api/refresh` then refetches; states "Checking…", "Updated just now" (relative), error. Must work in demo mode. Remove 30s list polling.

## Global Constraints
- `/api/refresh` sits behind the existing `/api/*` auth middleware.
- Throttle: if `account.last_tick_at` is within the last 15 000 ms, do not run a tick; respond `{ ok: true, skipped: true, newMedia: [], checkedAt: <last_tick_at> }`.
- Never expose tokens or raw errors with secrets (reuse existing scrubbing).
- Refresh button uses DESIGN.md tokens, secondary style (not accent), min 44px target.
- Regression: the cron `scheduled()` path and all existing tests stay green.

## Keep (regression) / Change / Add / Remove
Keep: cron detection every minute; existing API routes; demo simulate flow. Change: query refresh timings. Add: `/api/refresh`, `RefreshButton`. Remove: 30s `REFRESH` polling.

---

### Task 1: `POST /api/refresh`
**Files:** Modify `src/worker/api.ts`, `src/shared/api-types.ts`; Test `tests/worker/api.test.ts`.
**Produces:** `RefreshResponse { ok: true; skipped: boolean; newMedia: string[]; checkedAt: number; error: string | null }`; route `POST /api/refresh` → runs `runTick(env, now)` unless throttled; returns its `newMedia` and `error`, `checkedAt = now`.
- [ ] Failing tests: `refresh detects a new post` (demo: insert demo_media at now-1min → response newMedia contains it, media row exists); `refresh is throttled within 15s` (second call → skipped true, no extra snapshots); `refresh requires auth` (no AUD, not demo, not ALLOW_UNAUTHENTICATED → 503).
- [ ] Implement; `npm test`, `npm run typecheck` pass; commit `feat: on-demand refresh endpoint`.

### Task 2: [UI] Minimal polling + Refresh button
**Files:** Modify `src/web/api.ts`, `src/web/routes/index.tsx`, `src/web/routes/posts.tsx`, `src/web/routes/PostPage.tsx`; Create `src/web/components/RefreshButton.tsx`, `src/web/refresh.ts`; Tests `tests/web/refresh.test.ts`, `tests/e2e/demo.spec.ts`.
**Consumes:** `RefreshResponse`, `POST /api/refresh`.
- Pure helper `detailRefetchInterval(postedAt: number | null, now: number): number | false` → 60 000 when age < 60 min, else `false`. Constants `BACKSTOP_MS = 900_000`, `LIVE_MS = 60_000`.
- `usePosts`/`useHealth`/`useAccountOverview`: `refetchInterval: BACKSTOP_MS`, `staleTime: 60_000`, refetch on window focus. `usePost`: interval from helper. Delete `REFRESH`.
- `useRefresh()` mutation: POST /api/refresh (existing request helper + session-expired classification) → invalidate all queries on settle.
- `RefreshButton`: label "Refresh"; while pending "Checking…" (disabled, aria-busy); after success shows "Updated just now" (relative, uses `useNow`); "Found 1 new post" when newMedia non-empty; on error inline message (session expired → existing sign-in-again path).
- [ ] TDD the helper (ages 0, 59.9, 60, null). [ ] Build UI. [ ] e2e test `refresh button checks for new posts` (click → "Updated" text visible). [ ] UI-WORKFLOW verify loop: screenshots Home + Posts at 390×844 and 1440×900, pending + updated states, dark mode; console clean. [ ] `npm test`, typecheck, build, test:e2e pass; commit `feat(web): manual refresh and minimal polling`.
- [ ] Update docs/SETUP.md (D1 note: list refreshes on open/Refresh/15 min) and README if it mentions polling.

## Later list
(none new)
