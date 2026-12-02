# Gram Dash setup guide

This guide takes you from a fresh clone to a deployed, locked-down dashboard on your own Cloudflare account, reading your own Instagram account. Nothing here needs a paid plan to start.

**No keys need to be shared with anyone, including an AI assistant.** Every secret is typed directly into `wrangler secret put` (or into `.dev.vars`, which is gitignored) on your own machine. The Meta **App Secret** is not needed by this app; you never enter it anywhere.

Meta and Cloudflare rename dashboard menus often. Steps marked *(label may differ)* name a menu or button I could not verify against the live UI, so match by meaning.

## 1. What you'll need

| Value | Where you get it | Where it goes | Secret? |
|---|---|---|---|
| Cloudflare account | https://dash.cloudflare.com/sign-up (free) | `npx wrangler login` (opens a browser) | No (login is stored by wrangler) |
| D1 `database_id` | Printed by `npx wrangler d1 create ig-dashboard` | `database_id` of the top-level `d1_databases` entry in `wrangler.jsonc` | No |
| `IG_ACCESS_TOKEN` | Meta developer dashboard, Instagram API setup, "Generate token" (section 3) | `npx wrangler secret put IG_ACCESS_TOKEN` (deployed); `IG_ACCESS_TOKEN=...` in `.dev.vars` (local spike only) | **Yes** |
| `TOKEN_ENC_KEY` | You generate it: `openssl rand -base64 32` | `npx wrangler secret put TOKEN_ENC_KEY` | **Yes** |
| `CF_ACCESS_TEAM_DOMAIN` | Zero Trust dashboard, your team domain, like `yourteam.cloudflareaccess.com` | `npx wrangler secret put CF_ACCESS_TEAM_DOMAIN` (a plain `vars` entry in `wrangler.jsonc` also works; it is not sensitive) | No |
| `CF_ACCESS_AUD` | Application Audience (AUD) tag of your Access application (section 6) | `npx wrangler secret put CF_ACCESS_AUD` (or `vars`) | No, but keep it out of public repos |

`TOKEN_ENC_KEY` encrypts the refreshed Instagram token before it is stored in D1. Keep a copy somewhere safe. If you lose it or change it, the stored token becomes unreadable; recover with `npx wrangler secret put TOKEN_ENC_KEY` (new key), then `npx wrangler secret put IG_ACCESS_TOKEN` again with a valid token. The Worker then falls back to that secret and re-encrypts on the next refresh.

The demo (`npm run demo`) needs no `.dev.vars` at all; the demo environment allows API access by itself. `.dev.vars` is only used here for the spike's `IG_ACCESS_TOKEN`.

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

## 3. Instagram and Meta

Your Instagram account must be a **Professional** account (Creator or Business) and public. Switch in the Instagram app: Settings, then Account type and tools, then Switch to professional account *(label may differ)*.

1. Go to https://developers.facebook.com and log in. Register as a developer if asked *(label may differ)*.
2. **My Apps, then Create App** *(label may differ)*. Choose the use case for the **Instagram API with Instagram Login** (Meta also calls it "Instagram business login" or "Manage messaging and content on Instagram"; match by meaning) *(label may differ)*.
3. In the app dashboard, open the Instagram product's **API setup with Instagram login** page *(label may differ)*.
4. Make sure the app has these three permissions: `instagram_business_basic`, `instagram_business_manage_insights` and `instagram_business_manage_comments`.
5. Add your own Instagram account as a tester: **App roles, then Roles, then Add People, then Instagram Tester**, enter your Instagram username *(label may differ)*. Then accept the invite inside Instagram: Settings, then Website permissions (or Apps and websites), then Tester invites *(label may differ)*. Without this the token step fails while the app is in development mode.
6. Back on the API setup page, under "Generate access tokens", add your Instagram account and click **Generate token** *(label may differ)*. Log in and approve all three permissions. Copy the token to a safe place for the next steps.

The token is valid for 60 days. The Worker refreshes it automatically when fewer than 10 days remain and stores the refreshed one encrypted, so you normally enter it once.

Official docs (versions and menus change; these are the references this project follows):

- Business Login / tokens: https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/business-login
- Media insights: https://developers.facebook.com/documentation/instagram-platform/reference/instagram-media/insights
- Account insights: https://developers.facebook.com/documentation/instagram-platform/api-reference/instagram-user/insights
- Platform overview and rate limits: https://developers.facebook.com/documentation/instagram-platform/overview

## 4. Run the Phase 0 spike (do this before trusting the minute split)

The spike answers one question with your real account: does Instagram update the account-level follower / non-follower split fast enough for the dashboard's per-minute "Estimated follower split"?

1. Create `.dev.vars` in the repo root (it is gitignored):
   ```
   IG_ACCESS_TOKEN=paste-your-token-here
   ```
2. Publish a test post (a Reel or photo) on the account.
3. Right after posting, run:
   ```bash
   npm run spike                                # newest post, every 60 s for 90 min
   npm run spike -- --media <media-id> --minutes 90 --interval 60   # options
   ```
   Keep the terminal open for the whole run. It writes `spike-output/<media-id>.csv` (gitignored) and prints a summary at the end. It never prints the token.

What to look for in the summary:

1. **How soon the post's counters change.** If views move within a few minutes, minute-level post curves are meaningful.
2. **Which breakdown name works**, `follow_type` or `follower_type`. The app tries both; this tells you which one your account returns.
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
openssl rand -base64 32                     # prints a key; copy it
npx wrangler secret put TOKEN_ENC_KEY       # paste the key when prompted
npm run deploy
```

`wrangler secret put` may ask to create the Worker the first time; say yes. After `npm run deploy`, note the URL it prints: `https://ig-dashboard.<your-subdomain>.workers.dev`.

The cron trigger (every minute) is created by the deploy from `wrangler.jsonc`; there is nothing to schedule by hand. Within a minute or two, the home page shows the last capture. `https://<your-url>/api/health` returns 503 until section 6 is done; after that it needs a browser session that has logged in through Access (curl gets 401).

**Free plan limits.** One run per minute is 1,440 cron runs a day, well within the free plan. Each run is kept small to stay under the free CPU limit. If you see "Exceeded CPU Time Limits" errors in the Worker's Metrics or in `npx wrangler tail`, upgrade to Workers Paid ($5/month); no code changes are needed.

**D1 free-plan rows-read limit (5 million rows read per day).** Every capture and every page load reads rows from D1, and the free plan stops queries once the daily count is used up. Gram Dash's queries all go through the primary key or an index (the `0003_indexes.sql` migration adds the extra indexes, and a test fails if a hot query would scan a whole table), so normal use stays far below the cap. The web app keeps reads low on purpose: the posts list, status and account overview reload when you open or refocus the page, when you press **Refresh**, and every 15 minutes as a backstop; a post page refreshes every minute only while that post is under an hour old. Detection of new posts runs every minute in the background regardless. To check usage: Cloudflare dashboard, **Storage & Databases, then D1, then your database, then Metrics** *(label may differ)*, and look at "Rows read" per day. If it ever approaches 5M, move to Workers Paid.

## 6. Lock it down with Cloudflare Access

Until this is done the app **refuses API requests with a 503 `access_not_configured`**. That is intentional: it will never serve your data on a public URL by accident.

1. In the Cloudflare dashboard open **Workers & Pages, then your worker (ig-dashboard), then Settings, then Domains & Routes** and enable **Cloudflare Access** for the `workers.dev` route *(label may differ)*. If you can't find it, go to **Zero Trust, then Access, then Applications, then Add an application, then Self-hosted** and enter your workers.dev hostname *(label may differ)*. Zero Trust asks you to pick a team name the first time (free plan, up to 50 users).
2. Add a policy: action **Allow**, rule **Emails** equal to your own email address, and nothing else.
3. Copy the application's **Audience (AUD) tag** (Access applications, your app, Overview/Basic information) *(label may differ)*, and your team domain (`<team>.cloudflareaccess.com`, shown under Zero Trust Settings, Custom Pages or General) *(label may differ)*.
4. Store them and redeploy:
   ```bash
   npx wrangler secret put CF_ACCESS_AUD            # paste the AUD tag
   npx wrangler secret put CF_ACCESS_TEAM_DOMAIN    # e.g. yourteam.cloudflareaccess.com
   npm run deploy
   ```
5. Disable preview URLs for the Worker (Settings, Domains & Routes, Preview URLs, turn off) *(label may differ)* so there is no second, unprotected address.

Open your workers.dev URL in a private window: you should be asked for an email code first, then see the dashboard. The Worker also checks the Access token itself on every `/api/*` request, so requests that bypass Access (for example by hitting the Worker another way) are rejected.

## 7. Install on your iPhone

Open your workers.dev URL in **Safari**, log in through Access, tap **Share**, then **Add to Home Screen**. It opens full-screen like an app.

After the first day or two, check that signing in renews on the phone: when your Access session expires the app shows "Your sign-in expired" with a **Sign in again** button. Tap it and confirm you get the email-code page and then the dashboard again. If you get stuck on a blank or old screen instead, remove the app from the Home Screen and add it again.

## 8. Troubleshooting

- **Health shows an error about the token, or the status says "Capture error".** The token expired or was revoked. Generate a new token (section 3, step 6), then run `npx wrangler secret put IG_ACCESS_TOKEN` with it. That is enough: the Worker notices the new secret on its next tick, discards the old stored token and uses the new one. The status clears at that capture.
- **Health shows "stored token cannot be decrypted".** `TOKEN_ENC_KEY` was changed or lost. Put the key you want (`npx wrangler secret put TOKEN_ENC_KEY`), then put a valid token again (`npx wrangler secret put IG_ACCESS_TOKEN`).
- **503 `access_not_configured`.** Section 6 is not complete: `CF_ACCESS_AUD` (and `CF_ACCESS_TEAM_DOMAIN`) are not set on the deployed Worker. Set them and redeploy.
- **401 `unauthorized`.** The Access token did not verify: check that the AUD tag and team domain are exact, and that you are visiting through the Access-protected URL.
- **No posts appearing.** Posts are detected within a minute of publishing, but only if the account is Professional and the token has the basic and insights permissions. Check the home page status strip for a last error and make sure the cron ran (`last capture` on the home page).
- **See what the Worker is doing:** `npx wrangler tail` streams live logs, including cron runs and errors.
- **Top comments says a permission is needed.** The token was generated before `instagram_business_manage_comments` was added. Add that permission to the Meta app, generate a new token (section 3, step 6), then run `npx wrangler secret put IG_ACCESS_TOKEN` with it. Top comments fills in within 5 minutes. Nothing else in the dashboard is affected while this is missing.
