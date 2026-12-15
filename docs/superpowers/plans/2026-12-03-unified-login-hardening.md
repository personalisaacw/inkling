# Unified login and collector hardening: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Implementer subagents run on the Sonnet model.

**Goal:** Make the collector work with Meta's Unified login (the only setup the owner's app has) and make it impossible for it to fail silently every minute again.

**Architecture:** The Instagram client moves to `graph.facebook.com/v27.0` and addresses the account by its ID, looked up once and stored in `account.ig_user_id`. Token refresh and the encrypted stored token are removed; the token is the `IG_ACCESS_TOKEN` secret. The collector creates a placeholder account row so first-run errors are recorded, and backs off after blocking errors using two new columns.

**Tech Stack:** TypeScript, Hono on Cloudflare Workers, D1, Vitest (`@cloudflare/vitest-pool-workers`), tsx for scripts.

**Spec:** `docs/superpowers/specs/2026-12-03-unified-login-hardening-design.md`. Read it before any task.

## Global Constraints

- Endpoints, field names, error messages and back-off delays come verbatim from the spec (sections 3, 4, 5).
- The access token never reaches storage, logs or console output. Every error text goes through the existing `scrubSecrets`. The probe prints no token and no full response bodies.
- A comments failure never fails a run, records a capture gap, sets the account's last error or triggers back-off.
- Response shapes of `/api/health`, `/api/posts`, `/api/posts/:id` and `/api/refresh` do not change.
- No destructive migration: existing columns stay.
- No new npm dependencies.
- Commits are authored as `Isaac Wang <personalisaacw@gmail.com>` (already the repo config; do not change it) and carry no Claude attribution of any kind.
- Work in a worktree with no `.dev.vars` file. Commands: `npm test`, `npm run typecheck`. Port 8787 belongs to another project; this plan needs no dev server.
- The schedule stays paused (`wrangler.jsonc` `crons: []`) through Tasks 1 to 5. Only Task 6 restores it.

## Review Focus

1. **Token with no assigned account, or several:** the run ends with the spec's message, no further calls, and back-off starts. (Task 2 client tests, Task 4 collector test.)
2. **Token expires or is revoked mid-life (error 190):** recorded, back-off 5 / 30 / 60 minutes, at most one call per window; a new secret resumes at the next run. (Task 4.)
3. **Refresh button pressed during a pause:** no Instagram call; the response's `error` is the pause message. (Task 4 API test.)
4. **Meta returns an HTML or empty body (outage):** recorded as an error, no crash; on a first run this is blocking and backs off. (Task 3 and Task 4.)
5. **A recovered account:** after a pause, the first successful run clears the message and resets the delay to 5 minutes for any later failure. (Task 4.)

## File map

| File | Responsibility |
|---|---|
| `scripts/probe.ts`, `scripts/probe-lib.ts` (new) | One-shot check of every Unified login call; prints a safe summary |
| `src/worker/ig/client.ts` | Unified login client |
| `src/worker/ig/fake.ts` | Demo client, same interface |
| `src/worker/token.ts` | `getAccessToken`, `tokenHash` only |
| `src/worker/collector.ts` | Placeholder account, back-off gate, client creation |
| `src/worker/db.ts` | Account helpers for placeholder and back-off |
| `src/shared/schedule.ts` | `backoffMinutes` |
| `migrations/0005_backoff.sql` (new) | Two columns on `account` |
| `docs/SETUP.md`, `docs/RESUME-AFTER-META-RESTRICTION.md`, `scripts/spike.ts` | Docs and the spike for Unified login |

Tasks run in order.

---

### Task 1: Probe script

**Files:** Create `scripts/probe.ts`, `scripts/probe-lib.ts`, `tests/shared/probe.test.ts`. Modify `package.json` (script `"probe": "tsx scripts/probe.ts"`).

**Interfaces — Produces** (`scripts/probe-lib.ts`, pure, no network):
```ts
export const PROBE_BASE = 'https://graph.facebook.com/v27.0';
export interface ProbeResult { name: string; ok: boolean; detail: string }
/** Safe one-line summary of a Graph response: never includes tokens, captions, comment text or usernames other than the account's own. */
export function summarise(name: string, status: number, body: unknown): ProbeResult;
export function formatReport(results: ProbeResult[]): string;
```

`summarise` rules: an `error` object → `ok: false`, detail `error <code>[/<subcode>]: <message>` with the message passed through `scrubSecrets` (import from `src/worker/ig/client.ts`) and cut to 200 characters. Otherwise `ok: true` with a detail by shape: a `data` array → `<n> item(s); keys: <sorted keys of the first item>`; insights (`data[0].name` present) → `metrics: <names>` and, when `total_value.breakdowns[0].results` exists, `; breakdown values: <dimension values>`; an object without `data` → `keys: <sorted keys>`. A non-object body → `ok: false`, `non-JSON response (HTTP <status>)`.

- [ ] **Step 1: Failing tests** (`tests/shared/probe.test.ts`):
  - `summarise('accounts', 200, {data:[{id:'1',username:'me'}]})` → `{ name: 'accounts', ok: true, detail: '1 item(s); keys: id, username' }`.
  - `summarise('x', 400, {error:{code:190,error_subcode:463,message:'Error validating access token: access_token=SECRET123 expired'}})` → `ok: false`, detail starts `error 190/463:` and contains `access_token=[redacted]` and not `SECRET123`.
  - `summarise('media insights', 200, {data:[{name:'views',values:[{value:5}]},{name:'reach',values:[{value:4}]}]})` → detail `metrics: views, reach`.
  - an account-insights body with `total_value.breakdowns[0].results` holding `FOLLOWER` and `NON_FOLLOWER` → detail `metrics: views; breakdown values: FOLLOWER, NON_FOLLOWER`.
  - `summarise('comments', 200, {data:[{id:'1',text:'private words',username:'someone',like_count:2,timestamp:'t'}]})` → detail `1 item(s); keys: id, like_count, text, timestamp, username` and does not contain `private words` or `someone`.
  - `summarise('x', 502, null)` → `{ ok: false, detail: 'non-JSON response (HTTP 502)' }`.
  - `formatReport` prints one line per result starting `OK  ` or `FAIL`, then a last line `N of M calls succeeded`.
- [ ] **Step 2:** Run `npx vitest run tests/shared/probe.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3:** Implement `probe-lib.ts`, then `probe.ts`: load the token as `scripts/spike.ts` does (environment, then `.dev.vars`; exit 1 with a message if missing); call in order and stop the account-dependent calls if the first fails: (1) `accounts` `/me/assigned_instagram_accounts?fields=id,username`; (2) `profile` `/{id}?fields=id,username,followers_count,follows_count,media_count`; (3) `media` `/{id}/media?fields=id,timestamp,media_type,media_product_type,caption,permalink,thumbnail_url&limit=5`; (4) `media insights` for the newest media, with the metric list `metricsFor` would use for its product type (export `metricsFor` from the client if needed); (5) `account views (follower_type)` and (6) `account views (follow_type)` on `/{id}/insights` with `metric=views&period=day&metric_type=total_value` for the last 24 hours; (7) `comments` `/{media-id}/comments?fields=id,text,username,like_count,timestamp&limit=5`. Also print the usage header names present on the first response (names and numeric values only). Print `formatReport`. Exit code 0 even when calls fail (the report is the result).
- [ ] **Step 4:** Run the test, `npm test`, `npm run typecheck`. Expected: PASS. Do not run `npm run probe` yourself (no token in the worktree).
- [ ] **Step 5:** Commit: `feat: probe script for Unified login calls`.

### Task 2: Unified login client and token handling

**Files:** Modify `src/worker/ig/client.ts`, `src/worker/ig/fake.ts`, `src/worker/token.ts`, `src/worker/collector.ts` (client creation and the removed refresh call only), `src/worker/env.ts`, `scripts/spike.ts`. Tests: `tests/worker/ig-client.test.ts`, `ig-fake.test.ts`, `token.test.ts`, `collector-real.test.ts`, `collector.test.ts`; fixtures `tests/fixtures/me.json` (replace with `profile.json`), new `assigned-accounts.json`, `assigned-accounts-two.json`, `assigned-accounts-none.json`.

**Interfaces — Produces:**
```ts
// client.ts
export const GRAPH_BASE = 'https://graph.facebook.com/v27.0';
export class RealInstagramClient implements InstagramClient {
  constructor(token: string, opts?: { igUserId?: string | null; preferredUserId?: string | null; fetchFn?: typeof fetch });
}
// InstagramClient loses refreshToken(); the other five methods keep their signatures.
// me() resolves the account ID if it is not known (spec section 3 rules), remembers it on the instance, then reads the profile.
// recentMedia() and accountViewsByFollowType() resolve the ID the same way when it is not known.
// token.ts
export async function tokenHash(token: string): Promise<string>;          // sha-256 hex (the existing sha256Hex, exported)
export function getAccessToken(env: Env): string;                          // env.IG_ACCESS_TOKEN, else throws IgError('token', 'No Instagram access token configured. Run `npx wrangler secret put IG_ACCESS_TOKEN`.')
// env.ts: add IG_USER_ID?: string
// collector.ts: makeClient(env, db, now) passes account.ig_user_id and env.IG_USER_ID to the client.
```
Removed: `refreshToken`, `maybeRefreshToken`, `encryptToken`, `decryptToken`, `adoptEnvToken`, reads and writes of `token_enc` / `token_expires_at` / `token_checked_at`, and their tests. `TOKEN_ENC_KEY` stays in `Env` (ignored) so existing deployments do not break.

- [ ] **Step 1: Failing tests.**
  - `ig-client.test.ts` (stub `fetchFn` recording URLs):
    - `me()` with no ID known requests `…graph.facebook.com/v27.0/me/assigned_instagram_accounts` with `fields=id,username`, then `/v27.0/1789?fields=id,username,followers_count,follows_count,media_count`; result `id: '1789'`, `username: 'creator'`, counts from the fixture.
    - `me()` with `igUserId: '1789'` makes one request (no lookup).
    - no assigned account → throws `IgError` kind `permission` with the spec message; two accounts and no preference → kind `other` with the spec message; two accounts with `preferredUserId` equal to the second → uses the second.
    - `recentMedia(5)` requests `/v27.0/1789/media` with the same `fields` as before and `limit=5`.
    - `accountViewsByFollowType` requests `/v27.0/1789/insights` and tries `breakdown=follower_type` first, then `follow_type` when the first has no results.
    - `mediaInsights` and `mediaComments` request `/v27.0/{media-id}/insights` and `/v27.0/{media-id}/comments`.
    - no request URL anywhere contains `graph.instagram.com`.
    - existing error-mapping tests (190 → token, 10 → permission, 100/33 → not_found, rate-limit codes, metric removal) still pass against the new paths.
  - `token.test.ts`: `getAccessToken({IG_ACCESS_TOKEN: 'EAAx'})` returns `'EAAx'`; with none it throws `IgError` kind `token` with the message above; `tokenHash('a')` is a 64-character hex string and differs from `tokenHash('b')`. Delete the encryption and refresh tests.
  - `collector-real.test.ts`: update the mocked Graph API to the new host, version and paths (`/me/assigned_instagram_accounts`, `/1789`, `/1789/media`, `/1789/insights`); its existing assertions about captured REELS and FEED posts stay; add: after the first run `account.ig_user_id` is `'1789'`, and a second run makes no `assigned_instagram_accounts` request.
  - `collector.test.ts` / `ig-fake.test.ts`: remove `refreshToken` expectations; everything else unchanged.
- [ ] **Step 2:** Run `npm test`. Expected: the new and changed tests FAIL.
- [ ] **Step 3:** Implement. Notes: keep `scrubSecrets`, `parse`, usage parsing and error mapping as they are; the profile's ID comes from `body.id`; `upsertAccount` already stores `ig_user_id`. In `scripts/spike.ts` replace raw `/me/insights` with `/{id}/insights` using the ID from `client.me()`.
- [ ] **Step 4:** Run `npm test`, `npm run typecheck`. Expected: PASS, with no reference to `graph.instagram.com`, `refresh_access_token` or `ig_refresh_token` left in `src/` or `scripts/` (search and report the result).
- [ ] **Step 5:** Commit: `feat: switch the Instagram client to Unified login`.

### Task 3: Record first-run errors

**Files:** Modify `src/worker/db.ts`, `src/worker/collector.ts`. Tests: `tests/worker/collector.test.ts`, `tests/worker/api.test.ts`.

**Interfaces — Produces:**
```ts
// db.ts
/** Returns the id of the first account row, inserting a placeholder (ig_user_id NULL) when the table is empty. */
export async function ensureAccountRow(db: D1Database, now: number): Promise<number>;
```
`runTick` calls it before `tick` for non-demo runs, so `setTickStatus` always has a row.

- [ ] **Step 1: Failing tests:**
  - empty database, client whose `me()` throws `IgError('token', 'bad token access_token=SECRET')`: after `runTick`, the `account` table has one row with `ig_user_id` null, `last_error` containing `bad token` and `[redacted]` and not `SECRET`, and `last_tick_at` equal to the run time; `GET /api/health` returns that `lastError` and `ok: false`.
  - same start, client whose `me()` throws a plain `Error('fetch failed')` (outage): `last_error` contains `fetch failed`.
  - next run with a working client: the same row (same id) now has `ig_user_id` set and `last_error` null; the table still has exactly one row.
  - demo mode with an empty database: unchanged behaviour (the existing demo tests pass).
- [ ] **Step 2:** Run `npx vitest run tests/worker/collector.test.ts tests/worker/api.test.ts`. Expected: new tests FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm test`, `npm run typecheck`. Expected: PASS.
- [ ] **Step 5:** Commit: `fix: record and show errors from the very first run`.

### Task 4: Back-off after blocking errors

**Files:** Create `migrations/0005_backoff.sql`. Modify `src/shared/schedule.ts`, `src/worker/db.ts`, `src/worker/collector.ts`. Tests: `tests/shared/schedule.test.ts`, `tests/worker/collector.test.ts`, `tests/worker/api.test.ts`, `tests/worker/schema.test.ts`.

**Interfaces — Consumes:** `ensureAccountRow` (Task 3), `tokenHash`, `getAccessToken` (Task 2). **Produces:**
```ts
// schedule.ts
export function backoffMinutes(step: number): 5 | 30 | 60;   // step 1 → 5, 2 → 30, 3 and above → 60
// db.ts
export interface AccountState { id: number; ig_user_id: string | null; token_env_hash: string | null; backoff_until: number | null; backoff_step: number; last_error: string | null }
export async function accountState(db: D1Database): Promise<AccountState | null>;
export async function startBackoff(db: D1Database, id: number, now: number, reason: string): Promise<void>; // step+1, until = now + backoffMinutes(step+1) min, last_error = `<reason> Instagram calls are paused until <YYYY-MM-DD HH:MM> UTC.`, last_tick_at = now
export async function clearBackoff(db: D1Database, id: number): Promise<void>;                               // step 0, until NULL
export async function adoptTokenHash(db: D1Database, id: number, hash: string): Promise<void>;                // stores the hash and clears back-off
```
Migration:
```sql
ALTER TABLE account ADD COLUMN backoff_until INTEGER;
ALTER TABLE account ADD COLUMN backoff_step INTEGER NOT NULL DEFAULT 0;
```
`runTick` order for non-demo runs: `ensureAccountRow`; compute `tokenHash(env.IG_ACCESS_TOKEN)` when set, and if it differs from the stored hash call `adoptTokenHash`; else if `now < backoff_until` return a report with no captures and `error` equal to the stored `last_error`, touching nothing; else run the tick. After the tick: blocking error (spec section 5 definition) → `startBackoff` with the scrubbed reason, and do not also call `setTickStatus`; recent-posts call succeeded → `clearBackoff`, then `setTickStatus` as today.

- [ ] **Step 1: Failing tests:**
  - `schedule.test.ts`: `backoffMinutes(1)` 5, `(2)` 30, `(3)` 60, `(9)` 60.
  - `schema.test.ts`: `account` has `backoff_until` and `backoff_step`.
  - `collector.test.ts` with a counting stub client and `IG_ACCESS_TOKEN: 'A'`:
    - token error at T: `backoff_step` 1, `backoff_until` = T + 5 min, `last_error` ends `Instagram calls are paused until <that time> UTC.`; runs at T+1, T+2, T+4 min make zero client calls, return `error` equal to the stored message, and leave `last_tick_at` at T.
    - run at T+5 min calls the client once; failing again → step 2, until +30 min; failing again at that time → step 3, +60; again → still 60.
    - during a pause, a run with `IG_ACCESS_TOKEN: 'B'` calls the client immediately; on success `backoff_step` is 0, `backoff_until` null, `last_error` null.
    - recent-posts failing with kind `permission` (account already known) starts back-off; failing with kind `other` does not.
    - a comments failure of kind `permission` does not start back-off and leaves `last_error` null.
    - a first run failing with a plain `Error` (outage) starts back-off.
    - success after two failures, then a later failure → step is 1 again (5 min).
    - demo mode: a failing fake never sets back-off columns.
  - `api.test.ts`: `POST /api/refresh` during a pause returns `ok: true`, `skipped: false`, `newMedia: []` and `error` equal to the pause message, and the stub client was not called. (The existing 15-second throttle test still passes.)
- [ ] **Step 2:** Run `npm test`. Expected: new tests FAIL.
- [ ] **Step 3:** Implement. Format the time in UTC as `YYYY-MM-DD HH:MM`.
- [ ] **Step 4:** Run `npm test`, `npm run typecheck`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat: back off after token, permission and rate-limit errors`.

### Task 5: Documentation

**Files:** Modify `docs/SETUP.md`, `docs/RESUME-AFTER-META-RESTRICTION.md`, `README.md` if it names the old setup.

- [ ] **Step 1:** `docs/SETUP.md`: section 1 table (drop `TOKEN_ENC_KEY` as required; note it is ignored if set; token row says Unified login and "starts with EAA"); section 3 rewritten for "API setup with Unified login" (business portfolio required; create a login configuration with `instagram_basic`, `instagram_manage_insights`, `instagram_manage_comments`; choose a non-expiring token if offered; invite and accept the Instagram tester; Generate token, shown once; no automatic refresh, so an expired token needs a new one); add "Check your token: `npm run probe`" with what a good report looks like; section 4 spike notes; section 5 deploy commands without the encryption key; section 8 troubleshooting: add "Instagram calls are paused until …" (what it means, that a new token resumes immediately), "No Instagram account is assigned…", "Several Instagram accounts…" with `IG_USER_ID`; remove the stored-token decryption entry. Replace the official-docs links with the Unified login pages listed in the spec's sources.
- [ ] **Step 2:** `docs/RESUME-AFTER-META-RESTRICTION.md`: mark the hardening section as done by this plan, correct the cause (the token was the right kind for the app; the code targeted the Instagram Login host), and replace the `IGAA` instructions with the Unified login steps.
- [ ] **Step 3:** Search the repo for `IGAA`, `instagram_business_`, `graph.instagram.com`, `TOKEN_ENC_KEY` and fix or justify each remaining mention in the report.
- [ ] **Step 4:** Commit: `docs: setup and troubleshooting for Unified login`.

### Task 6: Deploy, verify, resume (controller with the owner; not an implementer task)

- [ ] **Step 1:** Final whole-branch review; fix P0/P1; full `npm test`, `npm run typecheck`; merge per the owner's choice.
- [ ] **Step 2 (owner):** token in `.dev.vars`; `npm run probe`; share the report. Expected: all seven lines `OK`, or a clear error to act on (for example a missing permission). If the views breakdown or comment fields differ from the code's assumptions, fix before deploying.
- [ ] **Step 3:** `npm run db:migrate:remote` (applies `0005_backoff.sql`), `npx wrangler secret put IG_ACCESS_TOKEN` (owner), `npm run deploy` with the schedule still paused. Press Refresh on the live home page once: expect "Capture healthy" or a specific error. One manual call, not a loop.
- [ ] **Step 4:** Only after Step 3 succeeds: restore `"triggers": { "crons": ["* * * * *"] }`, `npm run deploy`, and watch `npx wrangler tail` for three runs plus the `account` row (`username` set, `last_error` null, `backoff_step` 0).
- [ ] **Step 5:** Test with a throwaway post, per `docs/RESUME-AFTER-META-RESTRICTION.md` section 6.

## Later list

- Read the token's expiry from Meta and warn before it lapses.
- Pick up the post-detail later list.
