# Inkling

A private Instagram creator analytics dashboard that runs on Cloudflare's free tier. It captures each new post's counters minute by minute during the first hour, estimates the follower versus non-follower split of its views, and shows it in a phone-friendly web app only you can open.

## Quick start (demo, no keys)

```bash
npm install
npm run demo        # http://localhost:8787 with 8 fake posts and a "Simulate new post" button
```

To deploy it for real with your own Instagram account, follow [docs/SETUP.md](docs/SETUP.md). New to all this and starting from just an Instagram account? Begin at step 1.

## Scripts

| Script | What it does |
|---|---|
| `npm run demo` | Build, migrate and seed the local demo DB, then serve it with a once-a-minute fake cron tick |
| `npm run demo:reset` | Wipe and reseed the local demo data |
| `npm run demo:ci` | Build, migrate, seed, serve (used by the e2e test) |
| `npm run dev` | Worker (demo env) plus Vite dev server for UI work |
| `npm test` | Unit and worker tests (Vitest) |
| `npm run test:e2e` | Browser test of the demo (Playwright, needs `npx playwright install chromium` once) |
| `npm run typecheck` | Type-check worker and web code |
| `npm run spike` | Phase 0: log one real post and the account split for 90 minutes |
| `npm run db:migrate:remote` | Apply D1 migrations to your Cloudflare database |
| `npm run deploy` | Build and deploy the Worker |

## Architecture

- One Cloudflare Worker serves both the Hono JSON API (`/api/*`) and the React single-page app (static assets), and exports the cron handler.
- A cron trigger runs every minute and captures posts on a schedule: every minute for the first hour, then every 5 minutes to 12 hours, then hourly to 60 hours.
- Data lives in D1 (SQLite); an Instagram client talks to the Graph API, with a fake client used in demo mode.
- Cloudflare Access guards `/api/*` and `/signin` (the app shell, icons and link previews are public); the Worker also verifies the Access JWT on every API request. Signed-out visitors see a **Sign in** button that goes to `/signin` and returns them to the same page.
- To change the logo, name or colours: edit `src/brand/brand.ts` (or `docs/brand/mark/inkling.js`), run `npm run brand`, commit the outputs. See `DESIGN.md` for detail.
- Pure logic (schedule, deltas, follower split, traction) lives in `src/shared` and is shared by the Worker and the UI.
