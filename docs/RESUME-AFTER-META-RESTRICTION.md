# Resume plan: after the Meta app restriction is lifted

Written 2026-12-03, updated the same day. The restriction has been lifted on appeal, and the code hardening (old step 1) is done. What remains is the owner steps below. Do them in order. Do not re-enable the schedule (step 6) before the earlier steps are done.

## What happened

- The Meta app ("dance dashboard i") was restricted under Platform Term 7.e.i.2, a catch-all with no stated reason, about one to two weeks after it was created. It has since been restored on appeal.
- Findings on 2026-12-03 (read-only checks of the live deployment):
  - The Worker `ig-dashboard` was first deployed 2026-11-13 and ran its scheduled job every minute.
  - The production D1 database has had its tables since 2026-11-13 and held **no account row, no posts and no captures**. The first call of every run failed, about 1,440 times a day from 2026-11-13 to 2026-12-03.
  - When that first call fails there is no account row to store the error on, so the dashboard showed no error and retried every minute.
  - **Corrected cause:** the token (starts with `EAA`, Unified login) was the right kind for this app, which only offers "API setup with Unified login". The code was wrong: it targeted the Instagram Login host (`graph.instagram.com`) and `/me` paths, which do not accept that token, so every call failed with no visible error. An earlier version of this note blamed "the wrong type of token"; that was incorrect. A call to `/me/assigned_instagram_accounts` on `graph.facebook.com` with this token returned the account on 2026-12-03.
- Likely cause of the restriction: a new development-mode app sending a failing request every minute, around the clock. This is an inference; Meta gave no detail.

## What was done on 2026-12-03

- The schedule is **paused**: `wrangler.jsonc` has `"triggers": { "crons": [] }`, applied with `npx wrangler triggers deploy`. Verified by watching the live logs: last run 06:41 UTC, none after.
- The Worker itself is still deployed (the dashboard pages load; there is no data).
- The comments permission and a new token are on hold.

## While the app was restricted (done: the appeal succeeded)

- Submit the appeal (Developer Appeals page, or reply to the enforcement email from the app's Contact Email address). State that the app is a private, read-only dashboard for your own professional account with one user, that its code called the wrong API host so its scheduled job sent a failing request about once a minute, and that the job has been stopped and the code corrected.
- Do not create a second app or developer account to work around the restriction.
- Do not generate tokens, add permissions or re-enable the schedule.

## After the restriction is lifted

### 1. Harden the code first: DONE

Done by the plan `docs/superpowers/plans/2026-12-03-unified-login-hardening.md` (spec: `docs/superpowers/specs/2026-12-03-unified-login-hardening-design.md`):

- The client now uses Unified login: `https://graph.facebook.com/v27.0`, account found through `/me/assigned_instagram_accounts` (optional `IG_USER_ID` if several are assigned). No token refresh; the token is the `IG_ACCESS_TOKEN` secret and `TOKEN_ENC_KEY` is ignored.
- Errors from the very first run are recorded and shown on the home page.
- Back-off: The Worker pauses at once after: any failure before your account has been found (including an outage, a missing token secret, or "Several Instagram accounts"); a token, permission, rate-limit or "does not exist" error on the account lookup, profile, recent posts or account views calls; a token or rate-limit error on a post's insights; a token error on comments. It also pauses when three runs in a row have any other failure on those account calls, for example a Meta outage. A permission error on one post's insights or on comments does not pause. The first pause is 5 minutes, the next in a row 30, then 60. At about the time shown the next run tries again and, if it fails, starts a longer pause. A new `IG_ACCESS_TOKEN` or a changed `IG_USER_ID` ends the pause at the next run. A run with no such failure clears the count. The message ends `Instagram calls are paused until <YYYY-MM-DD HH:MM> UTC.` This needs migration `0005_backoff.sql` (step 4 below).
- To end a pause by hand when something was fixed on Meta's side with the same token: `npx wrangler d1 execute ig-dashboard --remote --command "UPDATE account SET backoff_until = NULL, backoff_step = 0, fail_streak = 0"`
- `npm run probe` checks every call once and never prints the token.

The `IGAA` check from the earlier plan is not needed: the right token starts with `EAA`.

Local test note: Run `npm test` with no real token in `.dev.vars`.

### 2. Generate the token (Unified login)

- Meta developer dashboard, your app, Instagram product, **API setup with Unified login** (section 3 of `docs/SETUP.md`).
- In the login configuration, add `instagram_manage_insights` (it is not in the default configuration). Keep `instagram_basic` and `instagram_manage_comments` (for Top comments).
- Generate the token for your own Instagram account. It is shown once. It starts with `EAA`. If you can pick a non-expiring token, do; which options exist is unverified.
- The old token's first characters appeared in a test log on 2026-12-02; treat it as exposed and do not reuse it.

### 3. Check the token

```bash
read -s IG_ACCESS_TOKEN && export IG_ACCESS_TOKEN
npm run probe
```

Paste the token when it waits (nothing is shown). Expect `OK` lines and `N of M calls succeeded`. Fix any `FAIL` (see `docs/SETUP.md` section 8) before going on, except one `FAIL` on the two account views lines; if both fail, do not deploy.

### 4. Apply the migration and set the token

```bash
npm run db:migrate:remote      # applies 0005_backoff.sql: adds backoff_until, backoff_step, fail_streak and views_breakdown to account
npx wrangler secret put IG_ACCESS_TOKEN    # paste the EAA... token when prompted
```

Replace or delete the `IG_ACCESS_TOKEN` line in the local `.dev.vars` too.

### 5. Deploy with the schedule still paused, then run once by hand

- Leave `"crons": []` in `wrangler.jsonc`, then `npm run deploy`.
- Open the live home page and press **Refresh** once. This makes a single capture run of about 10 to 15 Instagram calls; pressing it again within 15 seconds does nothing.
- Expect "Capture healthy" and a recent last capture. If it shows an error or a "paused until" message, fix that before step 6.

### 6. Re-enable the schedule and deploy

- In `wrangler.jsonc` restore `"triggers": { "crons": ["* * * * *"] }` and remove the PAUSED comment.
- `npm run deploy`.

### 7. Verify within five minutes

- Home page status reads "Capture healthy" with a recent last capture.
- `npx wrangler d1 execute ig-dashboard --remote --command "SELECT username, last_error, backoff_step, fail_streak, backoff_until, views_breakdown FROM account"` returns one row with your username, `last_error` null, `backoff_step` 0, `fail_streak` 0, `backoff_until` null and `views_breakdown` set to `follower_type` or `follow_type` (the one that worked), or still null if both names return no data yet for an account with no views in the window; it fills in on a later poll.
- `npx wrangler tail` shows a run each minute with no errors.
- If the follower split stays empty while the status says "Capture healthy", the app may have remembered the breakdown name that returns no data: run `npm run probe` and, if the other `account views` line shows breakdown values, clear it with `npx wrangler d1 execute ig-dashboard --remote --command "UPDATE account SET views_breakdown = NULL"` (see `docs/SETUP.md` section 8).
- If any of these fail, pause the schedule again (set `crons` to `[]`, `npm run deploy` or `npx wrangler triggers deploy`) before investigating, so failing calls do not pile up.

### 8. Try it before a real reel

- **No Instagram at all:** `npm run demo` (fake data, "Simulate new post"). Port 8787 must be free, or run `npx wrangler dev --env demo --port 8799` after `npx vite build` and the demo migrate and seed steps in `package.json`.
- **Real pipeline, low stakes (the final check):** post one throwaway reel or photo and open its page. Expect: the header time, the stats band with numbers, the 15m chart stage filling in minute by minute, then 1h. Percentages, the metric bars and "Most similar post" stay empty until the dashboard has captured earlier posts itself; history from before the dashboard started is not available.
- Whether a "trial reel" (shown to non-followers only) appears through the API was not verified; check with one before relying on it.

## Still open from the post-detail build (later list)

- "75% match" squeezes the similar post's caption on the phone.
- The desktop chart panel stretches to the Traction panel's height.
- The Last 5 / Last 15 switch shows even with no earlier posts.
- In a post's first few minutes the "same age" comparison slightly flatters the new post (spec change).
- After a long capture outage, finished chart steps show zero, then one backlog spike.
- Check Cloudflare's per-run database query limit with 50 comments on several tracked posts.
- Traction, the mobile traction strip and capture gaps are unchanged; the owner will revisit them.
