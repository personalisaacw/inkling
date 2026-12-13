# Reel watch-time backfill Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Fetch Watched past 3 seconds (`reels_skip_rate`) and Average watch time (`ig_reels_avg_watch_time`) once for finished Reels that never got them, and fix the copy on blank watch rows.

**Architecture:** The collector tick, after tracked posts, looks up to 2 finished Reels with no watch readings and no backfill, calls the existing `client.mediaInsights`, and stores only those two values on the `media` row (not a snapshot, so charts and comparison ages are untouched). `buildInsight` falls back to the backfill when no snapshot has the value; the usual-comparison query includes backfilled values. Copy depends on tracking/backfill state.

**Tech Stack:** Cloudflare Worker + D1, TypeScript, vitest, Playwright, React.

**Spec:** approved in chat on 2026-12-12 (bounded change; no spec file). The decisions are restated below and bind.

## Global Constraints

- Store backfill on `media`, never as a `media_snapshot` row.
- Migration `0011_reel_backfill.sql`, ALTER TABLE adds only: `media.backfill_skip_rate REAL`, `media.backfill_avg_watch_ms REAL`, `media.backfill_at INTEGER`, `media.backfill_attempts INTEGER NOT NULL DEFAULT 0`, `media.backfill_tried_at INTEGER`.
- Eligible: `media_product_type = 'REELS'`, `status = 'complete'`, no `media_snapshot` row with `avg_watch_ms` or `skip_rate` non-null, `backfill_at IS NULL`, `backfill_attempts < 3`, and `backfill_tried_at` NULL or at least 60 min ago. At most 2 per tick, newest first. Skip entirely when the rate-limit guard (`skip()`) says so.
- `backfill_at` is set only when Instagram returned at least one of the two values. A call returning neither, or failing, increments `backfill_attempts` and sets `backfill_tried_at`. Token and rate-limit errors are rethrown/stop the run like the Reel length lookup does; other errors don't record a media gap.
- `skip_rate` is stored as 0–1 the same way snapshots store it (reuse the client's existing conversion).
- Copy (exact):
  - backfilled value, info panel: `Read from Instagram on <D Mon>, after tracking ended, so it covers the post's whole life.` (date in the viewer's locale-free `12 Dec` style, matching existing date formatting helpers if one exists)
  - complete, no value, backfill not given up: `Inkling started collecting this after this post finished tracking.`
  - complete, no value, `backfill_attempts >= 3` and no `backfill_at`: `Instagram didn't share this for this post.`
  - still tracking: existing copy unchanged.
- Commits authored and committed as `Isaac Wang <personalisaacw@gmail.com>`; no Claude attribution anywhere.

## Review Focus

- A Reel still tracking must never be backfilled, even if it has no watch readings yet.
- A backfilled value must not override a real snapshot value.
- Failed or empty calls must stop after 3 tries and never retry more often than hourly.
- Backfill must not create media gaps or change `status`.
- The 714 h old Reel is eligible (no age cap).

---

### Task 1: Collect the backfill

**Files:** Create `migrations/0011_reel_backfill.sql`; modify `src/worker/db.ts`, `src/worker/collector.ts`; tests in `tests/worker/collector.test.ts`, `tests/worker/db-raw.test.ts` if it lists columns.

**Interfaces — Produces:** `media` columns above; `backfillCandidates(db, now): Promise<{id: string}[]>`; `setBackfill(db, id, {skipRate, avgWatchMs} | null, now)`.

- [ ] Tests first (fake client): finished Reel with no readings gets one `mediaInsights` call and both values stored; tracking Reel not called; finished Reel with a snapshot `avg_watch_ms` not called; photo not called; empty result → attempts 1, retried only after 60 min, never after 3; rate-limit guard over → no call; rate-limit error stops run without a gap; at most 2 per tick; no snapshot row and no status change after backfill.
- [ ] Watch them fail, implement, watch them pass. `npm test`, `npm run typecheck`.
- [ ] Commit `feat: one-time watch-time fetch for finished reels`.

### Task 2: Use and explain the backfill

**Files:** modify `src/worker/api.ts` (pass backfill + status into `buildInsight`; include backfill in `PREV_INSIGHT_SQL` comparison values via COALESCE in `src/worker/db.ts`), `src/shared/insights.ts`, `src/shared/api-types.ts`, `src/web/post/insightRows.ts`; demo: give one finished demo Reel a backfill in `scripts/seed-demo.ts`; tests in `tests/shared/insights.test.ts`, `tests/web/insightRows.test.ts`, `tests/worker/api.test.ts`, `tests/e2e/insights.spec.ts`.

**Interfaces — Consumes:** Task 1 columns. **Produces:** `PostInsight.watchSource: 'tracked' | 'backfill' | 'notCollected' | 'notShared' | null` and `PostInsight.backfillAt: number | null` (names may be adjusted; keep one field that drives copy).

- [ ] Tests first: snapshot value wins over backfill; backfill used when no snapshot value; earlier finished Reels' backfills count toward usual (3 backfilled earlier Reels → verdict appears); each of the four copy cases exact; e2e: demo finished Reel shows the backfill value and the "Read from Instagram on" note.
- [ ] Implement; `npm test`, `npm run typecheck`, `npx playwright test tests/e2e/insights.spec.ts tests/e2e/demo.spec.ts` (88xx port).
- [ ] UI verify loop: screenshot the finished demo Reel's Watch time tile at 390×844 and 1440×900, info panel open; no console errors.
- [ ] Commit `feat: show fetched watch time on finished reels, accurate blank-row copy`.
