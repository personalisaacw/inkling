# Gram Dash setup guide

This guide takes you from a fresh clone to a deployed, locked-down dashboard on your own Cloudflare account, reading your own Instagram account. Nothing here needs a paid plan to start.

**No keys need to be shared with anyone, including an AI assistant.** Every secret is typed directly into `wrangler secret put` (or into `.dev.vars`, which is gitignored) on your own machine. The Meta **App Secret** is not needed by this app; you never enter it anywhere.

Meta and Cloudflare rename dashboard menus often. Steps marked *(label may differ)* name a menu or button I could not verify against the live UI, so match by meaning.

## 1. What you'll need

| Value | Where you get it | Where it goes | Secret? |
|---|---|---|---|
| Cloudflare account | https://dash.cloudflare.com/sign-up (free) | `npx wrangler login` (opens a browser) | No (login is stored by wrangler) |
| D1 `database_id` | Printed by `npx wrangler d1 create ig-dashboard` | `database_id` of the top-level `d1_databases` entry in `wrangler.jsonc` | No |
| `IG_ACCESS_TOKEN` | Meta developer dashboard, API setup with Unified login, "Generate token" (section 3). It starts with `EAA`. | `npx wrangler secret put IG_ACCESS_TOKEN` (deployed); `IG_ACCESS_TOKEN=...` in `.dev.vars` (local probe and spike only) | **Yes** |
| `IG_USER_ID` (optional) | Only needed if several Instagram accounts are assigned to your token (section 8) | `npx wrangler secret put IG_USER_ID` | No, but there is no reason to publish it |
| `CF_ACCESS_TEAM_DOMAIN` | Zero Trust dashboard, your team domain, like `yourteam.cloudflareaccess.com` | `npx wrangler secret put CF_ACCESS_TEAM_DOMAIN` (a plain `vars` entry in `wrangler.jsonc` also works; it is not sensitive) | No |
| `CF_ACCESS_AUD` | Application Audience (AUD) tag of your Access application (section 6) | `npx wrangler secret put CF_ACCESS_AUD` (or `vars`) | No, but keep it out of public repos |

The Worker reads the token straight from the `IG_ACCESS_TOKEN` secret. It does not refresh or store the token. An older version of this app also used a `TOKEN_ENC_KEY` secret; the Worker now ignores it, so you do not need to create it, and it does no harm if it is still set.

The demo (`npm run demo`) needs no `.dev.vars` at all; the demo environment allows API access by itself. `.dev.vars` is only used here for the probe's and the spike's `IG_ACCESS_TOKEN`. If your `.dev.vars` holds a real token, run `npm test` without it (rename the file for the test run); the test runner loads that file.

## 2. Try it without keys

You can run everything with fake data, no Meta or Cloudflare account needed.

```bash
npm install
npm run demo          # builds, creates the local demo DB, seeds 8 posts, starts http://localhost:8787
```

Open http://localhost:8787. You should see a "Demo data" badge and a **Simulate new post** button that adds a fake post and shows the live card. `npm run demo:reset` wipes and reseeds the local demo data.

In another terminal:

```bash
npm test              # unit and worker tests
npx playwright install chromium   # one time
npm run test:e2e      # starts the demo server itself and drives it in a browser
```

## 3. Instagram and Meta (API setup with Unified login)

This app uses Meta's **Instagram API with Unified login**. Its calls go to `https://graph.facebook.com` and its token starts with `EAA`. It does not use "Instagram API with Instagram Login" (`graph.instagram.com`, tokens starting with `IGAA`); a token of that kind will not work here.

Your Instagram account must be a **Professional** account (Creator or Business) and public. Switch in the Instagram app: Settings, then Account type and tools, then Switch to professional account *(label may differ)*.

1. Go to https://developers.facebook.com and log in. Register as a developer if asked *(label may differ)*.
2. **My Apps, then Create App** *(label may differ)*. Choose the use case that manages messaging and content on Instagram; match by meaning *(label may differ)*.
3. In the app dashboard, open the Instagram product's **API setup with Unified login** page *(label may differ)*.
4. A business portfolio is required for this setup. Create one or pick yours when asked. Whether your Instagram account must belong to the same business portfolio is not confirmed by Meta's pages; if the token step cannot find your account, check this first.
5. Create a login configuration *(label may differ)* with these three permissions: `instagram_basic`, `instagram_manage_insights` and `instagram_manage_comments`. `instagram_manage_insights` is not in the default configuration, so add it by hand. Without it the post and account insights calls fail. Meta's default configuration also includes `instagram_manage_messages`; this app does not use it, and it can be left in.
6. Add your own Instagram account as a tester: **App roles, then Roles, then Add People, then Instagram Tester**, enter your Instagram username *(label may differ)*. Then accept the invite inside Instagram: Settings, then Website permissions (or Apps and websites), then Tester invites *(label may differ)*. Without this the token step can fail while the app is in development mode.
7. Back on the API setup page, click **Generate token** *(label may differ)* and approve the permissions. The token is shown **once**. Copy it to a safe place for the next steps. If you can choose how long the token lasts, choose one that does not expire. Which expiry options Meta offers is not verified here.

**There is no automatic refresh.** The Worker uses the token you give it until it stops working. When it expires or is revoked, generate a new one and run `npx wrangler secret put IG_ACCESS_TOKEN` again (section 8).

### Check your token

Before you deploy, check that every call the app makes works with your token. This makes one real request per call to Meta and prints a short report. It never prints the token.

```bash
npm run probe
```

It reads `IG_ACCESS_TOKEN` from the environment, or from `.dev.vars` if the environment has none. To pass the token without saving it in your shell history:

```bash
read -s IG_ACCESS_TOKEN && export IG_ACCESS_TOKEN
npm run probe
```

(Paste the token and press Enter; nothing is shown on screen.) The report has seven result lines (account lookup, profile, media, media insights, account views with `follower_type`, account views with `follow_type`, comments), ending with `N of M calls succeeded`, plus a progress line at the start and usage lines. A line starting with `OK` passed; a line starting with `FAIL` names the call and the error Meta returned. With no posts, the media insights and comments checks are skipped. With no assigned account, the probe stops after one line. The probe checks the first assigned account only.

The probe tries the account views call with two breakdown names (`follower_type` and `follow_type`) because Meta's pages do not settle which one is right. On its first account poll the app works out which of the two names Meta accepts and remembers it. One `FAIL` on that pair is fine. If both `FAIL`, do not deploy; share the report. Any other `FAIL` should be fixed before you deploy; the usual causes are in section 8.

Official docs (versions and menus change; these are the references this project follows):

- Platform overview and rate limits: https://developers.facebook.com/documentation/instagram-platform/overview
- Unified login: https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login
- Get started: https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/get-started
- Authentication and tokens: https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/authentication
- Permissions: https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/permissions
- Migrating from Instagram Login: https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/migration
- Media insights: https://developers.facebook.com/documentation/instagram-platform/reference/instagram-media/insights
- Account insights: https://developers.facebook.com/documentation/instagram-platform/api-reference/instagram-user/insights

## 4. Run the Phase 0 spike (do this before trusting the minute split)

The spike answers one question with your real account: does Instagram update the account-level follower / non-follower split fast enough for the dashboard's per-minute "Estimated follower split"?

Run the spike only after a probe where every line is `OK`, except at most one of the two breakdown lines. It stops itself on a token, permission or rate-limit error, stops calling a breakdown name after its first error, and stops after three samples in a row with an error, so a broken setup cannot repeat failing calls for the full 90 minutes.

1. Create `.dev.vars` in the repo root (it is gitignored):
   ```
   IG_ACCESS_TOKEN=paste-your-token-here
   ```
   (The probe in section 3 reads the same file.)
2. Publish a test post (a Reel or photo) on the account.
3. Right after posting, run:
   ```bash
   npm run spike                                # newest post, every 60 s for 90 min
   npm run spike -- --media <media-id> --minutes 90 --interval 60   # options
   ```
   Keep the terminal open for the whole run. It writes `spike-output/<media-id>.csv` (gitignored) and prints a summary at the end. It never prints the token.

What to look for in the summary:

1. **How soon the post's counters change.** If views move within a few minutes, minute-level post curves are meaningful.
2. **Which breakdown name works**, `follow_type` or `follower_type`. The app detects the working one on its first account poll and remembers it; this tells you which one your account returns.
3. **Whether the account split changes with sub-day windows.** The spike asks for the split from the post time to now, once a minute. If the numbers move during the first hour, the minute-level estimate is viable. If they stay frozen (daily refresh only), treat the split as coarse and rely on the exact per-minute totals.

Go / no-go: **go** if counters move within minutes and the split changes during the hour; otherwise keep using the exact numbers and treat the split as indicative only. You can tune what counts as a "breakout" minute with `BREAKOUT_MULTIPLIER` in `src/shared/metrics.ts` (default 1.5). It is compiled into the Worker, so after changing it run `npm run deploy`.

CPU time per cron run is the other Phase 0 question; check it after deploying (section 5, free-plan note).

## 5. Deploy to Cloudflare

```bash
npx wrangler login
npx wrangler d1 create ig-dashboard
```

Copy the `database_id` it prints into the top-level `d1_databases` entry of `wrangler.jsonc` (replace `00000000-0000-0000-0000-000000000000`). Leave the `demo` environment alone.

```bash
npm run db:migrate:remote           # creates the tables in your D1 database
npx wrangler secret put IG_ACCESS_TOKEN     # paste the token when prompted
npm run deploy
```

`wrangler secret put` may ask to create the Worker the first time; say yes. After `npm run deploy`, note the URL it prints: `https://ig-dashboard.<your-subdomain>.workers.dev`.

The cron trigger (every minute) is created by the deploy from the `triggers` entry in `wrangler.jsonc`; there is nothing to schedule by hand. (If that entry holds `"crons": []`, the schedule is paused and the Worker only runs when you press **Refresh** on the home page.) Once the schedule is on, within a minute or two, the home page shows the last capture. `https://<your-url>/api/health` returns 503 until section 6 is done; after that it needs a browser session that has logged in through Access (curl gets a 302 to Access).

**Free plan limits.** One run per minute is 1,440 cron runs a day, well within the free plan. Each run is kept small to stay under the free CPU limit. If you see "Exceeded CPU Time Limits" errors in the Worker's Metrics or in `npx wrangler tail`, upgrade to Workers Paid ($5/month); no code changes are needed.

**D1 free-plan rows-read limit (5 million rows read per day).** Every capture and every page load reads rows from D1, and the free plan stops queries once the daily count is used up. Gram Dash's queries all go through the primary key or an index (the `0003_indexes.sql` migration adds the extra indexes, and a test fails if a hot query would scan a whole table), so normal use stays far below the cap. The web app keeps reads low on purpose: the posts list, status and account overview reload when you open or refocus the page, when you press **Refresh**, and every 15 minutes as a backstop; a post page refreshes every minute only while that post is under an hour old. Detection of new posts runs every minute in the background regardless. To check usage: Cloudflare dashboard, **Storage & Databases, then D1, then your database, then Metrics** *(label may differ)*, and look at "Rows read" per day. If it ever approaches 5M, move to Workers Paid.

## 6. Lock it down with Cloudflare Access

Until this is done the app **refuses API requests with a 503 `access_not_configured`**. That is intentional: it will never serve your data on a public URL by accident.

You need **one** self-hosted Access application that covers two paths on your workers.dev hostname: `/api/*` and `/signin`. The app shell, the icons and `/og/*` stay public on purpose, so link previews (iMessage, Slack and so on) can show the preview image. Your data lives behind `/api/*`, so it stays protected. No separate icon-bypass application is needed.

1. In the Cloudflare dashboard go to **Zero Trust, then Access, then Applications, then Add an application, then Self-hosted** *(label may differ)*. Zero Trust asks you to pick a team name the first time (free plan, up to 50 users).
2. Enter your workers.dev hostname and add two paths to the same application: `/api/*` and `/signin`.
3. Add a policy: action **Allow**, rule **Emails** equal to your own email address, and nothing else.
4. Copy that application's **Audience (AUD) tag** (Access applications, your app, Overview/Basic information) *(label may differ)*, and your team domain (`<team>.cloudflareaccess.com`, shown under Zero Trust Settings, Custom Pages or General) *(label may differ)*.
5. Store them and redeploy:
   ```bash
   npx wrangler secret put CF_ACCESS_AUD            # paste that application's AUD tag
   npx wrangler secret put CF_ACCESS_TEAM_DOMAIN    # e.g. yourteam.cloudflareaccess.com
   npm run deploy
   ```
6. Disable preview URLs for the Worker (Settings, Domains & Routes, Preview URLs, turn off) *(label may differ)* so there is no second, unprotected address.

Verify with read-only checks (replace `<host>` with your workers.dev hostname):

```bash
curl -sI https://<host>/            # 200 (the app shell is public)
curl -s  https://<host>/ | grep -c og:image   # at least 1: the preview tags are in the page
curl -sI https://<host>/api/posts   # 302 to *.cloudflareaccess.com
curl -sI https://<host>/signin      # 302 to *.cloudflareaccess.com
```

Then open your workers.dev URL in a private window. The page loads and, being signed out, says "Sign in to see your posts" with a **Sign in** button. The button goes to `/signin`, which asks for an email code through Access and brings you back to the same page. The Worker also checks the Access token itself on every `/api/*` request, so requests that bypass Access (for example by hitting the Worker another way) are rejected.

## 7. Install on your iPhone

Open your workers.dev URL in **Safari**, tap **Sign in** and log in through Access, then tap **Share**, then **Add to Home Screen**. It opens full-screen like an app.

After the first day or two, check that signing in renews on the phone: when your Access session expires the app shows "Sign in to see your posts" with a **Sign in** button. Tap it and confirm you get the email-code page and then the same page again. If you get stuck on a blank or old screen instead, remove the app from the Home Screen and add it again.

## 8. Troubleshooting

- **The status says "Capture error".** The badge shows for any stored error, so read the message beside it. If it is about the token, the token expired or was revoked. Generate a new token (section 3, step 7), check it with `npm run probe`, then run `npx wrangler secret put IG_ACCESS_TOKEN` with it. The Worker notices the new secret on its next run.
- **"... Instagram calls are paused until YYYY-MM-DD HH:MM UTC."** This keeps a broken setup from sending failing requests every minute. The Worker pauses at once after: any failure before your account has been found (including an outage, a missing token secret, or "Several Instagram accounts"); a token, permission, rate-limit or "does not exist" error on the account lookup, profile, recent posts or account views calls; a token or rate-limit error on a post's insights; a token error on comments. It also pauses when three runs in a row have any other failure on those account calls, for example a Meta outage. A permission error on one post's insights or on comments does not pause. The first pause is 5 minutes, the next in a row 30, then 60. At about the time shown the next run tries again and, if it fails, starts a longer pause. A new `IG_ACCESS_TOKEN` or a changed `IG_USER_ID` ends the pause at the next run. A run with no such failure clears the count. While paused, a run (scheduled or from the Refresh button) makes no Instagram call and shows this message.
  If you fixed something on Meta's side and kept the same token, clear the pause by hand instead of waiting:
  ```bash
  npx wrangler d1 execute ig-dashboard --remote --command "UPDATE account SET backoff_until = NULL, backoff_step = 0, fail_streak = 0"
  ```
- **"No Instagram account is assigned to this access token."** The token does not give access to any Instagram account. In the Meta app's Unified login setup, connect your professional account, then generate a new token and set it. If it still fails, see the business portfolio note in section 3, step 4.
- **"Several Instagram accounts are assigned to this token."** The token covers more than one account and the Worker will not guess. Find the ID of the account you want to track (`npm run probe` prints no account IDs, so use Meta's Graph API Explorer or the app dashboard; where exactly is not verified here), then run `npx wrangler secret put IG_USER_ID` with it. A value that matches none of the assigned accounts gives the same error. The probe checks the first assigned account only.
- **Switching to a different Instagram account.** Once an account has been stored, changing `IG_USER_ID` or using a token for a different account does not switch accounts. To start over with another account, clear the stored account ID:
  ```bash
  npx wrangler d1 execute ig-dashboard --remote --command "UPDATE account SET ig_user_id = NULL, username = NULL, views_breakdown = NULL"
  ```
  The next run looks the account up again. Existing posts stay attached to the same row.
- **503 `access_not_configured`.** Section 6 is not complete: `CF_ACCESS_AUD` (and `CF_ACCESS_TEAM_DOMAIN`) are not set on the deployed Worker. Set them and redeploy.
- **401 `unauthorized`.** The Access token did not verify: check that the AUD tag and team domain are exact, and that you are visiting through the Access-protected URL.
- **No posts appearing.** Posts are detected within a minute of publishing, but only if the account is Professional and the token has the `instagram_basic` and `instagram_manage_insights` permissions. Check the home page status strip for a last error, or whether the Worker is paused (see the message beside the status), and make sure the cron ran (`last capture` on the home page).
- **See what the Worker is doing:** `npx wrangler tail` streams live logs, including cron runs and errors.
- **Top comments says a permission is needed.** The token was generated before `instagram_manage_comments` was added to the login configuration. Add that permission there, generate a new token (section 3, step 7), then run `npx wrangler secret put IG_ACCESS_TOKEN` with it. After the new token is set, Top comments fills in within an hour for posts under 60 hours old. Nothing else in the dashboard is affected while this is missing.
- **Follower split stays empty while the status says Capture healthy.** The app may have remembered the breakdown name that returns no data. Run `npm run probe`. If the other `account views` line shows breakdown values, clear the remembered name so the app detects again: `npx wrangler d1 execute ig-dashboard --remote --command "UPDATE account SET views_breakdown = NULL"`.
