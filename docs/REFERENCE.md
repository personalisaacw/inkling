# Reference

Extras for the curious. You do not need anything here to get set up. If a step failed, see [TROUBLESHOOTING.md](TROUBLESHOOTING.md).

## Unified login vs Instagram Login

Inkling uses Meta's **Instagram API with Unified login**. Its calls go to `https://graph.facebook.com` and its token starts with `EAA`. It does not use "Instagram API with Instagram Login" (`graph.instagram.com`, tokens starting with `IGAA`). A token of that kind will not work here.

## Phase 0 spike

Do this before trusting the minute split. The spike answers one question with your real account: does Instagram update the account-level follower / non-follower split fast enough for the dashboard's per-minute "Estimated follower split"?

Run the spike only after a probe where every line is `OK`, except at most one of the two breakdown lines. It stops itself on a token, permission or rate-limit error, stops calling a breakdown name after its first error, and stops after three samples in a row with an error, so a broken setup cannot repeat failing calls for the full 90 minutes.

1. Create `.dev.vars` in the repo root (it is gitignored):
   ```
   IG_ACCESS_TOKEN=paste-your-token-here
   ```
   (The probe reads the same file.)
2. Publish a test post (a Reel or photo) on the account.
3. Right after posting, run:
   ```bash
   npm run spike                                # newest post, every 60 s for 90 min
   npm run spike -- --media <media-id> --minutes 90 --interval 60   # options
   ```
   Keep the terminal open for the whole run. It writes `spike-output/<media-id>.csv` (gitignored) and prints a summary at the end. It never prints the token.

What to look for in the summary:

1. **How soon the post's counters change.** If views move within a few minutes, minute-level post curves are meaningful.
2. **Which breakdown name works**, `follow_type` or `follower_type`. The app detects the working one on its first account poll and remembers it. This tells you which one your account returns.
3. **Whether the account split changes with sub-day windows.** The spike asks for the split from the post time to now, once a minute. If the numbers move during the first hour, the minute-level estimate is viable. If they stay frozen (daily refresh only), treat the split as coarse and rely on the exact per-minute totals.

Go / no-go: **go** if counters move within minutes and the split changes during the hour. Otherwise keep using the exact numbers and treat the split as indicative only. You can tune what counts as a "breakout" minute with `BREAKOUT_MULTIPLIER` in `src/shared/metrics.ts` (default 1.5). It is compiled into the Worker, so after changing it run `npm run deploy`.

CPU time per cron run is the other Phase 0 question. Check it after deploying (see Free-plan limits below).

## Free-plan limits

**Workers CPU.** One run per minute is 1,440 cron runs a day, well within the free plan. Each run is kept small to stay under the free CPU limit. If you see "Exceeded CPU Time Limits" errors in the Worker's Metrics or in `npx wrangler tail`, upgrade to Workers Paid ($5/month). No code changes are needed.

**D1 rows read (5 million rows read per day).** Every capture and every page load reads rows from D1, and the free plan stops queries once the daily count is used up. Inkling's queries all go through the primary key or an index (the `0003_indexes.sql` migration adds the extra indexes, and a test fails if a hot query would scan a whole table), so normal use stays far below the cap.

The web app keeps reads low on purpose. The posts list, status and account overview reload when you open or refocus the page, when you press **Refresh**, and every 15 minutes as a backstop. A post page refreshes every minute only while that post is under an hour old. Detection of new posts runs every minute in the background regardless.

To check usage, go to the Cloudflare dashboard, **Storage & Databases** > **D1** > your database > **Metrics**, and look at "Rows read" per day. If it ever approaches 5M, move to Workers Paid.

## Commands

| Command | What it does |
|---|---|
| `npm run demo` | Run the dashboard locally with fake data; the **Simulate new post** button adds a fake post |
| `npm run demo:reset` | Wipe and reseed the local demo data |
| `npm run probe` | Check every Instagram call with your token |
| `npm run spike` | Log one real post and the account split for 90 minutes |
| `npm run db:migrate:remote` | Create or update the tables in your Cloudflare database |
| `npm run deploy` | Build and deploy the Worker |
| `npm run wrangler` | Run `wrangler` (put its arguments after `--`) on your Cloudflare account with your `D1_DATABASE_ID` from `.env` (for example `d1 execute`) |
| `npx wrangler secret put <NAME>` | Store a secret on the deployed Worker |
| `npx wrangler tail` | Stream the Worker's live logs |
| `npm test` | Run the unit and worker tests |

## For developers

```bash
npm test                          # unit and worker tests
npx playwright install chromium   # one time
npm run test:e2e                  # starts the demo server itself and drives it in a browser
npm run dev                       # worker and web app together, with the demo environment
```

`.env` (also gitignored) holds `D1_DATABASE_ID` and `SITE_URL` for deploys and remote database commands; see `.env.example`. The demo needs no `.env` or `.dev.vars` at all; the demo environment allows API access by itself. `.dev.vars` is only used for the probe's and the spike's `IG_ACCESS_TOKEN`. If your `.dev.vars` holds a real token, run `npm test` without it (rename the file for the test run), because the test runner loads that file.

Never set `ALLOW_UNAUTHENTICATED` on a deployed Worker.

The Worker reads the token straight from the `IG_ACCESS_TOKEN` secret. It does not refresh or store the token. An older version of this app also used a `TOKEN_ENC_KEY` secret. The Worker now ignores it, so you do not need to create it, and it does no harm if it is still set.

### Values the Worker can read

| Value | Where you get it | Where it goes | Secret? |
|---|---|---|---|
| `IG_USER_ID` (optional) | Only needed if several Instagram accounts are assigned to your token | `npx wrangler secret put IG_USER_ID` | No, but there is no reason to publish it |
| `CF_ACCESS_TEAM_DOMAIN` | Zero Trust dashboard, your team domain, like `yourteam.cloudflareaccess.com` | `npx wrangler secret put CF_ACCESS_TEAM_DOMAIN` (a plain `vars` entry in `wrangler.jsonc` also works; it is not sensitive) | No |
| `CF_ACCESS_AUD` | Application Audience (AUD) tag of your Access application | `npx wrangler secret put CF_ACCESS_AUD` (or `vars`) | No, but keep it out of public repos |

## Login permissions and Access paths

Inkling needs `instagram_basic`, `instagram_manage_insights` and `instagram_manage_comments`. Meta's defaults also include `instagram_manage_messages`, `instagram_content_publish`, `ads_management` and `ads_read`. Inkling does not use them, and they can stay.

One self-hosted Access application covers two paths on your workers.dev hostname: `/api/*` and `/signin`. The app shell, the icons and `/og/*` stay public on purpose, so link previews (iMessage, Slack and so on) can show the preview image. No separate icon-bypass application is needed. The Worker also checks the Access token itself on every `/api/*` request, so requests that bypass Access are rejected.

## Check Access from the terminal

Read-only checks. Replace `<host>` with your workers.dev hostname:

```bash
curl -sI https://<host>/            # 200 (the app shell is public)
curl -s  https://<host>/ | grep -c og:image   # at least 1: the preview tags are in the page
curl -sI https://<host>/api/posts   # 302 to *.cloudflareaccess.com
curl -sI https://<host>/signin      # 302 to *.cloudflareaccess.com
```

`https://<host>/api/health` returns 503 until the Access step is done. After that it needs a browser session that has logged in through Access (curl gets a 302 to Access).

## Official Meta docs

Versions and menus change. These are the references this project follows.

- Platform overview and rate limits: https://developers.facebook.com/documentation/instagram-platform/overview
- Unified login: https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login
- Get started: https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/get-started
- Authentication and tokens: https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/authentication
- Permissions: https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/permissions
- Migrating from Instagram Login: https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/migration
- Media insights: https://developers.facebook.com/documentation/instagram-platform/reference/instagram-media/insights
- Account insights: https://developers.facebook.com/documentation/instagram-platform/api-reference/instagram-user/insights

## Glossary

- **Terminal command:** a line you type into the terminal window and run by pressing Enter. Copy each one exactly as printed.
- **Worker:** a small program that Cloudflare runs for you on the internet. Inkling is one Worker.
- **D1:** Cloudflare's database. Inkling keeps your post numbers in it.
- **Secret:** a value the Worker needs but that must stay private, such as your Instagram token. You store it with `wrangler secret put`, so it never goes into a file you share.
- **Token:** a long password-like string from Meta that lets the Worker read your Instagram data. Yours starts with `EAA`.
