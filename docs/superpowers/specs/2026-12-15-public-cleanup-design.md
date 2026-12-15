# Public cleanup: a clean main, organized branches, no personal values in config

Date: 2026-12-15. Status: approved by the owner on 2026-12-15 (design shown in chat).

## Why

The repo is public. `main` carries 80 MB of planning docs, research and screenshots that someone cloning Inkling to set it up doesn't need, and two personal values in tracked config: the owner's real D1 `database_id` (`wrangler.jsonc`) and the owner's live URL (`src/brand/brand.ts` `siteUrl`). There are also 20+ stale branches and worktrees. The owner wants `main` to hold only what the public needs, everything else kept on organized, pushed branches, and the stale branches removed.

Out of scope: rewriting history (decided against: old commits keep the removed files, which is accepted).

## Change list

| Keep | Change | Add | Remove (from main) |
|---|---|---|---|
| All app code, migrations, tests, `public/`, configs | `wrangler.jsonc` top-level `database_id` becomes a placeholder | `.env.example` (committed) with `D1_DATABASE_ID` and `SITE_URL` | `docs/superpowers/` (to `archive/specs-and-plans`) |
| `README.md`, `docs/SETUP.md`, `docs/REFERENCE.md`, `docs/TROUBLESHOOTING.md` | `npm run deploy`, `npm run db:migrate:remote` and the docs' `wrangler d1 execute --remote` commands run through a wrapper that fills in the ID | `scripts/wrangler-remote.ts` + pure lib + unit tests; `npm run wrangler -- <args>` | `docs/brand/` (to `research/brand`, with `scripts/brand/glass-compare.ts`, `glimpse-sl4.js`) |
| `docs/showcase/*.png` (README images), `scripts/showcase/` | `og:image` / `twitter:image` come from `SITE_URL` at build time; `siteUrl` leaves `brand.ts` | Regression test: tracked config holds no real ID or personal host | `docs/redesign/` (to `research/redesign`) |
| `DESIGN.md`, `PRODUCT.md` | Logo source moves `docs/brand/mark/inkling.js` → `src/brand/mark/inkling.js` | Project `CLAUDE.md` with the planning-docs rule | `docs/research/` (to `research/floating-pill-nav`) |
| `scripts/spike*`, `scripts/probe*`, demo scripts | `tests/e2e/pill-nav.spec.ts` screenshot goes to `test-results/`; comments pointing at `docs/perf` point at the `research/perf` branch | 12 GitHub issues from `docs/UI-PERF-FIXES.md` | `docs/perf/` + `scripts/perf/` (to `research/perf`) |
| Demo, dev and e2e behaviour (demo env keeps its own fake D1 id) | | `testing/100-followers` branch | `ig-creator-dashboard-plan.md`, `docs/RENAME-HOSTNAME.md`, `docs/RESUME-AFTER-META-RESTRICTION.md` (to `archive/project-history`) |
| | | | `docs/NEEDS-LIVE-TESTING.md` (to `testing/100-followers`), `docs/UI-PERF-FIXES.md` (to issues) |

## 1. Local settings in `.env`

`.env` (already gitignored) at the repo root holds:

```
D1_DATABASE_ID=<id printed by npx wrangler d1 create ig-dashboard>
SITE_URL=https://<your-worker>.<your-subdomain>.workers.dev
```

`.env.example` is committed with both keys and placeholder values.

### Database ID

- `wrangler.jsonc` top-level `d1_databases[0].database_id` becomes the literal placeholder `YOUR_D1_DATABASE_ID`. The SETUP comment above it changes to say the real value goes in `.env`. The `demo` env entry is unchanged.
- `scripts/wrangler-remote.ts <wrangler args…>`:
  1. Reads `D1_DATABASE_ID` from the environment, else from `.env` (environment wins).
  2. Stops with a clear message (exit 1, nothing written) if it is missing, still the placeholder, or not UUID-shaped. The message says what to put in `.env` and points at `docs/SETUP.md`.
  3. Reads `wrangler.jsonc` as text and replaces the placeholder exactly once (comments and formatting kept). If the placeholder occurs zero or several times, it stops with a message.
  4. Writes the result to `wrangler.deploy.jsonc` at the repo root (gitignored; same folder, so relative paths in the config still resolve), then runs `npx wrangler <args…> --config wrangler.deploy.jsonc`, passing stdio through and exiting with wrangler's code.
- Pure logic (env parsing, validation, substitution) lives in `scripts/wrangler-remote-lib.ts`, unit-tested in `tests/shared/wranglerRemote.test.ts`. Reuse `parseDevVars` from `scripts/spike-lib.ts` for `KEY=VALUE` parsing.
- npm scripts:
  - `"deploy": "vite build && tsx scripts/wrangler-remote.ts deploy"`
  - `"db:migrate:remote": "tsx scripts/wrangler-remote.ts d1 migrations apply ig-dashboard --remote"`
  - `"wrangler": "tsx scripts/wrangler-remote.ts"` (for `npm run wrangler -- d1 execute ig-dashboard --remote --command "…"`)
- Unchanged: `dev`, `demo*`, `db:migrate:local` and e2e use the `demo` env or local mode and never need the ID. `npx wrangler secret put …` needs no D1 ID and stays as is.
- Not used: Wrangler automatic provisioning. Its docs don't say whether it would reuse the existing live database or create a new empty one.

### Site URL

- `brand.siteUrl` is removed from `src/brand/brand.ts`.
- `brandHeadTags(b, a, siteUrl?)` in `scripts/brand/vite.ts`:
  - With a `siteUrl` (trailing slash stripped): output exactly as today, with `og:image` and `twitter:image` = `siteUrl + a.preview`.
  - Without: leave out `og:image`, `og:image:width`, `og:image:height`, `og:image:alt` and `twitter:image`, and set `twitter:card` to `summary`. Everything else stays.
- `brandPlugin()` reads `SITE_URL` from `process.env`, else from Vite's `loadEnv(mode, root, "")`. If it is set but doesn't start with `http://` or `https://`, the build fails with a message. If it is unset on `vite build`, print one warning line saying link previews will have no image and how to set it.
- e2e: Playwright's `webServer` passes `SITE_URL=http://localhost:<port>` so `tests/e2e/redesign-brand.spec.ts` checks the image tags against it.

### Docs

- `docs/SETUP.md`: the step "open `wrangler.jsonc` and replace the `database_id`" becomes "create `.env` (copy `.env.example`) and put the ID in `D1_DATABASE_ID`". Setting `SITE_URL` goes in the "deploy again" step, once the workers.dev URL is known. Keep it short (the owner rejects wordy setup docs). Keep the word `database_id` (a test checks it).
- `docs/TROUBLESHOOTING.md`: "database cannot be found" now points at `.env`; the three `npx wrangler d1 execute ig-dashboard --remote …` commands become `npm run wrangler -- d1 execute ig-dashboard --remote …`. Update `D1_COMMANDS` in `tests/docs/setup-guide.test.ts` to match.
- `docs/REFERENCE.md` and `README.md` command tables: add `npm run wrangler`, and mention `.env` beside `.dev.vars`.

### Regression test (Add)

`tests/shared/publicConfig.test.ts`: `wrangler.jsonc`'s top-level `database_id` is exactly `YOUR_D1_DATABASE_ID`. No tracked file under `src/`, `scripts/`, `wrangler.jsonc` or `vite.config.ts` contains `workers.dev`, except docs examples using `<…>` placeholders. The sha256 of the old real database ID (lowercased) is added to `BANNED` in the setup-guide test, and the scan covers `wrangler.jsonc` and `src/brand/brand.ts` too.

## 2. Logo source move

`docs/brand/mark/inkling.js` → `src/brand/mark/inkling.js`. Update `MARK_SOURCE` (`src/brand/brand.ts`), the generated-file comment, `tests/web/brandSource.test.ts`, `tests/web/mark.test.ts` and any other reference. Then run `npm run brand` and commit its output. The icons must not change visually: if hashed filenames change only because of the path, that is acceptable. `npm run typecheck` must still pass, since a `.js` under `src/` must not break the TS config.

## 3. Organized branches

Each archive branch is an **orphan** branch (no shared history with `main`). It holds only its topic's files, at their original paths, copied from `main` at `94d7bd7` (the last commit before cleanup), plus a root `README.md`: what it is, where the files came from (`main` at `94d7bd7`), and that it is an archive, not code to run. All are pushed to `origin`.

| Branch | Paths from `94d7bd7` |
|---|---|
| `archive/specs-and-plans` | `docs/superpowers/` (+ this cleanup's own spec and plan, added before merge) |
| `research/brand` | `docs/brand/`, `scripts/brand/glass-compare.ts` |
| `research/redesign` | `docs/redesign/` |
| `research/floating-pill-nav` | `docs/research/` |
| `research/perf` | `docs/perf/`, `scripts/perf/` |
| `archive/project-history` | `ig-creator-dashboard-plan.md`, `docs/RENAME-HOSTNAME.md`, `docs/RESUME-AFTER-META-RESTRICTION.md` |

`testing/100-followers` is **not** orphan: it branches from the cleaned `main` after merge and adds back `docs/NEEDS-LIVE-TESTING.md`, so the code is there when testing.

## 4. UI-PERF-FIXES to issues

One GitHub issue per numbered item (12) in `docs/UI-PERF-FIXES.md`, on `personalisaacw/inkling`. Title: the item heading without the number. Body: the item text, plus a short shared "Before you start" footer condensed from the file's intro. Labels: items 1–7 `bug` (item 2 also `accessibility`), items 8–10 `enhancement`, items 11–12 `bug`. Check the text for private values before posting. Then the file is removed.

## 5. Project rule

New `CLAUDE.md` at the repo root, a few lines long:
- `main` holds only what someone needs to clone, set up and use Inkling.
- Specs, plans, screenshots and research are written on the feature branch and moved to `archive/specs-and-plans` (or a `research/<topic>` branch) before merging.
- It lists the archive branches.

## 6. Branch cleanup (after merge)

Remove worktree, local branch and remote branch for:
- **Merged:** `brand-mark-exploration`, `feature/capture-96h`, `feature/post-insights`, `feature/reel-backfill`, `feature/reel-length`, `spike/reel-length-input`.
- **Old history, content in main:** `beginner-setup-guide`, `growth-tab`, `link-previews-brand`, `readme-showcase`, `theme-tabbar-icons`, `weekly-goal`, `worktree-ig-dashboard-cloudflare`, `worktree-inkling-redesign`, `worktree-logo-colour-icons`, `worktree-post-detail-views`, `worktree-unified-login`, `worktree-views-over-time`.
- **Deleted by owner's decision:** `spike/post-metrics-demo`, `backup/pre-rewrite-main`, `backup/pre-rewrite-feature`.
- **The `views-over-time` worktree (has `main` checked out):** remove it.
- **`chore/public-cleanup`:** remove after merge.

The main checkout switches to `main`. Its stale untracked copies of the pace-gaps spec, plan and assets (identical to the archived ones) are deleted. Before removing a worktree, check that no process is running in it.

## 7. Owner's local setup

Create `.env` in the main checkout with the real `D1_DATABASE_ID` and `SITE_URL=https://inkling.isaacw.workers.dev`. Verify with read-only commands only: `npm run wrangler -- d1 migrations list ig-dashboard --remote` and `npm run wrangler -- deploy --dry-run`. No real deploy unless the owner asks.

## Definition of done

- Full `npx vitest run`, `npm run typecheck` and `npx playwright test` pass on the merged result.
- `git ls-tree -r origin/main` lists none of the removed paths, and `git grep` finds no dangling reference to them.
- The archive branches and `testing/100-followers` are on `origin`, each with the right files.
- The 12 issues exist.
- The read-only remote checks succeed with the owner's `.env`.
- The stale branches are gone locally and on `origin`.
