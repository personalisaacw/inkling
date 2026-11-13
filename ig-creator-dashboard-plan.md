# Instagram Creator Analytics Dashboard — Build Plan (Cloudflare-hosted)

**Goal:** A personal analytics tool for my own Instagram professional account. It captures what happens in the first hours after every post (minute by minute in hour 1, follower vs non-follower views) and grows into a fully custom growth dashboard. It's hosted online for free, so the laptop doesn't need to stay on. It's a website with a mobile layout I open in Safari, installable to the iPhone home screen.

**Decisions**
- **Hosting:** Cloudflare Workers Free plan (cron + API + website) with **D1** (serverless SQLite). $0/month.
- **Frontend:** responsive website + PWA (no native app, no App Store).
- **Language:** TypeScript everywhere.
- **Instagram:** Instagram API with Instagram Login (`graph.instagram.com`, **v26.0**), Standard Access (my own account, so no App Review).

---

## 1. The key constraint: read this first

What the Instagram API gives (per Meta's v26.0 reference):

| Need | API support | Notes |
|---|---|---|
| Per-post views, reach, likes, comments, shares, saves, total_interactions | ✅ `GET /{media-id}/insights` | Lifetime totals only. Snapshot them every minute and diff to get per-minute curves. |
| Per-post **follower vs non-follower** split | ❌ Not available at media level | Media insights only support the `action_type` and `story_navigation_action_type` breakdowns. |
| Account-level views/reach split by follower/non-follower | ✅ `GET /{ig-id}/insights?metric=views,reach&metric_type=total_value&breakdown=follow_type` | Account-wide (all content), `period=day`, `since`/`until` range. The docs spell the breakdown as both `follow_type` and `follower_type`, so test both. |
| New-post webhook | ❌ None for Instagram Login; no insights webhooks | Detect new posts by polling `/me/media` every minute. |
| Data freshness | ⚠️ Meta: metrics "may be delayed up to 48 hours" | Media counters often update within minutes, but this **must be measured** (Phase 0). |

**The approach**
1. **Exact:** per-post `views`, `reach`, and engagement, snapshotted on the schedule in §6 → minute-by-minute curves.
2. **Estimated follower split:** account-level `views` by follow type, snapshotted every 60s in hour 1. Each minute's change minus a **baseline rate** for older content (measured continuously by the 5-minute background check) is attributed to the new post, then scaled to match the post's exact view change. Labelled in the UI as *"estimated"*, with a per-minute quality flag.
3. Extra signals: reach vs views (rewatches), plus `follows` and `profile_visits` per post (how well non-follower discovery turns into follows).

If Phase 0 shows the account-level split doesn't refresh minute by minute, the fallback is the split at whatever cadence the API actually refreshes, with exact per-minute totals still in place.

---

## 2. Architecture

```
                         ┌──────────────────────── Cloudflare (Free plan) ─────────────────────────┐
                         │                                                                          │
  Instagram Graph API ◀──┤  Worker: collector  (Cron Trigger  "* * * * *"  → runs every minute)     │
  graph.instagram.com    │   1. detect new posts       GET /me/media?limit=5                         │
  v26.0                  │   2. capture due posts      GET /{media-id}/insights  (per schedule)      │
                         │   3. account split          GET /{ig-id}/insights  follow_type            │
                         │      (every 60s if a post is in hour 1, else every 5m baseline)           │
                         │   4. profile counts         GET /me?fields=followers_count,...            │
                         │   5. token refresh (daily check, refresh at ~50 days), usage heartbeat    │
                         │                │ raw JSON + parsed values                                 │
                         │                ▼                                                          │
                         │  D1 (SQLite)   posts · snapshots · derived minutes · tokens · usage       │
                         │                ▲                                                          │
                         │  Worker: web   Hono API (/api/*) + Static Assets (React SPA / PWA)        │
                         │                + Web Push on new post                                     │
                         │                ▲                                                          │
                         │  Cloudflare Access (Zero Trust free) → login required, only me            │
                         └────────────────┼─────────────────────────────────────────────────────────┘
                                          │  https://ig-dashboard.<me>.workers.dev
                        ┌─────────────────┴──────────────────┐
              ┌─────────▼──────────┐               ┌─────────▼──────────┐
              │ iPhone Safari / PWA │               │ Laptop browser      │
              │ mobile layout       │               │ multi-panel layout  │
              │ Add to Home Screen  │               │                     │
              │ + web push alerts   │               │                     │
              └─────────────────────┘               └─────────────────────┘
```

**Why two Workers**
- **collector** only runs on the cron and keeps every run tiny (fetch → store → exit) to stay under the 10 ms CPU limit.
- **web** serves the site and API. Heavy work (deltas, baselines, follower estimates, comparisons) runs here, when you open the dashboard, because each HTTP request gets its own 10 ms.
- They share one D1 database. Deploying the website never interrupts data capture.

**Website / PWA**
- One responsive React app: phone layout (single column, swipeable charts, live post card) and laptop layout (multi-panel grid).
- Safari → Share → *Add to Home Screen* gives a full-screen app icon. iOS 16.4+ supports **web push** for home-screen web apps, which is used for "new post detected — tracking started".
- Free HTTPS on `*.workers.dev`, or a custom domain later.

---

## 3. Tech stack

| Layer | Choice | Why |
|---|---|---|
| Monorepo | **pnpm + Turborepo** | Shared types, client, metrics |
| Runtime | **Cloudflare Workers** (TypeScript), **Wrangler** CLI | Free, always on, no server to manage |
| Scheduler | **Cron Trigger** `* * * * *` (1 of 5 allowed) | Every-minute heartbeat; schedule logic lives in code |
| Database | **Cloudflare D1** (SQLite) | 5M reads / 100k writes per day free, 5 GB storage |
| ORM / migrations | **Drizzle ORM** (`d1` driver) + `wrangler d1 migrations` | Typed schema |
| API | **Hono** + Zod validators + Hono RPC client | Tiny, Workers-native, typed end to end |
| Validation | **Zod v4.5+** in web worker; lightweight checks in collector | Zod ≥4.5 for lower memory. Keep the collector's CPU minimal. |
| Frontend | **Vite + React + TanStack Router**, served via Workers **Static Assets** | Static asset requests don't use Worker CPU |
| Styling | **Tailwind CSS** (mobile-first) + **shadcn/ui** | Phone + laptop layouts from one codebase |
| PWA | **vite-plugin-pwa** | Manifest, icons, service worker |
| Charts | **ECharts** (touch zoom, stacked areas) or **uPlot** | Smooth on mobile Safari |
| Data fetching | **TanStack Query**, refetch every 30s while a post is live | Simpler than SSE; cheap on requests |
| Push | Workers-compatible Web Push lib (VAPID via WebCrypto) | Sent from the web worker on new post |
| Auth | **Cloudflare Access** in front of the web worker (one-time PIN to my email) | No auth code to write; set a long session for the PWA |
| Secrets | `wrangler secret put` (IG app secret, encryption key, VAPID keys) | Token stored encrypted (AES-GCM) in D1 so it can be refreshed |
| Local dev | `wrangler dev` (local D1 via Miniflare), `--test-scheduled` to fire cron manually | Full stack runs offline on the laptop |

---

## 4. Repo layout

```
ig-dashboard/
├─ apps/
│  ├─ collector/        # Worker: scheduled() handler only
│  │   └─ wrangler.jsonc   (triggers.crons = ["* * * * *"], D1 binding)
│  └─ web/              # Worker: Hono API + static assets (React SPA in ./client)
│      └─ wrangler.jsonc   (assets dir, D1 binding, Access-protected)
├─ packages/
│  ├─ ig-client/        # typed Graph API client: retries, rate-limit header parsing
│  ├─ db/               # drizzle schema + SQL migrations (shared by both workers)
│  ├─ schedule/         # pure fn: nextDueAt(postedAt, lastCaptureAt) per §6
│  ├─ metrics/          # pure fns: deltas, baselines, follower estimate, velocity, scores
│  └─ shared/           # types, constants (API_VERSION = "v26.0"), metric registry
└─ .dev.vars.example
```

---

## 5. Data model (D1 / SQLite)

```sql
account           (id, ig_user_id, username, token_enc, token_expires_at, created_at)

post              (id TEXT PK,             -- IG media id
                   media_type, media_product_type, caption, permalink,
                   posted_at, detected_at,
                   status TEXT,            -- 'tracking' | 'complete'
                   next_due_at INTEGER)    -- INDEX (status, next_due_at)

media_snapshot    (post_id, captured_at, min_since_post,
                   views, reach, likes, comments, shares, saved,
                   total_interactions, follows, profile_visits, raw TEXT)
                   -- INDEX (post_id, captured_at)

account_snapshot  (captured_at, window_since, window_until,
                   views_f, views_nf, reach_f, reach_nf, raw TEXT)
                   -- 1 row per poll (wide row = 1 write instead of 4)

profile_snapshot  (captured_at, followers_count, follows_count, media_count)

media_minute      (post_id, minute, d_views, d_reach, d_interactions,
                   est_f_views, est_nf_views, baseline_used, quality_flag)
                   -- derived by the web worker, can be rebuilt any time

usage_day         (day, rows_written, rows_read, cron_runs, cpu_overruns, ig_calls)
                   -- 1 UPSERT per cron run, used for budget alerts

push_subscription (endpoint, keys, created_at)
```

Storing `account_snapshot` as one wide row (instead of one row per metric/follow-type) cuts writes by 4× compared with the earlier design.

**Raw JSON retention:** keep `raw` for 90 days, then a daily job nulls it out (parsed columns stay forever). This keeps storage around 300 MB/yr.

---

## 6. Capture schedule per post

| Window after post | Media insights | Account views/reach by follow_type | Profile counts |
|---|---|---|---|
| Always (baseline) | — | every 5m | every 15m |
| 0–1 h | **every 60s** (60 polls) | **every 60s** | every 5m |
| 1–12 h | every 5m (132 polls) | baseline (5m) | baseline (15m) |
| 12–60 h (next 2 days) | hourly (48 polls) | baseline | baseline |
| 60 h | final snapshot → `status='complete'`, stop | — | — |

**Total: 241 media polls per post**, done within 60 hours.

**How each cron run works (keep it under 10 ms CPU)**
1. `SELECT … FROM post WHERE status='tracking' AND next_due_at <= now` (indexed, a handful of rows).
2. Run all due Instagram fetches **in parallel** (`Promise.all`; max 6 waiting on headers at once, the rest queue). Network wait doesn't count as CPU.
3. Insert snapshots with one `db.batch([...])`. Store `raw` as the response text as-is (no re-stringify).
4. Update `next_due_at` using `schedule.nextDueAt()`, anchored on `posted_at`, so late cron runs never shift the timeline.
5. Every run: `GET /me/media?limit=5`. If a new id appears, insert the post with `next_due_at = now` and enqueue a push via a service binding to the web worker.
6. UPSERT the `usage_day` row (rows written from D1 `meta`, IG call count).

No deltas, estimates or heavy validation in the collector. Those run in the web worker when you open the dashboard and are cached in `media_minute`.

---

## 7. Free-tier budget (calculated)

Per Cloudflare's Workers limits (updated Oct 29, 2026) and D1 pricing (Oct 30, 2026).

| Resource | Free limit | Quiet day (no posts) | Each post adds | Limit hit at |
|---|---|---|---|---|
| D1 rows written | 100,000/day | ~4,000 (baseline polls + usage heartbeat, ×2 for indexes) | ~1,360 (spread over ~3 days) | **~70 posts in one day** |
| D1 rows read | 5,000,000/day | ~430,000 (scheduler + dashboard) | ~480 | ~9,000 posts/day |
| Worker requests | 100,000/day | ~2,900 (1,440 cron + dashboard) | ~0 | Not reachable by posting |
| Cron triggers | 5/account | 1 | 0 | — |
| Subrequests per run | 50 | 4 | +1 per post in its first hour | 46 posts in their first hour at once |
| CPU per cron run | 10 ms | target 2–5 ms | +~0.5 ms per due post | **Must measure** (see below) |
| D1 storage | 5 GB total | ~0.5 GB/yr (raw kept 90 days → less) | ~0.5 MB | ~9 yrs at 1 post/day, ~5 yrs at 3/day |
| Instagram API | 4,800 × impressions / 24h | ~2,100 calls | ~345 | Fine for any account with real views |

**Assumptions (conservative, counting the account split as 4 rows per poll; the wide-row schema in §5 makes real usage lower):** 241 media polls per post plus a derived row each; account split every 60s in hour 1, otherwise every 5m; profile counts every 15m (5m in hour 1); one index write per insert; about 8 h/day of dashboard viewing with a 30s refresh. Worst-case daily writes when posting daily (2–3 overlapping posts): about 8,000, which is **~8% of the limit**.

### Safeguards
- **CPU (the only real risk):** the collector does fetch → store → exit only. Cloudflare logs CPU time for every run (Workers Logs) and the dashboard shows `Exceeded CPU Time Limits` under Metrics → Errors. Phase 0 measures it. **Fallback: Workers Paid at $5/month** (30 s CPU per cron run). No code changes.
- **Write budget alert:** if `usage_day.rows_written` passes 50,000, send a push notification and switch the baseline to every 10m. Since Sept 1, 2026, D1 queries fail once a daily limit is exceeded (limits reset 00:00 UTC).
- **Instagram rate limit:** parse `X-Business-Use-Case-Usage`. Above 75%, slow non-critical polls (baseline, profile) first and never the hour-1 media polls.
- **Missed minutes:** cron can fire a few seconds late. `captured_at` is stored exactly, and the chart interpolates to minute marks. Real gaps get a `quality_flag`.

---

## 8. Follower vs non-follower minute chart: computation

```
acct_F(m), acct_NF(m) = account views by follow type, since=post_time, until=capture_time (cumulative)
Δacct_F(m)  = acct_F(m)  − acct_F(m−1)
Δacct_NF(m) = acct_NF(m) − acct_NF(m−1)

baseline_F, baseline_NF = per-minute views from older content
    (from the 5-minute background check over the 60 min before the post,
     adjusted with same weekday/hour history)

est_F(m)  = max(0, Δacct_F(m)  − baseline_F)
est_NF(m) = max(0, Δacct_NF(m) − baseline_NF)

scale = Δpost_views(m) / (est_F(m) + est_NF(m))      # reconcile to exact post total
est_F(m) *= scale ;  est_NF(m) *= scale
```

**Chart:** stacked area per minute (followers / non-followers), with an overlay line for exact post views and event markers (comment spikes, share bursts, follower jumps). A confidence band is driven by `quality_flag`.

**Traction signals**
- Non-follower share over time → the minute the algorithm pushes past your followers.
- Views/min velocity and acceleration → "breakout minute".
- Shares and saves per 100 views in minutes 0–15 vs 15–60 → which early signals predict reach.
- Reach/views ratio → rewatch behaviour (Reels).
- Follows per 1k non-follower views → conversion quality.

---

## 9. Phased roadmap

### Phase 0: API + Cloudflare spike (2–3 days). **Do this first.**
- Create the Meta app (Instagram → API setup with Instagram login), add `instagram_business_basic` + `instagram_business_manage_insights`, and generate a 60-day token.
- Create a free Cloudflare account. `npm create cloudflare@latest`, create a D1 database, and deploy a minimal collector with a 1-minute cron.
- Publish a test post and let it log every 60s for 90 min.
- **Answer these questions:**
  - How quickly do media counters update?
  - Does the account-level `follow_type` split respect sub-day `since`/`until`, and how often does it refresh? Does `follow_type` or `follower_type` work?
  - **What is the CPU time per cron run?** It must be clearly under 10 ms.
- **Go / no-go** on the minute-level estimated split, and free vs $5 Workers Paid.

### Phase 1: Capture core (week 1–2)
- Monorepo, Drizzle schema + D1 migrations, `ig-client`, `schedule` package with unit tests.
- Collector: post detection, due-post capture, account and profile polls, token refresh, usage heartbeat, rate-limit guard.
- Local dev with `wrangler dev --test-scheduled` and local D1.

### Phase 2: Website + first dashboard (week 2–3)
- Web worker: Hono API `GET /api/posts`, `/api/posts/:id`, `/api/posts/:id/minutes`, `/api/account/overview`, `/api/health`.
- React SPA, mobile-first: Home (live post card), Post detail (hour-1 minute chart, hours 1–12 five-minute chart, 60h hourly chart, totals), Posts list. Then the laptop multi-panel layout.
- Cloudflare Access on the web worker. PWA manifest. Add to iPhone Home Screen. Web push on new post.

### Phase 3: Analysis layer (week 3–5)
- `metrics`: deltas, baselines, follower estimate, velocity, breakout detection, traction score.
- Compare posts: overlay first-hour curves, normalized by follower count at post time.
- Posting-time analysis (weekday/hour, media type, caption length, hashtag count).
- Account trends: daily followers, `follows_and_unfollows`, reach, views, demographics (`follower_demographics` / `engaged_audience_demographics` with `this_week` / `this_month`).

### Phase 4: Customization & expansion (ongoing)
- **Widget registry** (`{ id, query, transform, chart }`) + drag-and-drop layout saved in D1.
- **Metric registry:** add a function in `metrics` and it appears in widgets.
- Ideas: story tracking (24h, `navigation` breakdown), comment sentiment, "best time to post" recommender, CSV export, weekly digest push, follower milestone goals.

---

## 10. Operations
- **Token:** the collector checks expiry daily and refreshes at about 50 days (`GET graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token`; the token must be at least 24h old). Push alert on any `OAuthException`.
- **Backups:** D1 Time Travel (point-in-time restore; check the free-plan retention window) + weekly `wrangler d1 export` to the laptop/iCloud.
- **Schema drift:** a failed parse in the web worker is logged and flagged. Raw JSON is always saved, so data is never lost.
- **Versioning:** `API_VERSION = "v26.0"` in one constant. Review Meta's Instagram changelog quarterly.
- **Security:** Cloudflare Access on all web routes. The collector has no public routes. The app secret is only in Worker secrets. The token is encrypted at rest.
- **Cost:** **$0/month** on the free plan. Only upgrade ($5/mo Workers Paid) if Phase 0 shows CPU overruns or you outgrow the limits.

---

## 11. Immediate next steps
1. Confirm your Instagram account is **Creator/Business** and **public**.
2. Create the Meta app and generate the token (Phase 0).
3. Create a Cloudflare account, D1 database and the spike collector. Run it on your next post.
4. Review the timing + CPU results, then scaffold Phase 1.

---

### References
- Instagram Media Insights (v26.0): https://developers.facebook.com/documentation/instagram-platform/reference/instagram-media/insights
- Instagram Account Insights: https://developers.facebook.com/documentation/instagram-platform/api-reference/instagram-user/insights
- Instagram Platform overview & rate limits: https://developers.facebook.com/documentation/instagram-platform/overview
- Business Login / tokens: https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/business-login
- Cloudflare Workers limits: https://developers.cloudflare.com/workers/platform/limits/
- Cloudflare D1 pricing & free limits: https://developers.cloudflare.com/d1/platform/pricing/
- D1 free-tier enforcement (Sept 2026): https://developers.cloudflare.com/changelog/post/2026-09-01-d1-free-tier-limit-enforcement/