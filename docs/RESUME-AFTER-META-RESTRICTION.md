# Resume plan: after the Meta app restriction is lifted

Written 2026-12-03. Do these in order. Do not re-enable the schedule (step 4) before steps 1 to 3 are done.

## What happened

- The Meta app ("dance dashboard i") was restricted under Platform Term 7.e.i.2, a catch-all with no stated reason, about one to two weeks after it was created.
- Findings on 2026-12-03 (read-only checks of the live deployment):
  - The Worker `ig-dashboard` was first deployed 2026-11-13 and ran its scheduled job every minute.
  - The production D1 database has had its tables since 2026-11-13 and held **no account row, no posts and no captures**. The first call of every run (`/me`) failed, about 1,440 times a day for about three weeks.
  - When that first call fails there is no account row to store the error on, so the dashboard showed no error and retried every minute.
  - The token in the local `.dev.vars` starts with `EAA` (a Facebook Login token). This app uses the Instagram API with Instagram Login (`graph.instagram.com`), whose tokens start with `IGAA`. If the same kind of token was set on the Worker, every request was rejected as an invalid token. The Worker's secret cannot be read back, so this is an inference.
- Likely cause of the restriction: a new development-mode app sending a failing request every minute, around the clock. This is an inference; Meta gave no detail.

## What was done on 2026-12-03

- The schedule is **paused**: `wrangler.jsonc` has `"triggers": { "crons": [] }`, applied with `npx wrangler triggers deploy`. Verified by watching the live logs: last run 06:41 UTC, none after.
- The Worker itself is still deployed (the dashboard pages load; there is no data).
- The comments permission and a new token are on hold.

## While the app is restricted

- Submit the appeal (Developer Appeals page, or reply to the enforcement email from the app's Contact Email address). State that the app is a private, read-only dashboard for your own professional account with one user, that it was misconfigured with the wrong type of access token so its scheduled job sent a failing request about once a minute, and that the job has been stopped and the configuration corrected.
- Do not create a second app or developer account to work around the restriction.
- Do not generate tokens, add permissions or re-enable the schedule.

## After the restriction is lifted

### 1. Harden the code first (feature workflow, Path B: modify, no UI apart from one status line)

Goal: the app can never again fail silently every minute.

| Change | Where | Test that proves it |
|---|---|---|
| Record the error when the first `/me` call fails, even though no account row exists yet (create a placeholder account row, or store the error elsewhere), so the home page shows "Capture error" with the reason | `src/worker/collector.ts`, `src/worker/db.ts`, `GET /api/health` | Collector test: first run with a client whose `me()` throws leaves a stored error that `/api/health` returns |
| Back off on token errors: after a token error, do not call Instagram again until the token secret changes or a growing delay has passed (for example 5 min, 30 min, then hourly) | `src/worker/collector.ts`, `src/worker/token.ts` | Collector test: three ticks one minute apart after a token error make one Instagram call, not three; a changed token secret clears the back-off |
| Reject a token of the wrong type before any network call: a token that does not start with `IGAA` is reported as "This is not an Instagram Login token" and no request is sent | `src/worker/token.ts` or `src/worker/ig/client.ts` | Unit test with an `EAA…` token: no fetch is made and the stored error names the problem |
| Same back-off for a permission or "app restricted" style error on every call | `src/worker/collector.ts` | Collector test |

Also fold in the open items from the post-detail build if wanted: `snapshotAges` should skip snapshots with no view count (`src/web/routes/PostPage.tsx`); retake the two in-progress chart screenshots so the chart is in frame.

Local test note: `npm test` in this checkout fails 8 token tests when `.dev.vars` contains a real `IG_ACCESS_TOKEN`, because the test runner loads it. Remove that line (or the file) before running tests.

### 2. Generate the right token

- Meta developer dashboard, your app, Instagram product, **API setup with Instagram login** (section 3 of `docs/SETUP.md`).
- Permissions: `instagram_business_basic`, `instagram_business_manage_insights`, and `instagram_business_manage_comments` (for Top comments).
- Generate the token for your own Instagram account. **Check that it starts with `IGAA`.**
- The old token's first characters appeared in a test log on 2026-12-02; treat it as exposed and do not reuse it.

### 3. Set the token

```bash
npx wrangler secret put IG_ACCESS_TOKEN    # paste the IGAA… token when prompted
```

Replace or delete the `IG_ACCESS_TOKEN` line in the local `.dev.vars` too.

### 4. Re-enable the schedule and deploy

- In `wrangler.jsonc` restore `"triggers": { "crons": ["* * * * *"] }` and remove the PAUSED comment.
- `npm run db:migrate:remote` (a no-op if nothing is pending; `0004_comments.sql` was applied on 2026-12-02), then `npm run deploy`.

### 5. Verify within five minutes

- Home page status reads "Capture healthy" with a recent last capture.
- `npx wrangler d1 execute ig-dashboard --remote --command "SELECT username, last_error FROM account"` returns one row with your username and no error.
- `npx wrangler tail` shows a run each minute with no errors.
- If any of these fail, pause the schedule again (set `crons` to `[]`, `npx wrangler triggers deploy`) before investigating, so failing calls do not pile up.

### 6. Try it before a real reel

- **No Instagram at all:** `npm run demo` (fake data, "Simulate new post"). Port 8787 must be free, or run `npx wrangler dev --env demo --port 8799` after `npx vite build` and the demo migrate and seed steps in `package.json`.
- **Real pipeline, low stakes:** post one throwaway reel or photo and open its page. Expect: the header time, the stats band with numbers, the 15m chart stage filling in minute by minute, then 1h. Percentages, the metric bars and "Most similar post" stay empty until the dashboard has captured earlier posts itself; history from before the dashboard started is not available.
- Whether a "trial reel" (shown to non-followers only) appears through the API was not verified; check with one before relying on it.

## Still open from the post-detail build (later list)

- "75% match" squeezes the similar post's caption on the phone.
- The desktop chart panel stretches to the Traction panel's height.
- The Last 5 / Last 15 switch shows even with no earlier posts.
- In a post's first few minutes the "same age" comparison slightly flatters the new post (spec change).
- After a long capture outage, finished chart steps show zero, then one backlog spike.
- Check Cloudflare's per-run database query limit with 50 comments on several tracked posts.
- Traction, the mobile traction strip and capture gaps are unchanged; the owner will revisit them.
