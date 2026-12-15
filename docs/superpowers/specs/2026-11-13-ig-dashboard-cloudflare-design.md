# Instagram Creator Dashboard on Cloudflare — Design

Source plan: `ig-creator-dashboard-plan.md` (the analytics intent, metrics, capture schedule and follower-split method all carry over). This doc records what changes because everything now runs on Cloudflare, and what gets built in this round.

## Intent

A private analytics dashboard for Isaac's own Instagram professional account. It captures what happens right after each post (minute by minute in hour 1, with an estimated follower vs non-follower split) and shows growth over time. It must be readable on iPhone Safari and on a laptop. It must be testable end to end **without** any real keys, via a demo mode.

## Goals

- Collector runs on Cloudflare, every minute, with no dependency on the laptop being awake.
- Capture schedule from the plan §6: 60s for hour 1, 5m for hours 1–12, hourly to 60h, then stop. Baseline account poll every 5m.
- Raw API responses stored append-only; derived per-minute series computed from raw by pure functions.
- Dashboard: Home (latest post live card + account overview), Post detail (hour-1 minute chart with estimated follower/non-follower stacked area + exact views line, 1–12h 5-min chart, 12–60h hourly chart, totals, traction signals), Posts list. Mobile-first, multi-panel on desktop. Installable PWA (manifest + icons).
- **Demo mode** (`DEMO_MODE=true`): a fake Instagram client that produces realistic, deterministic data through the same interface as the real one, a seeded history of past posts, and a "Simulate new post" action so the live capture can be watched in local dev.
- Phase 0 spike script runnable against the real API once keys exist.
- Automated tests: unit (metrics, schedule, follower-split math, IG response parsing) and integration (Worker + D1 cron tick in demo mode, API routes).
- A setup guide (`docs/SETUP.md`) listing every key/setting the user must provide and where.

## Non-goals (this round, go on the "later" list)

- Web push notifications (iOS PWA push from Workers needs VAPID signing; deferred).
- Phase 3 extras beyond basic traction signals: post comparison overlays, posting-time analysis, demographics.
- Phase 4 widget/metric registry and drag-and-drop layout.
- Stories tracking.

## Anti-goals

- The site must never be publicly readable in production: Cloudflare Access gates it, and the Worker also verifies the Access JWT.
- The Instagram token or app secret must never reach the browser.
- Demo data must never mix with real data (demo mode is a deploy-time flag; separate D1 database locally).

## Constraints

- Cloudflare Workers runtime (no Node APIs beyond `nodejs_compat`), D1 (SQLite), Cron Triggers minimum 1 minute.
- Instagram API with Instagram Login, `graph.instagram.com`, pinned `v26.0`, Standard Access.
- Free tier where possible; Workers Paid ($5/mo) acceptable if cron CPU or D1 limits require it.

## Approaches considered

1. **All on Cloudflare (chosen by user).** One Worker: Cron Trigger collector + Hono API + static assets. D1 storage. Cloudflare Access for auth. Laptop-independent.
2. Laptop Docker stack exposed via Cloudflare Tunnel. Rejected: laptop must stay awake, the plan's main weakness.
3. Cloudflare Pages frontend + laptop collector. Rejected: same uptime problem, two deploy targets.

## How it's built (my calls, correctable)

| Plan said | Now | Why |
|---|---|---|
| Docker Compose, Node worker | **One Cloudflare Worker** with `scheduled()` (cron `* * * * *`) and `fetch()` | Single deploy, always on |
| Postgres + TimescaleDB, Drizzle | **D1** with plain SQL migrations (`migrations/*.sql`) | Native to Workers; volumes are tiny (~500 rows/post) |
| pg-boss queue | **Stateless cron tick**: each minute compute which posts are due from `minutes_since_post` and the schedule table | No queue needed; idempotent; missed ticks recorded as gaps |
| Fastify + tRPC + SSE | **Hono** REST JSON routes + zod; client polls every 30s with TanStack Query | Workers-native; SSE adds little for 1-min data |
| Fastify serves static build | **Workers Static Assets** serving the Vite build | One Worker, one URL |
| Tailscale | **Cloudflare Access** (Zero Trust free tier) + JWT verification in the Worker | Real HTTPS, phone works anywhere |
| pnpm + Turborepo monorepo | **Single npm package**: `src/worker`, `src/web`, `src/shared` (incl. pure `metrics`) | Smaller surface; shared types still single-source |
| Token in .env / Keychain | Initial long-lived token as a **Wrangler secret**; refreshed token stored in D1 **AES-GCM encrypted** with `TOKEN_ENC_KEY` secret; daily refresh check, refresh when <10 days left | Survives the 60-day expiry without manual work |
| ECharts | **ECharts** (stacked area, touch zoom) | As planned |

Data model: the plan's §5 tables translated to SQLite (`raw` as TEXT JSON, timestamps as ISO/epoch ms). `media_minute` is computed on read by `metrics` functions rather than stored (cheap at this size; always consistent with raw).

Follower split: plan §7 formula exactly, with `quality_flag` per minute. UI labels it "estimated".

Rate-limit guard: parse `X-Business-Use-Case-Usage`/`X-App-Usage`; above 75% skip non-hour-1 polls that tick and log it.

Visual design: follows a `DESIGN.md` created during the build (`/impeccable init` + document), mobile-first, dark-capable, one accent colour, charts per the dataviz skill. No reference screenshots were provided; the builder proposes the direction in the first UI task.

## Demo mode details

- `FakeInstagramClient` implements the same `InstagramClient` interface. Given a post's start time and a seed, it returns cumulative views/reach/engagement following a realistic curve (fast rise, non-follower push around minute 15–30), and account views by follow type = post contribution + steady baseline.
- `POST /api/demo/simulate-post` (only when `DEMO_MODE=true`) inserts a new fake post at now.
- `npm run demo` runs local D1 migrations, seeds ~8 historical posts with full captured history, and starts `wrangler dev` with scheduled triggers testable via `/__scheduled` (and a small script that hits it every 60s).

## Left to the builder

Exact component breakdown, chart styling within DESIGN.md, curve-generation parameters, file names inside the agreed folders.
