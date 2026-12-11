# Troubleshooting

Only open this if a step in [SETUP.md](SETUP.md) failed. Find the message or symptom you see.

## Setup problems

### Node is older than 22.12

If `node -v` prints a lower number (for example `v18.19.0`), install the current LTS from https://nodejs.org, close the terminal, open a new one and check again. Wrangler, the Cloudflare tool used in the guide, will not run on an older Node.

If either `node -v` or `git --version` says "not found", the install did not finish.

### Database cannot be found or you do not have access

`npm run db:migrate:remote` or `npm run deploy` fails with an error saying the database cannot be found or you do not have access to it. You skipped the `database_id` step. Open `wrangler.jsonc` in any text editor and replace the `database_id` value already there (it belongs to someone else's database) with the one that `npx wrangler d1 create ig-dashboard` printed. Change only the `database_id` value, and optionally `name`. Leave `database_name` as `ig-dashboard`. Leave the `demo` environment alone.

### The token step cannot find your Instagram account

Meta's pages do not confirm whether your Instagram account must belong to the same business portfolio as the app. If the token step cannot find your account, check this first.

Also check that you accepted the Instagram Tester invite on instagram.com (not the phone app). Without it the token step can fail while the app is in development mode.

### Meta insists on a Redirect URL

Meta's docs mention an HTTPS **Redirect URL** in the login setup. This app does not use one. If Meta insists on one, any HTTPS web address you own should work, or the address your Worker will get when you deploy (`https://<name>.<your-subdomain>.workers.dev`, where `<name>` is `inkling` unless you changed it). You will not have that address yet. This is not verified.

### Where is the token expiry setting?

It is in the login configuration. Meta's docs do not list the options, and they do not say whether a "never expires" option exists. Pick the longest one offered. Whatever you pick, plan to make a new token one day (see [When your token stops working](SETUP.md#when-your-token-stops-working)).

## Reading the probe report

`npm run probe` makes one real request per call to Meta and prints a short report. It never prints the token.

It reads `IG_ACCESS_TOKEN` from the environment, or from `.dev.vars` if the environment has none. If it has neither, it prints this and stops:

```
IG_ACCESS_TOKEN not found. Put IG_ACCESS_TOKEN=... in .dev.vars (gitignored) or set it in the environment.
```

The report has seven result lines (account lookup, profile, media, media insights, account views with `follower_type`, account views with `follow_type`, comments), ending with `N of M calls succeeded`. It also has a progress line at the start and usage lines. A line starting with `OK` passed. A line starting with `FAIL` names the call and the error Meta returned.

With no posts, the media insights and comments checks are skipped. With no assigned account, the probe stops after the account line and prints the message below. The probe checks the first assigned account only.

### FAIL accounts, token rejected

Meta rejected the token itself. Check that you copied the whole token and that it starts with `EAA`. A token starting `IGAA` is the wrong kind (see [Unified login vs Instagram Login](REFERENCE.md#unified-login-vs-instagram-login)). Generate a new token if needed.

### No Instagram account is assigned to this token

The probe prints this message, then an `OK accounts` line and `1 of 1 calls succeeded`. Your token works, but Meta found no Instagram account for it. In the Meta app's Unified login setup, connect your professional account, then generate a new token and set it. If it still fails, see [The token step cannot find your Instagram account](#the-token-step-cannot-find-your-instagram-account).

### FAIL media insights or FAIL account views

With a permission error, your token was usually generated without `instagram_manage_insights`. In the Meta dashboard, add that permission to the login configuration, generate a new token and run `npm run probe` again.

### FAIL comments

The token was usually generated without `instagram_manage_comments`. Fix it the same way: add the permission to the login configuration, generate a new token and run the probe again.

### One account views line fails

The probe tries the account views call with two breakdown names (`follower_type` and `follow_type`) because Meta's pages do not settle which one is right. On its first account poll the app works out which of the two names Meta accepts and remembers it. One `FAIL` on that pair is fine.

If both `FAIL`, do not deploy. First re-check that `instagram_manage_insights` is on in the login configuration, generate a new token and run the probe again. If both still fail, open an issue on the GitHub repo with the report (it never contains your token).

Any other `FAIL` should be fixed before you deploy.

## After you deploy

### The status says "Capture error"

The badge shows for any stored error, so read the message beside it. If it is about the token, the token expired or was revoked. Generate a new token, check it with `npm run probe`, then run `npx wrangler secret put IG_ACCESS_TOKEN` with it. The Worker notices the new secret on its next run.

### Instagram calls are paused until a time

The full message is "... Instagram calls are paused until YYYY-MM-DD HH:MM UTC." This keeps a broken setup from sending failing requests every minute.

The Worker pauses at once after:

- any failure before your account has been found (including an outage, a missing token secret, or "Several Instagram accounts")
- a token, permission, rate-limit or "does not exist" error on the account lookup, profile, recent posts or account views calls
- a token or rate-limit error on a post's insights
- a token error on comments

It also pauses when three runs in a row have any other failure on those account calls, for example a Meta outage. A permission error on one post's insights or on comments does not pause.

The first pause is 5 minutes, the next in a row 30, then 60. At about the time shown the next run tries again and, if it fails, starts a longer pause. A new `IG_ACCESS_TOKEN` or a changed `IG_USER_ID` ends the pause at the next run. A run with no such failure clears the count. While paused, a run (scheduled or from the **Refresh** button) makes no Instagram call and shows this message.

If you fixed something on Meta's side and kept the same token, clear the pause by hand instead of waiting:

```bash
npx wrangler d1 execute ig-dashboard --remote --command "UPDATE account SET backoff_until = NULL, backoff_step = 0, fail_streak = 0"
```

### No Instagram account is assigned to this access token

The Worker shows this when the token does not give access to any Instagram account. Fix it the same way as the probe message: see [No Instagram account is assigned to this token](#no-instagram-account-is-assigned-to-this-token).

### Several Instagram accounts are assigned to this token

The token covers more than one account and the Worker will not guess. Find the ID of the account you want to track (`npm run probe` prints no account IDs, so use Meta's Graph API Explorer or the app dashboard; where exactly is not verified here). Then run `npx wrangler secret put IG_USER_ID` with it.

A value that matches none of the assigned accounts gives the same error. The probe checks the first assigned account only.

### Switching to a different Instagram account

Once an account has been stored, changing `IG_USER_ID` or using a token for a different account does not switch accounts. To start over with another account, clear the stored account ID:

```bash
npx wrangler d1 execute ig-dashboard --remote --command "UPDATE account SET ig_user_id = NULL, username = NULL, views_breakdown = NULL"
```

The next run looks the account up again. Existing posts stay attached to the same row.

### 503 access_not_configured

The Cloudflare Access step is not complete: `CF_ACCESS_AUD` (and `CF_ACCESS_TEAM_DOMAIN`) are not set on the deployed Worker. Set them with `npx wrangler secret put` and run `npm run deploy` again. Until then the Worker refuses API requests on purpose, so it never serves your data on a public URL by accident.

### 401 unauthorized

The Access token did not verify. Check that the AUD tag and team domain are exact, and that you are visiting through the Access-protected URL.

### No posts appearing

Posts are detected within a minute of publishing, but only if the account is Professional and the token has the `instagram_basic` and `instagram_manage_insights` permissions. Check the home page status strip for a last error, or whether the Worker is paused (see the message beside the status), and make sure the cron ran (`last capture` on the home page).

The cron trigger comes from the `triggers` entry in `wrangler.jsonc`. If that entry holds `"crons": []`, the schedule is paused and the Worker only runs when you press **Refresh** on the home page.

To see what the Worker is doing, run `npx wrangler tail`. It streams live logs, including cron runs and errors.

### Top comments says a permission is needed

The token was generated before `instagram_manage_comments` was added to the login configuration. Add that permission there, generate a new token, then run `npx wrangler secret put IG_ACCESS_TOKEN` with it. After the new token is set, Top comments fills in within an hour for posts under 60 hours old. Nothing else in the dashboard is affected while this is missing.

### Follower split stays empty while the status says Capture healthy

The app may have remembered the breakdown name that returns no data. Run `npm run probe`. If the other `account views` line shows breakdown values, clear the remembered name so the app detects again:

```bash
npx wrangler d1 execute ig-dashboard --remote --command "UPDATE account SET views_breakdown = NULL"
```

### The phone shows a blank or old screen

After the first day or two, check that signing in renews on the phone. When your Access session expires the app shows "Sign in to see your posts" with a **Sign in** button. Tap it and confirm you get the email-code page and then the same page again. If you get stuck on a blank or old screen instead, remove the app from the Home Screen and add it again.

### Exceeded CPU Time Limits

See [Free-plan limits](REFERENCE.md#free-plan-limits).
