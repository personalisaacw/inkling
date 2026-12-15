<img src="docs/showcase/cover.png" width="100%" alt="The Inkling headline, 'Know in the first hour whether a post is taking off', beside the app on a laptop and a phone, with callouts for how a post compares with your usual, the weekly posting goal, and live views by the minute.">

# Inkling

**Know in the first hour whether a post is taking off.**

Inkling is a private Instagram analytics app for creators. It tracks each new post minute by minute in its first hour, runs on Cloudflare's free tier, and installs on your phone like an app. Only you can open it.

[Set it up yourself](docs/SETUP.md)

## What it does

### 1. The first hour, live

Views by the minute, drawn against your usual post, so you can see early if this one is ahead or behind.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/showcase/first-hour-dark.png">
  <img src="docs/showcase/first-hour-light.png" width="100%" alt="Chart of a new post's views by the minute in its first hour, compared with the usual post.">
</picture>

### 2. Is it reaching new people?

Posts take off when they reach people who don't follow you, so Inkling splits every view into followers and non-followers.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/showcase/audience-dark.png">
  <img src="docs/showcase/audience-light.png" width="100%" alt="Split of a post's views between followers and non-followers.">
</picture>

### 3. Why it worked

Every stat for a post next to your usual, plus what drove the result.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/showcase/why-it-worked-dark.png">
  <img src="docs/showcase/why-it-worked-light.png" width="100%" alt="A post's stats compared with the usual post, with the main drivers listed.">
</picture>

### 4. Growth

How many followers you gained after each post.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/showcase/growth-dark.png">
  <img src="docs/showcase/growth-light.png" width="100%" alt="Followers gained after each post.">
</picture>

### 5. Weekly goal

Set a posting goal and keep a streak going.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/showcase/weekly-goal-dark.png">
  <img src="docs/showcase/weekly-goal-light.png" width="100%" alt="Weekly posting goal with the current streak.">
</picture>

## Run it yourself

Try the demo first. It needs no keys and comes with fake posts and a "Simulate new post" button.

```bash
npm install
npm run demo        # http://localhost:8787
```

To deploy it for real with your own Instagram account, follow [docs/SETUP.md](docs/SETUP.md). New to all this and starting from just an Instagram account? Begin at step 1.

## How it works

- One Cloudflare Worker serves the JSON API (Hono) and the React app, and runs the cron job.
- The cron job runs every minute. Each post is captured every minute for its first hour, then less often until 96 hours.
- Data lives in D1 (SQLite). In demo mode a fake Instagram client replaces the Graph API.
- Cloudflare Access guards the API and sign-in, and the Worker checks the Access token on every API request.
- Pure logic (schedule, deltas, follower split, traction) lives in `src/shared`, used by both the Worker and the app.
- To change the logo, name or colours, edit `src/brand/brand.ts`, run `npm run brand`, and commit the output. See `DESIGN.md`.

## Scripts

| Script | What it does |
|---|---|
| `npm run demo` | Build, migrate and seed the local demo DB, then serve it with a once-a-minute fake cron tick |
| `npm run demo:reset` | Wipe and reseed the local demo data |
| `npm run demo:seed:live` | Seed the demo with a post in its first hour (used for screenshots) |
| `npm run demo:ci` | Build, migrate, seed, serve (used by the e2e test) |
| `npm run showcase` | Regenerate the README images from a running demo (needs the demo server on `SHOWCASE_PORT`, default 8798) |
| `npm run dev` | Worker (demo env) plus Vite dev server for UI work |
| `npm test` | Unit and worker tests (Vitest) |
| `npm run test:e2e` | Browser test of the demo (Playwright, needs `npx playwright install chromium` once) |
| `npm run typecheck` | Type-check worker and web code |
| `npm run spike` | Log one real post and the account split for 90 minutes |
| `npm run db:migrate:remote` | Apply D1 migrations to your Cloudflare database |
| `npm run deploy` | Build and deploy the Worker |
| `npm run wrangler` | Run `wrangler` (put its arguments after `--`) on your Cloudflare account with `D1_DATABASE_ID` from `.env` (copy `.env.example`) |
