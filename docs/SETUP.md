# Inkling setup guide

This guide takes you from nothing to your own private dashboard that tracks your own Instagram account. You need an Instagram account and a computer where you can open a terminal and type commands. You do not need to be a developer. Everything here is free to start.

It has seven parts. Do them in order. Each part tells you what you need, about how long it takes, and what you should see when it worked.

**No keys need to be shared with anyone, including an AI assistant.** Every secret is typed directly into `wrangler secret put` (or into `.dev.vars`, which is gitignored) on your own machine. The Meta **App Secret** is not needed by this app; you never enter it anywhere.

Meta and Cloudflare rename dashboard menus often. Steps marked *(label may differ)* name a menu or button that was not checked against the live screen, so match by meaning.

New words (Worker, D1, secret, token, terminal command) are explained in the glossary at the end.

## Part 0: Before you start

**What you'll need:** a computer (Mac, Windows or Linux), an internet connection, a phone that can receive a text, and an email address. **About how long:** 20 minutes.

### Accounts you will create

All of these are free.

| Account | Why you need it |
|---|---|
| Facebook | Only because Meta makes you log in with one to register as a developer. You will not post on it. |
| Meta developer | Lets you create the app that reads your Instagram data. |
| Meta business portfolio | Meta requires the app to be owned by one. It is just a free container. |
| Cloudflare | Hosts the dashboard. |

You also need your Instagram account (Part 1 explains how to set it up).

### Install Node and git

Node runs the project's tools. Git downloads the project. Install the current LTS version of Node (22.12 or newer) from https://nodejs.org and git from https://git-scm.com.

Open a terminal and check both. On Windows, run every command in this guide in **Git Bash** (it is installed with Git for Windows), because later steps use `curl`, `grep` and `read -s`.

```bash
node -v
git --version
```

`node -v` must print `v22.12.0` or higher. If it prints a lower number (for example `v18.19.0`), install the current LTS from https://nodejs.org, close the terminal, open a new one and check again. Wrangler, the Cloudflare tool this guide uses, will not run on an older Node. `git --version` should print a version number. If either command says "not found", the install did not finish.

### Download the project

```bash
git clone https://github.com/personalisaacw/inkling.git
cd inkling
npm install
```

### Optional: try it with fake data

You can run everything with fake data, no Meta or Cloudflare account needed.

```bash
npm run demo          # builds, creates the local demo DB, seeds 8 posts, starts http://localhost:8787
```

Open http://localhost:8787. You should see a "Demo data" badge and a **Simulate new post** button that adds a fake post and shows the live card. `npm run demo:reset` wipes and reseeds the local demo data. Press Ctrl+C in the terminal to stop it.

**You should now see:** `node -v` printing 22.12 or higher, `git --version` printing a version, and an `inkling` folder with the project in it. If you ran the demo, a dashboard with fake posts at http://localhost:8787.

## Part 1: Instagram

**What you'll need:** your Instagram app on your phone. **About how long:** 5 minutes.

1. Your Instagram account must be a **Professional** account. Creator and Business both work. Switch in the Instagram app: Settings, then Account type and tools, then Switch to professional account *(label may differ)*.
2. The account must be **public**. Check this in Settings, under Account privacy *(label may differ)*, and turn off Private account.

You do not need a Facebook Page, and your Instagram does not need to be linked to one.

**You should now see:** your Instagram profile showing as a Professional account (it has a category label or a Professional dashboard), and not showing a lock icon.

## Part 2: Meta

**What you'll need:** your phone and email (Meta sends a confirmation code), and a computer with a browser. **About how long:** 30 minutes.

This app uses Meta's **Instagram API with Unified login**. Its calls go to `https://graph.facebook.com` and its token starts with `EAA`. It does not use "Instagram API with Instagram Login" (`graph.instagram.com`, tokens starting with `IGAA`); a token of that kind will not work here.

1. **Make a Facebook account** if you do not have one. It is needed only to register as a Meta developer. You do not need a Facebook Page.
2. **Register as a Meta developer.** Go to https://developers.facebook.com and log in with that Facebook account. Meta sends a confirmation code to your phone and email. Enter it to finish registering *(label may differ)*.
3. **Create a business portfolio.** It is required: the app must be owned by one. Create one when asked, or at https://business.facebook.com *(label may differ)*. Whether your Instagram account must belong to the same business portfolio is not confirmed by Meta's pages; if the token step cannot find your account, check this first.
4. **Create the app.** In the developer dashboard choose **My Apps, then Create App** *(label may differ)*. For the use case, pick **Manage messaging & content on Instagram**. Choose your business portfolio as the owner.
5. **Open the login setup.** In the App Dashboard go to **Use cases, then Manage messaging & content on Instagram, then Customize, then API setup with Unified login** *(label may differ)*.
6. **Create a login configuration.** Choose **Create new configuration**, then **Edit permissions**, and make sure these three are on: `instagram_basic`, `instagram_manage_insights` and `instagram_manage_comments`. `instagram_manage_insights` is not in the default list, so add it by hand. Without it the post and account insights calls fail. Meta's defaults also include `instagram_manage_messages`, `instagram_content_publish`, `ads_management` and `ads_read`. This app does not use them, and they can stay. Then choose **Use this configuration**.
   - **Token expiry** is chosen in this configuration. Meta's docs do not list the options, and they do not say whether a "never expires" option exists. Pick the longest one offered. Whatever you pick, plan to make a new token one day (Part 6).
   - Meta's docs also mention entering an HTTPS **Redirect URL** in this flow. This app does not use one. If Meta insists on one, any HTTPS web address you own, or the address your Worker will get in Part 3 (`https://<name>.<your-subdomain>.workers.dev`, where `<name>` is `inkling` unless you change it), should work. You do not have that address yet. This is not verified.
7. **Add yourself as an Instagram Tester.** Go to **App roles, then Roles, then Add People, then Instagram Tester**, and enter your Instagram username *(label may differ)*. Then accept the invite in Instagram **on the web** (instagram.com, not the phone app): Settings, then Website permissions, then Apps and websites, then Tester Invites *(label may differ)*. Without this the token step can fail while the app is in development mode.
8. **Generate the token.** Back on the API setup page, click **Generate token** *(label may differ)* and approve the permissions. The token is shown **once**. It starts with `EAA`. Copy it to a safe place such as a password manager for the next steps.

For your own account you do not need App Review and you do not need business verification. Standard Access is enough.

**There is no automatic refresh.** The Worker uses the token you give it until it stops working. When it expires or is revoked, generate a new one and run `npx wrangler secret put IG_ACCESS_TOKEN` again (Part 6).

### Check your token (the probe)

Before you deploy, check that every call the app makes works with your token. This makes one real request per call to Meta and prints a short report. It never prints the token.

```bash
npm run probe
```

It reads `IG_ACCESS_TOKEN` from the environment, or from `.dev.vars` if the environment has none. If it has neither, it prints this and stops:

```
IG_ACCESS_TOKEN not found. Put IG_ACCESS_TOKEN=... in .dev.vars (gitignored) or set it in the environment.
```

To pass the token without saving it in your shell history:

```bash
read -s IG_ACCESS_TOKEN && export IG_ACCESS_TOKEN
npm run probe
```

(Paste the token and press Enter; nothing is shown on screen.) On Windows, use Git Bash as set up in Part 0, or put the token in `.dev.vars` instead (the probe reads it).

The report has seven result lines (account lookup, profile, media, media insights, account views with `follower_type`, account views with `follow_type`, comments), ending with `N of M calls succeeded`, plus a progress line at the start and usage lines. A line starting with `OK` passed; a line starting with `FAIL` names the call and the error Meta returned. With no posts, the media insights and comments checks are skipped. With no assigned account, the probe stops after the account line and that message. The probe checks the first assigned account only.

How to read the lines:

- **The message "No Instagram account is assigned to this token."** means Meta accepted the token but found no Instagram account for it. See Reference, Troubleshooting, "No Instagram account is assigned to this access token."
- **`FAIL accounts`** means Meta rejected the token itself. Check that you copied the whole token and that it starts with `EAA`; a token starting `IGAA` is the wrong kind. Generate a new one if needed (Part 2 step 8).
- **`FAIL media insights` or `FAIL account views`** with a permission error usually means your token was generated without `instagram_manage_insights`. Go back to Part 2 step 6, add that permission to the configuration, generate a new token (step 8) and run the probe again.
- **`FAIL comments`** usually means the token was generated without `instagram_manage_comments`. Fix it the same way.
- The probe tries the account views call with two breakdown names (`follower_type` and `follow_type`) because Meta's pages do not settle which one is right. On its first account poll the app works out which of the two names Meta accepts and remembers it. One `FAIL` on that pair is fine. If both `FAIL`, do not deploy. First re-check that `instagram_manage_insights` is on in the configuration (Part 2 step 6), generate a new token and run the probe again. If both still fail, open an issue on the GitHub repo with the report (it never contains your token). Any other `FAIL` should be fixed before you deploy; the usual causes are in Reference, Troubleshooting.

**You should now see:** a report where every line starts with `OK`, except at most one of the two account views lines, ending with something like `7 of 7 calls succeeded` (or 6 of 7 with one breakdown line failing). If your account has no posts yet, you see fewer result lines, because the media insights and comments checks are skipped.

Official docs (versions and menus change; these are the references this project follows):

- Platform overview and rate limits: https://developers.facebook.com/documentation/instagram-platform/overview
- Unified login: https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login
- Get started: https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/get-started
- Authentication and tokens: https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/authentication
- Permissions: https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/permissions
- Migrating from Instagram Login: https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/migration
- Media insights: https://developers.facebook.com/documentation/instagram-platform/reference/instagram-media/insights
- Account insights: https://developers.facebook.com/documentation/instagram-platform/api-reference/instagram-user/insights

## Part 3: Cloudflare

**What you'll need:** the token from Part 2, and an email address for Cloudflare. **About how long:** 15 minutes.

1. **Sign up** at https://dash.cloudflare.com/sign-up (free). Then in your terminal, inside the `inkling` folder:
   ```bash
   npx wrangler login
   ```
   It opens a browser. Approve the login. Wrangler stores the login for you.
2. **Create the database.**
   ```bash
   npx wrangler d1 create ig-dashboard
   ```
   The name `ig-dashboard` is a historical name. You can keep it, and you should: `npm run db:migrate:remote` and the troubleshooting commands below all use it. The command prints a `database_id`. Copy it.
3. **Put your id in `wrangler.jsonc`.** This step is easy to miss and the deploy will not work without it. Open `wrangler.jsonc` in any text editor. In the top-level `d1_databases` entry, **replace the `database_id` that is already there** with the one you just copied. Change only the `database_id` value (and optionally `name`, below). Leave `database_name` as `ig-dashboard`. That id belongs to someone else's database, not yours. If you skip this, `npm run db:migrate:remote` or `npm run deploy` will fail with an error saying the database cannot be found or you do not have access to it. Leave the `demo` environment alone.

   Optionally change `name` at the top of the file. The name sets your address: the Worker lives at `https://<name>.<your-subdomain>.workers.dev`, so `inkling` gives `https://inkling.<your-subdomain>.workers.dev`.
4. **Create the tables, store the token, deploy.**
   ```bash
   npm run db:migrate:remote           # creates the tables in your D1 database
   npx wrangler secret put IG_ACCESS_TOKEN     # paste the token when prompted
   npm run deploy
   ```
   `wrangler secret put` may ask to create the Worker the first time; say yes. The first deploy may also ask you to choose a workers.dev subdomain; pick any name *(may happen)*. That subdomain becomes the hostname you use in Part 4. After `npm run deploy`, note the URL it prints: `https://<name>.<your-subdomain>.workers.dev`, where `<name>` is `inkling` unless you changed it.

The cron trigger (every minute) is created by the deploy from the `triggers` entry in `wrangler.jsonc`; there is nothing to schedule by hand. (If that entry holds `"crons": []`, the schedule is paused and the Worker only runs when you press **Refresh** on the home page.) Once the schedule is on, within a minute or two, the home page shows the last capture. `https://<your-url>/api/health` returns 503 until Part 4 is done; after that it needs a browser session that has logged in through Access (curl gets a 302 to Access).

The Worker reads the token straight from the `IG_ACCESS_TOKEN` secret. It does not refresh or store the token. An older version of this app also used a `TOKEN_ENC_KEY` secret; the Worker now ignores it, so you do not need to create it, and it does no harm if it is still set.

The other values the Worker can read:

| Value | Where you get it | Where it goes | Secret? |
|---|---|---|---|
| `IG_USER_ID` (optional) | Only needed if several Instagram accounts are assigned to your token (see Troubleshooting) | `npx wrangler secret put IG_USER_ID` | No, but there is no reason to publish it |
| `CF_ACCESS_TEAM_DOMAIN` | Zero Trust dashboard, your team domain, like `yourteam.cloudflareaccess.com` | `npx wrangler secret put CF_ACCESS_TEAM_DOMAIN` (a plain `vars` entry in `wrangler.jsonc` also works; it is not sensitive) | No |
| `CF_ACCESS_AUD` | Application Audience (AUD) tag of your Access application (Part 4) | `npx wrangler secret put CF_ACCESS_AUD` (or `vars`) | No, but keep it out of public repos |

**You should now see:** the deploy finishing and printing your `workers.dev` address. If you open it now, the page loads but shows no data and the API answers 503 `access_not_configured`. That is expected until Part 4 is done.

## Part 4: Lock it down with Cloudflare Access

**What you'll need:** the Worker address from Part 3 and your own email address. **About how long:** 15 minutes.

Cloudflare Access is a login gate in front of your data. Until you finish this part the app **refuses API requests with a 503 `access_not_configured`**. That is intentional: it will never serve your data on a public URL by accident. Never set `ALLOW_UNAUTHENTICATED` on a deployed Worker.

You need **one** self-hosted Access application that covers two paths on your workers.dev hostname: `/api/*` and `/signin`. The app shell, the icons and `/og/*` stay public on purpose, so link previews (iMessage, Slack and so on) can show the preview image. Your data lives behind `/api/*`, so it stays protected. No separate icon-bypass application is needed.

1. In the Cloudflare dashboard go to **Zero Trust, then Access, then Applications, then Add an application, then Self-hosted** *(label may differ)*. Zero Trust asks you to pick a team name the first time (free plan, up to 50 users).
2. Enter your workers.dev hostname and add two paths to the same application: `/api/*` and `/signin`.
3. Add a policy: action **Allow**, rule **Emails** equal to your own email address (for example `you@example.com`), and nothing else.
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

**You should now see:** the four curl checks giving 200, a number of at least 1, 302 and 302, and, in a private window, the "Sign in to see your posts" page. After you sign in with the email code, your posts and the last capture time.

## Part 5: Add it to your iPhone

**What you'll need:** your iPhone and the Worker address. **About how long:** 3 minutes.

Open your workers.dev URL in **Safari**, tap **Sign in** and log in through Access, then tap **Share**, then **Add to Home Screen**. It opens full-screen like an app.

After the first day or two, check that signing in renews on the phone: when your Access session expires the app shows "Sign in to see your posts" with a **Sign in** button. Tap it and confirm you get the email-code page and then the same page again. If you get stuck on a blank or old screen instead, remove the app from the Home Screen and add it again.

**You should now see:** an Inkling icon on your Home Screen that opens the dashboard full-screen.

## Part 6: When your token stops working

**What you'll need:** the Meta developer dashboard and your terminal. **About how long:** 10 minutes.

Tokens expire or get revoked. When that happens the status on the home page says "Capture error" and the message beside it mentions the token.

1. Generate a new token (Part 2, step 8).
2. Check it with `npm run probe` (Part 2).
3. Store it:
   ```bash
   npx wrangler secret put IG_ACCESS_TOKEN
   ```
   Paste the new token when prompted. The Worker notices the new secret on its next run, and a new token also ends any pause (see Troubleshooting).

**You should now see:** within a minute or two, the status on the home page going back to healthy and a fresh "last capture" time.

---

## Reference

### Phase 0 spike (do this before trusting the minute split)

The spike answers one question with your real account: does Instagram update the account-level follower / non-follower split fast enough for the dashboard's per-minute "Estimated follower split"?

Run the spike only after a probe where every line is `OK`, except at most one of the two breakdown lines. It stops itself on a token, permission or rate-limit error, stops calling a breakdown name after its first error, and stops after three samples in a row with an error, so a broken setup cannot repeat failing calls for the full 90 minutes.

1. Create `.dev.vars` in the repo root (it is gitignored):
   ```
   IG_ACCESS_TOKEN=paste-your-token-here
   ```
   (The probe in Part 2 reads the same file.)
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

CPU time per cron run is the other Phase 0 question; check it after deploying (see Free-plan limits).

### Troubleshooting

- **The status says "Capture error".** The badge shows for any stored error, so read the message beside it. If it is about the token, the token expired or was revoked. Generate a new token (Part 2, step 8), check it with `npm run probe`, then run `npx wrangler secret put IG_ACCESS_TOKEN` with it. The Worker notices the new secret on its next run.
- **"... Instagram calls are paused until YYYY-MM-DD HH:MM UTC."** This keeps a broken setup from sending failing requests every minute. The Worker pauses at once after: any failure before your account has been found (including an outage, a missing token secret, or "Several Instagram accounts"); a token, permission, rate-limit or "does not exist" error on the account lookup, profile, recent posts or account views calls; a token or rate-limit error on a post's insights; a token error on comments. It also pauses when three runs in a row have any other failure on those account calls, for example a Meta outage. A permission error on one post's insights or on comments does not pause. The first pause is 5 minutes, the next in a row 30, then 60. At about the time shown the next run tries again and, if it fails, starts a longer pause. A new `IG_ACCESS_TOKEN` or a changed `IG_USER_ID` ends the pause at the next run. A run with no such failure clears the count. While paused, a run (scheduled or from the Refresh button) makes no Instagram call and shows this message.
  If you fixed something on Meta's side and kept the same token, clear the pause by hand instead of waiting:
  ```bash
  npx wrangler d1 execute ig-dashboard --remote --command "UPDATE account SET backoff_until = NULL, backoff_step = 0, fail_streak = 0"
  ```
- **"No Instagram account is assigned to this access token."** The token does not give access to any Instagram account. In the Meta app's Unified login setup, connect your professional account, then generate a new token and set it. If it still fails, see the business portfolio note in Part 2, step 3.
- **"Several Instagram accounts are assigned to this token."** The token covers more than one account and the Worker will not guess. Find the ID of the account you want to track (`npm run probe` prints no account IDs, so use Meta's Graph API Explorer or the app dashboard; where exactly is not verified here), then run `npx wrangler secret put IG_USER_ID` with it. A value that matches none of the assigned accounts gives the same error. The probe checks the first assigned account only.
- **Switching to a different Instagram account.** Once an account has been stored, changing `IG_USER_ID` or using a token for a different account does not switch accounts. To start over with another account, clear the stored account ID:
  ```bash
  npx wrangler d1 execute ig-dashboard --remote --command "UPDATE account SET ig_user_id = NULL, username = NULL, views_breakdown = NULL"
  ```
  The next run looks the account up again. Existing posts stay attached to the same row.
- **503 `access_not_configured`.** Part 4 is not complete: `CF_ACCESS_AUD` (and `CF_ACCESS_TEAM_DOMAIN`) are not set on the deployed Worker. Set them and redeploy.
- **401 `unauthorized`.** The Access token did not verify: check that the AUD tag and team domain are exact, and that you are visiting through the Access-protected URL.
- **No posts appearing.** Posts are detected within a minute of publishing, but only if the account is Professional and the token has the `instagram_basic` and `instagram_manage_insights` permissions. Check the home page status strip for a last error, or whether the Worker is paused (see the message beside the status), and make sure the cron ran (`last capture` on the home page).
- **See what the Worker is doing:** `npx wrangler tail` streams live logs, including cron runs and errors.
- **Top comments says a permission is needed.** The token was generated before `instagram_manage_comments` was added to the login configuration. Add that permission there, generate a new token (Part 2, step 8), then run `npx wrangler secret put IG_ACCESS_TOKEN` with it. After the new token is set, Top comments fills in within an hour for posts under 60 hours old. Nothing else in the dashboard is affected while this is missing.
- **Follower split stays empty while the status says Capture healthy.** The app may have remembered the breakdown name that returns no data. Run `npm run probe`. If the other `account views` line shows breakdown values, clear the remembered name so the app detects again: `npx wrangler d1 execute ig-dashboard --remote --command "UPDATE account SET views_breakdown = NULL"`.

### Free-plan limits

**Workers CPU.** One run per minute is 1,440 cron runs a day, well within the free plan. Each run is kept small to stay under the free CPU limit. If you see "Exceeded CPU Time Limits" errors in the Worker's Metrics or in `npx wrangler tail`, upgrade to Workers Paid ($5/month); no code changes are needed.

**D1 free-plan rows-read limit (5 million rows read per day).** Every capture and every page load reads rows from D1, and the free plan stops queries once the daily count is used up. Inkling's queries all go through the primary key or an index (the `0003_indexes.sql` migration adds the extra indexes, and a test fails if a hot query would scan a whole table), so normal use stays far below the cap. The web app keeps reads low on purpose: the posts list, status and account overview reload when you open or refocus the page, when you press **Refresh**, and every 15 minutes as a backstop; a post page refreshes every minute only while that post is under an hour old. Detection of new posts runs every minute in the background regardless. To check usage: Cloudflare dashboard, **Storage & Databases, then D1, then your database, then Metrics** *(label may differ)*, and look at "Rows read" per day. If it ever approaches 5M, move to Workers Paid.

### Commands

| Command | What it does |
|---|---|
| `npm run demo` | Run the dashboard locally with fake data |
| `npm run demo:reset` | Wipe and reseed the local demo data |
| `npm run probe` | Check every Instagram call with your token |
| `npm run spike` | Log one real post and the account split for 90 minutes |
| `npm run db:migrate:remote` | Create or update the tables in your Cloudflare database |
| `npm run deploy` | Build and deploy the Worker |
| `npx wrangler secret put <NAME>` | Store a secret on the deployed Worker |
| `npx wrangler tail` | Stream the Worker's live logs |
| `npm test` | Run the unit and worker tests |

### For developers

In another terminal:

```bash
npm test              # unit and worker tests
npx playwright install chromium   # one time
npm run test:e2e      # starts the demo server itself and drives it in a browser
```

The demo needs no `.dev.vars` at all; the demo environment allows API access by itself. `.dev.vars` is only used for the probe's and the spike's `IG_ACCESS_TOKEN`. If your `.dev.vars` holds a real token, run `npm test` without it (rename the file for the test run); the test runner loads that file.

### Glossary

- **Terminal command:** a line you type into the terminal window and run by pressing Enter. Copy each one exactly as printed.
- **Worker:** a small program that Cloudflare runs for you on the internet. Inkling is one Worker.
- **D1:** Cloudflare's database. Inkling keeps your post numbers in it.
- **Secret:** a value the Worker needs but that must stay private, such as your Instagram token. You store it with `wrangler secret put`, so it never goes into a file you share.
- **Token:** a long password-like string from Meta that lets the Worker read your Instagram data. Yours starts with `EAA`.
