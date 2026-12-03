# Unified login and collector hardening (design)

Date: 2026-12-03. Status: awaiting approval. Classification: modify, no new UI (the existing status line shows the messages), architectural.

## 1. Current state

- The Instagram client (`src/worker/ig/client.ts`) is written for "Instagram API with Instagram Login": host `https://graph.instagram.com/v26.0`, an `IGAA…` token, paths under `/me`, profile field `user_id`, and a 60-day token refreshed through `refresh_access_token?grant_type=ig_refresh_token` and stored encrypted (`src/worker/token.ts`, `TOKEN_ENC_KEY`).
- The owner's Meta app only offers "API setup with Unified login". Its token starts with `EAA` and is a system-user token for `https://graph.facebook.com`. The old host does not accept it. Instagram Login is not available to this app.
- Confirmed live on 2026-12-03 with the owner's token: `GET https://graph.facebook.com/v27.0/me/assigned_instagram_accounts?fields=id,username` returns exactly one account (`{"data":[{"id":"…","username":"…"}]}`). So the token is valid, `instagram_basic` is granted, and the account ID lookup works.
- Because of the mismatch, the deployed Worker failed its first call every minute from 2026-11-13 to 2026-12-03 (about 1,440 failing calls a day). The Meta app was restricted and later restored on appeal. The schedule is paused (`wrangler.jsonc` `crons: []`).
- Two code gaps let that happen silently:
  - With no account row yet, `setTickStatus` (`src/worker/db.ts`) has no row to store the error on, so the home page showed "No capture yet" and no error.
  - There is no back-off. A token error aborts the run and the next run retries one minute later, forever.
- What depends on the parts being changed: `src/worker/collector.ts` (`makeClient`, `maybeRefreshToken`, first-run `me()`), `src/worker/ig/fake.ts` (implements the same interface), `scripts/spike.ts` (uses `GRAPH_BASE` and raw `/me/insights`), `GET /api/health`, `POST /api/refresh`, `docs/SETUP.md`, and the tests `tests/worker/ig-client.test.ts`, `collector-real.test.ts`, `collector.test.ts`, `token.test.ts`, `ig-fake.test.ts`, with fixtures in `tests/fixtures/`.
- Running `npm test` in a checkout whose `.dev.vars` holds a real `IG_ACCESS_TOKEN` fails 8 token tests, because the test runner loads the file. Work in a worktree without `.dev.vars`.

## 2. Change list

| Keep | Change | Add | Remove |
|---|---|---|---|
| Capture schedule, gap recording, rate-limit guard, comments isolation (a comments failure never fails a run), demo mode and the fake client's behaviour | Client host, version, paths, profile field and permission names (section 3) | Account ID lookup on first run, stored in `account.ig_user_id` (the column exists) | Token refresh: `refreshToken` on the client interface, `maybeRefreshToken`, and the encrypted stored-token path (`encryptToken`, `decryptToken`, reads of `token_enc`) |
| Shapes of `GET /api/health`, `GET /api/posts`, `GET /api/posts/:id`, `POST /api/refresh` | `getAccessToken` returns the `IG_ACCESS_TOKEN` secret, or a clear error when it is missing | First-run errors are recorded and shown (section 4) | The need for `TOKEN_ENC_KEY` (the secret can stay set; it is ignored) |
| Detection of a changed `IG_ACCESS_TOKEN` secret (`token_env_hash`) | `scripts/spike.ts` uses the new paths | Back-off after blocking errors (section 5) | |
| Existing columns (`token_enc`, `token_expires_at`, `token_checked_at` stay in the schema, unused) | `docs/SETUP.md` section 3 and troubleshooting, for Unified login | A probe script, `npm run probe`, that checks every call once and never prints the token | |

Every Keep row is covered by existing tests that must stay green, except tests of removed behaviour, which are deleted with it.

## 3. Unified login mapping

Base: `https://graph.facebook.com/v27.0`. Token passed as today.

| Purpose | Old call | New call |
|---|---|---|
| Find the account | (none; `/me` was the account) | `GET /me/assigned_instagram_accounts?fields=id,username` |
| Profile | `GET /me?fields=user_id,username,followers_count,follows_count,media_count` | `GET /{ig-user-id}?fields=id,username,followers_count,follows_count,media_count` |
| Recent posts | `GET /me/media?fields=…&limit=N` | `GET /{ig-user-id}/media?fields=…&limit=N` (same fields) |
| Post insights | `GET /{media-id}/insights?metric=…` | unchanged path |
| Account views split | `GET /me/insights?metric=views&period=day&metric_type=total_value&breakdown=…&since&until` | `GET /{ig-user-id}/insights?…` (same parameters; detect `follower_type` first, then `follow_type`, and remember the one that works: section 5) |
| Comments | `GET /{media-id}/comments?fields=id,text,username,like_count,timestamp&limit=50` | unchanged path |
| Token refresh | `GET graph.instagram.com/refresh_access_token` | none |

Permissions in the Meta login configuration: `instagram_basic`, `instagram_manage_insights` (not in the default configuration; must be added), `instagram_manage_comments`. Meta also lists `instagram_manage_messages` in the default Unified login configuration; this app does not use it and it can be left in.

Account lookup rules:
- Exactly one assigned account: use it.
- None: error, kind `permission`, message `No Instagram account is assigned to this access token. Connect your professional account in the Meta app's Unified login setup.`
- More than one: use the one whose ID equals the optional `IG_USER_ID` variable; if that is unset or matches none, error, kind `other`, message `Several Instagram accounts are assigned to this token. Set IG_USER_ID to the one to track.`
- Once `account.ig_user_id` is stored, later runs use it and do not repeat the lookup.

Not settled by Meta's pages, so the code stays tolerant and the probe reports what the live API does: the name of the views breakdown; the comment fields; per-type metric support; the rate-limit header names (both known names are already read).

## 4. First-run errors

At the start of every real (non-demo) run, if there is no account row, insert a placeholder (`ig_user_id` null). `upsertAccount` already adopts a placeholder. Any failure is then stored in `last_error` and returned by `/api/health`, and the home page shows it.

## 5. Back-off

Revised 2026-12-03 after the Task 4 review showed the first definition still let some failures repeat every minute (a missing insights permission on the account-views call; a Meta outage once the account is known).

Calls are in two groups. **Account-level calls:** the account lookup, profile, recent posts, account views. **Post calls:** post insights. Comments are neither: a comments failure is never counted and never pauses, with one exception listed below (a dead token).

- A **hard failure** stops the run at once (no further Instagram call in that run) and starts or extends the pause. Hard failures are:
  - any failure before the account is known;
  - kind `token`, `permission` or `rate_limit` on any account-level call;
  - kind `token` or `rate_limit` on post insights (kind `permission` on post insights is a per-post condition, see below);
  - kind `not_found` on an account-level call (Graph uses it for "does not exist or missing permissions");
  - kind `token` on a comments call (the token is dead for every call).
- A **soft failure** is any other failure of an account-level call (network error, non-JSON body, kind `other`). The run continues. A run with at least one soft failure adds 1 to a streak; when the streak reaches 3 the run ends in a pause. This tolerates a brief network blip without losing five minutes of a post's first hour.
- Other post-insights failures (`permission`, `not_found`, `unsupported_metric`, `other`) keep today's behaviour: a capture gap on that post, with its own retry spacing, and the existing rules that mark a post complete (not found, or repeated failures of the final capture). They are not counted. Instagram can refuse insights for one post (for example a post from before the account became professional), and that must not pause the whole collector. A token-wide missing insights permission is still caught, because the account-views call fails with `permission` in the same run.
- The per-post bookkeeping (recording the gap, marking a post complete) happens before a hard failure stops the run, except a dead token, which stops the run before any per-post bookkeeping.
- A **clean run** (no hard and no soft failure) resets the streak, resets the pause step and clears the pause.
- Pause length: 5 minutes for the first pause, 30 for the second in a row, 60 for the third and later.
- `last_error` reads `<reason>. Instagram calls are paused until <YYYY-MM-DD HH:MM> UTC.` with exactly one full stop between (none is added when the reason already ends in `.`, `!` or `?`). The report of the run that starts a pause carries the same text in `error`.
- While paused, a run (scheduled or from the Refresh button) makes no Instagram call, leaves `last_tick_at` and `last_error` as they are, and its report's `error` is the stored message.
- The pause ends early, and the streak and step reset, when the `IG_ACCESS_TOKEN` secret or the `IG_USER_ID` variable changes (the stored hash covers both).
- Demo mode never pauses.
- Stored in four new `account` columns (migration `0005_backoff.sql`): `backoff_until INTEGER`, `backoff_step INTEGER NOT NULL DEFAULT 0`, `fail_streak INTEGER NOT NULL DEFAULT 0`, `views_breakdown TEXT` (see below).
- **Error-code mapping** (Graph error `code`, applied by the client): 190 and 102 map to `token`; 10 and 200 to 299 map to `permission`; 4, 17, 32, 613, 341, 368 and 80000 to 80014 map to `rate_limit`; code 100 keeps its own handling (subcode 33 is `not_found`; on an insights call it is `unsupported_metric`; otherwise `other`); everything else is `other` (so 80015 and 300 stay `other`).
- **Views breakdown memory.** `account.views_breakdown` holds the breakdown name that works (`follower_type` or `follow_type`). With a stored name the client makes one request with that name only, and a failure is thrown as usual. With none stored it tries `follower_type`; if that returns results it is done; if it returns empty results or fails with a non-hard error (anything but `token`, `permission`, `rate_limit`) it tries `follow_type`. A name that gets a valid response, even an empty one, is remembered (returned as `breakdown`, with null values if empty) when the other name fails softly; both names failing softly throws the second error, a hard error on either name is thrown, and two empty responses give nulls with no name. After a call that returns a non-null `breakdown` (whether or not the values are null), the collector stores it once. A soft failure of the account-views call while a name is stored clears it, so the next due poll detects again. Without this, a wrong first name would fail on every run and hold the collector at one run an hour.
- **Comments retry.** A post whose stored `comments_error` is `permission` has a comments interval of 60 minutes whatever its age (still never fetched after 3600 minutes), so a missing comments permission costs one call an hour per post, not one every 5 minutes.

Worst cases, against 1,440 failing calls a day before:
- Permanently bad token or missing permission: 1 call, then 1 after 5 minutes, 1 after 30, then 1 an hour: about 26 calls on the first day and 24 a day after.
- Permanent outage with the account known: three runs of account-level calls, then the same pause schedule, one run's worth of calls per window.

## 6. Out of scope

- Reading the token's expiry from Meta (the health field `tokenExpiresAt` stays null).
- Supporting Instagram Login alongside Unified login.
- The post-detail later list in `docs/RESUME-AFTER-META-RESTRICTION.md`.

## 7. Sources (Meta, read 2026-12-03)

- https://developers.facebook.com/documentation/instagram-platform/overview
- https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login
- https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/get-started
- https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/authentication
- https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/permissions
- https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/migration
- https://developers.facebook.com/documentation/instagram-platform/api-reference/instagram-user/insights
- https://developers.facebook.com/documentation/instagram-platform/reference/instagram-media/insights

## 8. Owner steps (not code)

1. In the Meta app's Unified login configuration, add `instagram_manage_insights` (and keep `instagram_basic`, `instagram_manage_comments`); prefer a non-expiring token if offered; regenerate the token.
2. `npx wrangler secret put IG_ACCESS_TOKEN`; put the same token in the local `.dev.vars`.
3. `npm run probe` and report what it prints (it never prints the token).
4. After deploy: restore the schedule, verify, test (plan Task 6).
