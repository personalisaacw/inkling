# Reel length input Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Let the owner type a Reel's length in the Average watch time sheet, show "7.2 s of 20 s", and compare share-watched (not seconds) whenever this Reel and at least one earlier Reel have a length.

**Architecture:** A new authenticated `PUT /api/posts/:id/length` writes `media.length_ms` plus `media.length_source = 'manual'` (migration 0012). The post detail returns `lengthSource`; `buildInsight` adds a share-watched usual from earlier Reels with a length. The sheet gets a Reel length field that saves and refetches.

**Tech Stack:** Cloudflare Worker (Hono) + D1, TypeScript, vitest, React, Playwright.

**Spec:** approved in chat on 2026-12-12 after a throwaway demo (screenshots `/private/tmp/claude-501/s/066155669116/scratchpad/len-*.png`, branch `spike/reel-length-input`, not to be merged). Decisions restated below bind.

## Global Constraints

- Migration `0012_reel_length_source.sql`, ALTER TABLE add only: `media.length_source TEXT` (`'file'` | `'manual'`; NULL for existing rows). The automatic file read (`setReelLength`) sets `'file'` when it stores a length.
- The automatic lookup must never overwrite a manual length (it already only runs while `length_ms IS NULL`; keep it that way and test it).
- Endpoint `PUT /api/posts/:id/length`, JSON body `{ "seconds": number | null }`. `null` clears (`length_ms` and `length_source` NULL; also reset nothing else). Valid: finite number, 1 ≤ seconds ≤ 900, stored as `Math.round(seconds * 1000)` ms. Responses: 204 on success; 400 bad body/range; 404 unknown id; 409 (or 400) when the post is not a Reel; 403 when the request's `Origin` header is missing or not equal to the request URL's origin; 415 when `Content-Type` is not `application/json`. Sits under the existing `/api/*` Access auth middleware.
- Share comparison: `usual.watchShare` = median of `avgWatchMs / lengthMs` over the 10 newest earlier Reels that have both (snapshot value, else backfill value, as `usual.watch` does), needing **at least 1** (not 3). The Average watch time verdict uses share (`avg/length` vs `usual.watchShare`) when this Reel has a length and `watchShare` is non-null; otherwise seconds vs `usual.watch` as today.
- Copy (exact):
  - no length, Good to know starts: `Instagram doesn't give this reel's length. Add it below to see how much of it a typical view watched.`
  - manual length, Good to know starts: `You entered the reel's length.`
  - file length keeps today's text: `The reel's length is read from the video file.`
  - comparison note when share is used: `Higher and Lower compare how much of the reel a typical view watched with your other reels.`
  - comparison note when seconds are used and this Reel has no length: existing note unchanged. When this Reel has a length but no earlier Reel does: `Higher and Lower compare seconds watched until another reel has a length.`
  - field label `Reel length`, suffix `s`, buttons `Save` / `Change` / `Saving…`, invalid `Enter the length in seconds, from 1 to 900.`, error `Couldn't save. Try again.`
- Row value stays seconds with unit `of N s` when a length exists (existing format). How it's worked out keeps the existing "…so a typical view saw 36% of it." text.
- Layout (fixes from the demo): input, `s` and the Save button grouped left on one line; Save uses the outlined/secondary Button so the sheet's Done stays the primary; Change is outlined. Touch targets ≥ 44px. DESIGN.md tokens only.
- Commits authored and committed as `Isaac Wang <personalisaacw@gmail.com>`; no Claude attribution anywhere.

## Review Focus

- A cross-site form or fetch must not be able to change a length (Origin + JSON content-type checks).
- Non-Reels and unknown ids rejected; out-of-range and non-numeric values rejected; `null` clears.
- A manual length survives later collector ticks.
- Share verdict only when both sides have lengths; seconds otherwise.
- After saving, the row and sheet update without a page reload.

---

### Task 1: Store and serve the length

**Files:** create `migrations/0012_reel_length_source.sql`; modify `src/worker/api.ts`, `src/worker/db.ts` (`setReelLength` writes `'file'`; new `setManualLength(db, id, ms | null)`; `PREV_INSIGHT_SQL` also returns `m.length_ms`), `src/shared/insights.ts` (`usual.watchShare`, min 1; earlier rows gain `lengthMs`), `src/shared/api-types.ts` (`PostInsight.lengthSource: 'file' | 'manual' | null`, `usual.watchShare: number | null`); tests in `tests/worker/api.test.ts`, `tests/worker/collector.test.ts`, `tests/shared/insights.test.ts`.

**Interfaces — Produces:** the endpoint above; `PostInsight.lengthSource`; `PostInsight.usual.watchShare`.

- [ ] Tests first: endpoint 204 + stored ms + source manual; null clears; 400 for "abc", 0, 0.5, 901, missing body; 404 unknown; non-Reel rejected; 403 missing/foreign Origin; 415 wrong content type; collector tick leaves a manual length untouched; `watchShare` with 1 earlier Reel with length = that ratio; none → null; snapshot value preferred over backfill in the ratio.
- [ ] Watch fail, implement, pass. `npm test`, `npm run typecheck`.
- [ ] Commit `feat: save a reel's length and compare share watched`.

### Task 2: Reel length field and copy

**Files:** modify `src/web/components/post/InsightTiles.tsx` (field inside the Average watch time sheet, below Good to know), `src/web/post/insightRows.ts` (copy + share verdict), `src/web/api.ts` (save call: `fetch` PUT with `Content-Type: application/json`, same origin), the post page data hook so a save refetches the detail; tests in `tests/web/insightRows.test.ts`, `tests/e2e/insights.spec.ts`.

**Interfaces — Consumes:** Task 1 endpoint and fields.

- [ ] Tests first: each copy case exact; share verdict vs seconds verdict selection; e2e on the demo (demo mode skips Access; the e2e request comes from the same origin): open a Reel without a length, type 20, Save → row shows `of 20 s` and sheet shows `20 s` + Change and `You entered the reel's length.`; type `abc` → invalid message; clearing removes the length.
- [ ] Implement. `npm test`, `npm run typecheck`, `npx playwright test tests/e2e/insights.spec.ts tests/e2e/demo.spec.ts` (88xx port).
- [ ] UI verify loop (UI-WORKFLOW.md): state the expected look, screenshots at 390×844 (empty, invalid, saving, saved row, saved sheet, error) and 1440×900; console clean; compare with the demo screenshots plus the two layout fixes.
- [ ] Commit `feat: reel length field in the average watch time sheet`.
