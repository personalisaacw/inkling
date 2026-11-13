# Instagram Creator Dashboard on Cloudflare — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One Cloudflare Worker that captures Instagram post/account insights every minute into D1 and serves a responsive React dashboard, with a demo mode that works with no keys.

**Architecture:** `scheduled()` runs a stateless collector tick each minute (decides what's due from post age, calls an `InstagramClient`, appends raw snapshots to D1). `fetch()` serves a Hono JSON API (behind Cloudflare Access JWT check) plus the Vite-built React app via Workers Static Assets. Derived series are computed on read by pure functions in `src/shared/metrics.ts`. Demo mode swaps in `FakeInstagramClient` backed by deterministic curves.

**Tech Stack:** TypeScript, Cloudflare Workers + D1 + Cron Triggers + Static Assets, Hono, zod, jose, Vite + React 19 + TanStack Router + TanStack Query, Tailwind CSS v4, ECharts, vite-plugin-pwa, Vitest + `@cloudflare/vitest-pool-workers`, Playwright. Package manager: **npm** (pnpm is not installed).

**Spec:** `docs/superpowers/specs/2026-11-13-ig-dashboard-cloudflare-design.md` (and the source plan `ig-creator-dashboard-plan.md` §1, §5–§7 for metric definitions).

## Global Constraints

- Graph API base `https://graph.instagram.com/v26.0`, pinned in one constant `GRAPH_BASE` in `src/worker/ig/client.ts`.
- Capture schedule: age 0–60 min every 1 min; 60–720 min every 5 min; 720–3600 min every 60 min; at ≥3600 min one final snapshot then `media.status='complete'`.
- Account follow-type poll: every 1 min while any post is <60 min old, else every 5 min. Profile counts: every 5 min while any post <60 min old, else every 15 min.
- Due tolerance: a capture is due when `now - lastCapturedAt >= interval - 15s`.
- Rate-limit guard: when max usage % from `X-Business-Use-Case-Usage`/`X-App-Usage` > 75, skip every poll except hour-1 media polls for that tick.
- Follower split label in UI: "Estimated follower split".
- Token: refresh when <10 days to expiry; refreshed token stored AES-GCM encrypted with `TOKEN_ENC_KEY` (base64, 32 bytes).
- `/api/*` requires a valid Cloudflare Access JWT when `CF_ACCESS_AUD` is set; if unset, allowed only when `DEMO_MODE==="true"` or `ALLOW_UNAUTHENTICATED==="true"`, else 503 `{"error":"access_not_configured"}`.
- Instagram token and `TOKEN_ENC_KEY` are never sent to the browser.
- Demo uses a separate wrangler env `demo` with its own D1 database `ig-dashboard-demo`.
- Every UI task's done-test includes the UI-WORKFLOW verify loop (stated expectation, Playwright screenshots at 1440×900 and 390×844, states, console clean).

## Review Focus

1. **Cron jitter/double-fire:** ticks 58s or 75s apart must still capture once per minute; two ticks in the same minute must not duplicate rows → T2 test `isDue tolerance`, T5 test `double tick is idempotent`.
2. **Missing metrics early or unsupported per media type** (e.g. `shares` absent, error #100 for a metric on a carousel) → store nulls, tick continues → T3 test `parses partial insights`, `retries without unsupported metric`.
3. **Expired token (OAuthException code 190):** tick records `last_error`, doesn't throw; `/api/health` shows it → T5 test `token error surfaces in health`.
4. **Overlapping posts** within an hour: each keeps its own schedule; older post's minutes after the newer post's start get `quality:'overlap'` → T2 test `overlap flag`.
5. **Just-detected post with zero snapshots:** API returns empty series, UI shows a "Waiting for first capture" state → T6 test `post with no snapshots`, T8 verify state.

---

## File Structure

```
package.json, tsconfig.json, wrangler.jsonc, vite.config.ts, vitest.config.ts, playwright.config.ts
migrations/0001_init.sql
src/shared/types.ts          domain types shared by worker and web
src/shared/schedule.ts       capture intervals + due logic (pure)
src/shared/metrics.ts        deltas, follower split, bucketing, traction (pure)
src/shared/demoCurves.ts     deterministic fake curves (pure; used by fake client + seed)
src/worker/index.ts          exports { fetch, scheduled }
src/worker/env.ts            Env interface
src/worker/ig/client.ts      InstagramClient interface + RealInstagramClient
src/worker/ig/fake.ts        FakeInstagramClient
src/worker/token.ts          encrypt/decrypt + refresh
src/worker/db.ts             D1 repository functions
src/worker/collector.ts      runTick
src/worker/auth.ts           Access JWT middleware
src/worker/api.ts            Hono app
src/web/...                  React app (main.tsx, routes/, components/, api.ts)
scripts/spike.ts, scripts/seed-demo.ts, scripts/tick-loop.mjs
tests/**                     vitest; tests/e2e/** playwright
docs/SETUP.md, PRODUCT.md, DESIGN.md
```

Independence: T2, T3, T4 can run in parallel after T1. T5 needs T2–T4. T6 needs T5. T7 needs T6's API types. T8 needs T7. T9 needs T6 + T8.

---

### Task 1: Scaffold, D1 schema, test harness

**Files:** Create `package.json`, `tsconfig.json`, `wrangler.jsonc`, `vitest.config.ts`, `migrations/0001_init.sql`, `src/worker/env.ts`, `src/worker/index.ts` (stub), `tests/worker/schema.test.ts`, `tests/setup/apply-migrations.ts`.

**Interfaces — Produces:**
- `interface Env { DB: D1Database; ASSETS: Fetcher; DEMO_MODE?: string; IG_ACCESS_TOKEN?: string; TOKEN_ENC_KEY?: string; CF_ACCESS_TEAM_DOMAIN?: string; CF_ACCESS_AUD?: string; ALLOW_UNAUTHENTICATED?: string }`
- npm scripts: `test` (vitest run), `typecheck`, `build` (vite build), `dev`, `demo`, `deploy`, `db:migrate:local`, `db:migrate:remote`.
- `wrangler.jsonc`: `main: src/worker/index.ts`, `compatibility_flags: ["nodejs_compat"]`, `assets: { directory: "dist", binding: "ASSETS", not_found_handling: "single-page-application", run_worker_first: ["/api/*"] }`, `triggers.crons: ["* * * * *"]`, D1 binding `DB` → `ig-dashboard` (placeholder `database_id` with a `// SETUP:` comment); `env.demo` with `vars.DEMO_MODE="true"` and D1 `ig-dashboard-demo`.
- Schema (SQLite):

```sql
CREATE TABLE account (id INTEGER PRIMARY KEY, ig_user_id TEXT UNIQUE, username TEXT,
  token_enc TEXT, token_expires_at INTEGER, token_checked_at INTEGER, last_tick_at INTEGER, last_error TEXT, created_at INTEGER NOT NULL);
CREATE TABLE media (id TEXT PRIMARY KEY, account_id INTEGER NOT NULL, media_type TEXT, media_product_type TEXT,
  caption TEXT, permalink TEXT, thumbnail_url TEXT, posted_at INTEGER NOT NULL, detected_at INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'tracking');           -- 'tracking' | 'complete'
CREATE TABLE media_snapshot (media_id TEXT NOT NULL, captured_at INTEGER NOT NULL, capture_minute INTEGER NOT NULL,
  minutes_since_post REAL NOT NULL, views INTEGER, reach INTEGER, likes INTEGER, comments INTEGER, shares INTEGER,
  saved INTEGER, total_interactions INTEGER, follows INTEGER, profile_visits INTEGER, raw TEXT NOT NULL,
  PRIMARY KEY (media_id, capture_minute));
CREATE TABLE account_snapshot (account_id INTEGER NOT NULL, captured_at INTEGER NOT NULL, capture_minute INTEGER NOT NULL,
  window_since INTEGER NOT NULL, window_until INTEGER NOT NULL, metric TEXT NOT NULL, breakdown_value TEXT NOT NULL,
  value INTEGER, raw TEXT NOT NULL, PRIMARY KEY (account_id, capture_minute, metric, breakdown_value));
CREATE TABLE account_profile_snapshot (account_id INTEGER NOT NULL, captured_at INTEGER NOT NULL, capture_minute INTEGER NOT NULL,
  followers_count INTEGER, follows_count INTEGER, media_count INTEGER, PRIMARY KEY (account_id, capture_minute));
CREATE TABLE capture_gap (media_id TEXT, expected_at INTEGER NOT NULL, reason TEXT NOT NULL);
CREATE TABLE demo_media (id TEXT PRIMARY KEY, posted_at INTEGER NOT NULL, seed INTEGER NOT NULL,
  media_product_type TEXT NOT NULL, caption TEXT);
```
All times epoch ms; `capture_minute = floor(captured_at / 60000)`.

- [ ] **Step 1:** `npm init`, install deps (`hono zod jose`; dev: `wrangler typescript vitest @cloudflare/vitest-pool-workers @cloudflare/workers-types tsx concurrently`), write configs. vitest config uses the workers pool with `readD1Migrations("migrations")` passed as a binding and `tests/setup/apply-migrations.ts` calling `applyD1Migrations`.
- [ ] **Step 2: Failing test** `tests/worker/schema.test.ts` → `it("creates all tables")`: query `sqlite_master` and expect names to include all 7 tables above.
- [ ] **Step 3:** Run `npm test` → FAIL before migration file exists; add migration → PASS.
- [ ] **Step 4:** `npx wrangler deploy --dry-run --outdir .wrangler/dry` succeeds; `npm run typecheck` clean.
- [ ] **Step 5:** Commit `chore: scaffold worker, D1 schema and test harness`.

### Task 2: Pure schedule + metrics

**Files:** Create `src/shared/types.ts`, `src/shared/schedule.ts`, `src/shared/metrics.ts`; tests `tests/shared/schedule.test.ts`, `tests/shared/metrics.test.ts` (plain vitest project, node env).

**Interfaces — Produces:**
```ts
// types.ts
type Quality = 'ok' | 'baseline_missing' | 'no_account_data' | 'gap' | 'overlap';
interface MediaPoint { t: number; views: number|null; reach: number|null; likes: number|null; comments: number|null;
  shares: number|null; saved: number|null; totalInteractions: number|null; follows: number|null; profileVisits: number|null }
interface AccountPoint { t: number; windowSince: number; follower: number|null; nonFollower: number|null } // cumulative views
interface Baseline { followerPerMin: number; nonFollowerPerMin: number }
interface MinuteRow { minute: number; dViews: number; dReach: number; dInteractions: number;
  estFollower: number|null; estNonFollower: number|null; quality: Quality }
interface Bucket { start: number /*minutes since post*/; size: number; dViews: number; dReach: number; dInteractions: number }
interface Traction { velocityPerMin: number|null; breakoutMinute: number|null; nonFollowerShare: number|null;
  sharesSavesPer100Early: number|null /*0–15*/; sharesSavesPer100Late: number|null /*15–60*/;
  reachViewRatio: number|null; followsPer1kNonFollower: number|null }
// schedule.ts
mediaIntervalMinutes(ageMin: number): 1 | 5 | 60 | 'final' | null   // null if ageMin < 0
isDue(lastCapturedAt: number|null, intervalMin: number, now: number): boolean
accountIntervalMinutes(hotPostAgesMin: number[]): 1 | 5
profileIntervalMinutes(hotPostAgesMin: number[]): 5 | 15
accountAnchor(posts: {postedAt:number}[], now: number): number // newest postedAt with age<720min, else now floored to UTC hour
// metrics.ts
computeBaseline(points: AccountPoint[], postedAt: number): Baseline | null   // uses pairs with same windowSince in [postedAt-60min, postedAt)
minuteSeries(postedAt: number, media: MediaPoint[], account: AccountPoint[], baseline: Baseline|null, nextPostAt: number|null): MinuteRow[] // minutes 0..59
bucketSeries(postedAt: number, media: MediaPoint[], startMin: number, endMin: number, size: number): Bucket[]
traction(rows: MinuteRow[], latest: MediaPoint|null): Traction
```
Follower split per minute is source plan §7 exactly: Δ of account cumulatives (only across points with equal `windowSince`), minus baseline, clamped ≥0, scaled to `dViews`. If baseline null → no subtraction, `quality:'baseline_missing'`. If no account pair for the minute or est sum is 0 while `dViews>0` → est nulls, `'no_account_data'`. Minute with no media point → `dViews 0`, `'gap'`. Minute ≥ `nextPostAt` → `'overlap'`.

- [ ] **Step 1: Failing tests (schedule):** `mediaIntervalMinutes(0)===1`, `(59.9)===1`, `(60)===5`, `(719)===5`, `(720)===60`, `(3599)===60`, `(3600)==='final'`, `(-1)===null`. `isDue tolerance`: `isDue(0, 1, 45_000)===true`, `isDue(0, 1, 44_000)===false`, `isDue(null,1,0)===true`. `accountIntervalMinutes([30])===1`, `([90])===5`, `([])===5`. `profileIntervalMinutes([30])===5`, `([])===15`. `accountAnchor([{postedAt:T}], T+100*60000)===T`; with age 800 min → hour floor of now.
- [ ] **Step 2: Failing tests (metrics):** `follower split math`: one minute with Δacct F=30, NF=70, baseline {5,5}, dViews=45 → `estFollower 12.5`, `estNonFollower 32.5`, `quality 'ok'`. `baseline missing` → est scaled without subtraction, quality `'baseline_missing'`. `windowSince change` breaks delta → `'no_account_data'`. `gap` minute flagged. `overlap flag`: nextPostAt = postedAt+20min → rows 20..59 quality `'overlap'`. `bucketSeries` 5-min buckets sum minute deltas correctly for cumulative views [0,10,25,45] at minutes 0,5,10,15. `traction`: breakoutMinute = first minute with dViews ≥ 10 and ≥ 2× mean of previous 5 minutes; reachViewRatio = reach/views of latest.
- [ ] **Step 3:** Run `npx vitest run tests/shared` → FAIL. **Step 4:** implement → PASS. **Step 5:** Commit `feat: capture schedule and metric functions`.

### Task 3: Instagram client (real + fake) and demo curves

**Files:** Create `src/worker/ig/client.ts`, `src/worker/ig/fake.ts`, `src/shared/demoCurves.ts`; tests `tests/worker/ig-client.test.ts` (mock `fetch` with fixtures in `tests/fixtures/*.json`), `tests/shared/demoCurves.test.ts`.

**Interfaces — Produces:**
```ts
interface IgMedia { id: string; timestamp: number; mediaType: string; mediaProductType: string; caption: string|null; permalink: string|null; thumbnailUrl: string|null }
interface IgResult<T> { data: T; raw: unknown; usagePct: number }
class IgError extends Error { kind: 'token' | 'permission' | 'rate_limit' | 'unsupported_metric' | 'other'; code?: number }
interface InstagramClient {
  me(): Promise<IgResult<{ id: string; username: string; followersCount: number|null; followsCount: number|null; mediaCount: number|null }>>
  recentMedia(limit: number): Promise<IgResult<IgMedia[]>>
  mediaInsights(mediaId: string, productType: string): Promise<IgResult<Omit<MediaPoint,'t'>>>
  accountViewsByFollowType(since: number, until: number): Promise<IgResult<{ follower: number|null; nonFollower: number|null }>>
  refreshToken(): Promise<{ accessToken: string; expiresAt: number }>
}
class RealInstagramClient implements InstagramClient { constructor(token: string, fetchFn?: typeof fetch) }
class FakeInstagramClient implements InstagramClient { constructor(db: D1Database, now: () => number) }
// demoCurves.ts
demoMediaTotals(seed: number, ageMin: number): Omit<MediaPoint,'t'>     // monotonic non-decreasing in ageMin
demoAccountViews(posts: {postedAt:number; seed:number}[], since: number, until: number): { follower: number; nonFollower: number }
```
Real client details: metrics `views,reach,likes,comments,shares,saved,total_interactions,follows,profile_visits`; on error #100 naming a metric, retry once without that metric (`unsupported_metric` handled internally). Account call uses `breakdown=follow_type`; if the response has no breakdown results, retry once with `follower_type`. Map OAuthException code 190 → `token`, 10/200 → `permission`, 4/17/32/613 → `rate_limit`. Parse usage headers (JSON) → max of `call_count|total_cputime|total_time` across entries. `refreshToken` → `GET https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=…`.
Fake: reads `demo_media`; curves from `demoCurves` (fast rise, non-follower share climbing from ~25% to ~60% around minute 15–30 for seeds where `seed % 3 === 0` — "breakout" posts); account views = sum of post contributions split by follow type + baseline 3 views/min (40% follower). `refreshToken` returns now+60 days.

- [ ] **Step 1: Failing tests:** `parses partial insights` (fixture missing `shares` → `shares:null`); `retries without unsupported metric` (first response error #100 mentioning `profile_visits`, second OK → called twice, `profileVisits:null`); `maps token error` (code 190 → `IgError.kind==='token'`); `reads usage header` (`{"123":[{"call_count":80,"total_time":10}]}` → 80); `falls back to follower_type`. demoCurves: monotonic for ages 0..3600 for seeds 1..20; deterministic for same seed; breakout seed's NF share at min 45 > at min 5.
- [ ] **Step 2:** FAIL → implement → PASS (`npx vitest run tests/worker/ig-client.test.ts tests/shared/demoCurves.test.ts`).
- [ ] **Step 3:** Commit `feat: instagram client, fake client and demo curves`.

### Task 4: Token storage and refresh

**Files:** Create `src/worker/token.ts`; test `tests/worker/token.test.ts`.

**Interfaces — Produces:**
```ts
encryptToken(plain: string, keyB64: string): Promise<string>   // base64(iv|ciphertext), AES-GCM 256, random 12-byte iv
decryptToken(enc: string, keyB64: string): Promise<string>
getAccessToken(env: Env, db: D1Database): Promise<string>       // account.token_enc if present else env.IG_ACCESS_TOKEN; throws IgError('token') if neither
maybeRefreshToken(env: Env, db: D1Database, client: InstagramClient, now: number): Promise<'refreshed'|'not_needed'|'skipped'>
```
Refresh when `token_expires_at` null or < now+10 days; attempt at most once per 24h using `account.token_checked_at`. Returns `'skipped'` in demo mode or when checked <24h ago.

- [ ] **Step 1: Failing tests:** round-trip encrypt/decrypt; wrong key throws; `getAccessToken` prefers stored token; `maybeRefreshToken` refreshes when expiry in 5 days (stores encrypted new token + new expiry), `not_needed` at 30 days.
- [ ] **Step 2:** FAIL → implement → PASS. **Step 3:** Commit `feat: encrypted token storage and refresh`.

### Task 5: Repository + collector tick

**Files:** Create `src/worker/db.ts`, `src/worker/collector.ts`; modify `src/worker/index.ts` (`scheduled` → `ctx.waitUntil(runTick(env, Date.now()))`); test `tests/worker/collector.test.ts`.

**Interfaces — Consumes:** T2 schedule fns, T3 `InstagramClient`, T4 token fns. **Produces:**
```ts
// db.ts (all take D1Database first)
upsertAccount, upsertMedia, insertMediaSnapshot (INSERT OR IGNORE), insertAccountSnapshots, insertProfileSnapshot,
lastMediaCapture(db, mediaId): Promise<number|null>, lastAccountCapture(db): Promise<number|null>, lastProfileCapture(db),
trackingMedia(db): Promise<MediaRow[]>, markComplete(db, mediaId), recordGap(db, mediaId|null, expectedAt, reason),
setTickStatus(db, at: number, error: string|null)
// collector.ts
makeClient(env: Env, db: D1Database, now: () => number): Promise<InstagramClient>  // Fake when DEMO_MODE==="true"
runTick(env: Env, now: number, client?: InstagramClient): Promise<TickReport>
interface TickReport { newMedia: string[]; mediaCaptured: string[]; accountCaptured: boolean; profileCaptured: boolean; skippedForRateLimit: number; error: string|null }
```
Tick order: get client → `maybeRefreshToken` (daily, guarded) → `recentMedia(5)` and upsert new (anchor `posted_at` = API timestamp) → for each tracking media, `mediaIntervalMinutes(age)`; if due capture (on `'final'` capture then `markComplete`); record a gap when `now - last > 2×interval` → account poll if due (window `accountAnchor` → now) → profile poll if due → `setTickStatus`. Each media capture wrapped so one failure doesn't stop others; `IgError('token')` aborts the tick and stores `last_error`.

- [ ] **Step 1: Failing tests (with FakeInstagramClient + test D1):** `detects new post` (insert demo_media at now-2min → media row exists, status tracking, one snapshot); `double tick is idempotent` (runTick twice at same `now` → 1 snapshot); `respects schedule` (post age 90 min, last capture 3 min ago → not captured; 5 min ago → captured); `completes at 60h`; `records gap` (last capture 3 min ago at age 10 → gap row); `token error surfaces in health` (stub client throwing `IgError('token')` → `account.last_error` set, runTick resolves); `rate limit guard` (usagePct 80 → only hour-1 media captured, `skippedForRateLimit>0`).
- [ ] **Step 2:** FAIL → implement → PASS (`npm test`). **Step 3:** Commit `feat: collector tick with schedule, gaps and rate-limit guard`.

### Task 6: API, Access auth, demo endpoints, seed

**Files:** Create `src/worker/auth.ts`, `src/worker/api.ts`, `src/shared/api-types.ts`, `scripts/seed-demo.ts`, `scripts/tick-loop.mjs`; modify `src/worker/index.ts`; tests `tests/worker/api.test.ts`, `tests/worker/auth.test.ts`.

**Interfaces — Produces** (`api-types.ts`, consumed by web):
```ts
HealthResponse { ok: boolean; demo: boolean; lastTickAt: number|null; lastError: string|null; tokenExpiresAt: number|null }
PostSummary { id; caption; permalink; thumbnailUrl; mediaProductType; postedAt; status; latest: MediaPoint|null; captureCount: number; gapCount: number }
PostDetail { post: PostSummary; minute: MinuteRow[]; fiveMin: Bucket[] /*60–720*/; hourly: Bucket[] /*720–3600*/; traction: Traction; gaps: {expectedAt:number; reason:string}[] }
AccountOverview { username: string|null; followers: {t:number; count:number}[]; latestFollowers: number|null; mediaCount: number|null; recentViews: { follower: number|null; nonFollower: number|null; windowSince: number } | null }
```
Routes: `GET /api/health`, `GET /api/posts` (newest first, limit 50), `GET /api/posts/:id` (404 if unknown), `GET /api/account/overview`, `POST /api/demo/simulate-post` (404 unless demo; inserts `demo_media` at now with random seed, returns `{id}`), `POST /api/demo/tick` (404 unless demo; runs `runTick`). Auth middleware per Global Constraints; verifies `Cf-Access-Jwt-Assertion` with `jose.createRemoteJWKSet(https://<team>/cdn-cgi/access/certs)`, `audience=CF_ACCESS_AUD`, `issuer=https://<team>`.
`seed-demo.ts`: builds an SQL file of 8 historical `demo_media` posts (spread over the last 14 days, one breakout seed) plus `media`, `media_snapshot` per schedule, `account_snapshot` and daily `account_profile_snapshot` using `demoCurves`, then runs `wrangler d1 execute ig-dashboard-demo --local --env demo --file …`. `tick-loop.mjs`: every 60s `fetch("http://localhost:8787/__scheduled?cron=*+*+*+*+*")`.

- [ ] **Step 1: Failing tests:** health shape; `post with no snapshots` → `minute` has 60 rows all `quality:'gap'`, `fiveMin`/`hourly` empty arrays, `traction` all null; posts list ordering; demo route 404 when `DEMO_MODE` unset; auth: no `CF_ACCESS_AUD` and not demo → 503 `access_not_configured`; with AUD and missing header → 401; with a JWT signed by a test key served via mocked JWKS → 200.
- [ ] **Step 2:** FAIL → implement → PASS. Run `npm run demo` (see T9 for the script wiring; here just `wrangler dev --env demo --test-scheduled` after seeding) and `curl localhost:8787/api/posts` returns 8 posts.
- [ ] **Step 3:** Commit `feat: dashboard API, Access auth and demo seed`.

### Task 7: [UI] App shell, design system, Home and Posts list, PWA

**Files:** Create `vite.config.ts`, `index.html`, `src/web/main.tsx`, `src/web/api.ts`, `src/web/routes/{root,index,posts}.tsx`, `src/web/components/*`, `public/icons/*`, `PRODUCT.md`, `DESIGN.md`.

**Interfaces — Consumes:** `src/shared/api-types.ts`. **Produces:** `api.ts` with `useHealth()`, `usePosts()`, `usePost(id)`, `useAccountOverview()` (TanStack Query, `refetchInterval: 30_000`), `simulatePost()`, `demoTick()`; shared `<MetricCard>`, `<StatusBadge quality|health>`, `<EmptyState>`.

Implementer gets UI-WORKFLOW.md and follows Scenario 1 steps 5–7, after once-per-project setup: `/impeccable init` (PRODUCT.md: single creator, phone-first glanceable, desktop analysis) and write `DESIGN.md` (tokens, type/spacing scale, one accent, dark mode via `prefers-color-scheme`, never-do list). Use the `dataviz` skill for metric tiles.
- Home: live card for the newest post if age < 60 min (minutes since post, views, velocity, est. non-follower share, capture health) else latest post summary; account overview (followers + sparkline, last-window follower/non-follower views); health badge (demo badge, last tick, last error). Demo mode only: "Simulate new post" button.
- Posts list: rows with thumbnail/caption, posted time, views, reach, status, gap count; links to `/posts/$id`.
- PWA: `vite-plugin-pwa` manifest (name "Gram Dash", standalone, icons 192/512 + apple-touch-icon), app-shell caching only (never cache `/api`).
- Dev: `vite` proxy `/api` → `http://localhost:8787`.

- [ ] **Step 1:** Component test not required; done-test is the verify loop. State expectation in one paragraph before first screenshot.
- [ ] **Step 2:** Build rough version against `npm run demo` data; verify loop at 1440×900 and 390×844: home with live post, home with no posts (empty DB), error state (API down), posts list with 8+ rows and a long caption; console clean.
- [ ] **Step 3:** Refine with named Impeccable moves (one per concern), re-verify. `npm run build` succeeds.
- [ ] **Step 4:** Commit `feat(web): app shell, home, posts list, PWA`.

### Task 8: [UI] Post detail charts

**Files:** Create `src/web/routes/post.tsx`, `src/web/components/charts/{MinuteSplitChart,BucketChart,TractionPanel}.tsx`.

**Interfaces — Consumes:** `usePost(id)`, `PostDetail`, T7 components and DESIGN.md.

Use the `dataviz` skill before writing chart code. Hour-1 chart: stacked area estFollower/estNonFollower per minute + line for dViews, titled with "Estimated follower split"; minutes with quality ≠ ok visibly marked (hatched/greyed) with a legend explaining; tooltip shows quality. 1–12h 5-min chart and 12–60h hourly bar/line. Totals row (views, reach, likes, comments, shares, saves, follows, profile visits). Traction panel (velocity, breakout minute, NF share, shares+saves/100 early vs late, reach/views, follows per 1k NF). Gaps list. Touch zoom on mobile; desktop multi-panel grid.

- [ ] **Step 1:** State expectation. **Step 2:** Build; verify loop at both viewports for: breakout demo post, normal post, post just simulated ("Waiting for first capture" state), post with gaps, dark mode; hover tooltips; console clean.
- [ ] **Step 3:** Refine with named moves; re-verify. **Step 4:** Commit `feat(web): post detail charts`.

### Task 9: Spike script, demo/e2e test, setup guide

**Files:** Create `scripts/spike.ts`, `playwright.config.ts`, `tests/e2e/demo.spec.ts`, `docs/SETUP.md`, `README.md`; modify `package.json` scripts.

- `npm run demo` = `vite build && wrangler d1 migrations apply ig-dashboard-demo --local --env demo && tsx scripts/seed-demo.ts && concurrently "wrangler dev --env demo --test-scheduled" "node scripts/tick-loop.mjs"`; `npm run demo:reset` wipes local demo state.
- `scripts/spike.ts` (source plan §8 Phase 0): reads `IG_ACCESS_TOKEN` from `.dev.vars`, takes `--media <id>` (default newest), logs every 60s for 90 min to `spike-output/<media>.csv`: timestamp, media metrics, account follow_type views (both `follow_type` and `follower_type` attempts), usage %. Uses `RealInstagramClient`.
- e2e (`npm run test:e2e`, Playwright webServer runs `npm run demo:ci` = build + migrate + seed + `wrangler dev --env demo`): home loads with demo badge; posts list shows 8 posts; click breakout post → hour-1 chart canvas visible and "Estimated follower split" text present; click "Simulate new post" then `POST /api/demo/tick` → new post appears with live card.
- `docs/SETUP.md`: exact steps and every value the user provides — see the setup checklist in the spec handoff (Cloudflare account + `wrangler login`, D1 create + id into `wrangler.jsonc`, Access app (team domain, AUD), Meta developer app with Instagram API + Instagram Login, `instagram_business_basic` + `instagram_business_manage_insights`, add self as Instagram tester, generate token, `wrangler secret put IG_ACCESS_TOKEN` / `TOKEN_ENC_KEY` (generated by `openssl rand -base64 32`), deploy, run spike, phone install). Secrets entered by the user directly via `wrangler secret put`, never pasted into chat.

- [ ] **Step 1:** Write e2e spec → run `npm run test:e2e` → FAIL until scripts wired → PASS.
- [ ] **Step 2:** `npm test` full suite PASS; `npm run typecheck` clean.
- [ ] **Step 3:** Commit `feat: spike script, demo e2e test and setup guide`.

---

## Later list
Web push (VAPID), post comparison overlays, posting-time analysis, demographics, widget/metric registry, stories, CSV export, nightly D1 export to R2.
