# Public Cleanup Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `main` holds only what the public needs, with no personal values in tracked config. Everything removed lives on organized pushed branches, and stale branches are gone.

**Architecture:**
- The owner's two personal values move to a gitignored `.env`.
- A small `tsx` wrapper fills the D1 ID into a gitignored copy of `wrangler.jsonc` for remote commands.
- The Vite brand plugin reads `SITE_URL` at build time.
- Planning docs go to orphan archive branches, then leave `main`.

**Tech Stack:** TypeScript, tsx, Vite 7 plugin API, Wrangler 4, Vitest, Playwright, git, gh.

**Spec:** `docs/superpowers/specs/2026-12-15-public-cleanup-design.md`

## Global Constraints

- **Worktree:** `/Users/Isaac.Wang/Git/per/gram dash/.claude/worktrees/public-cleanup`, branch `chore/public-cleanup`, based on `main` `94d7bd7`.
- **Commits:** author and committer are `Isaac Wang <personalisaacw@gmail.com>`. Check with `git config user.email` before the first commit. No Claude attribution of any kind: no Co-Authored-By trailer, no "Generated with" line.
- **Placeholder:** exactly `YOUR_D1_DATABASE_ID`.
- **Env keys:** exactly `D1_DATABASE_ID` and `SITE_URL`. Generated config file: exactly `wrangler.deploy.jsonc` (repo root, gitignored).
- **Never deploy or write to the live site or database.** Test only against the local demo. Port 8787 is often in use by other sessions: run e2e with `E2E_PORT=8798` (or any free port).
- **Docs style:** short and plain. The owner rejected wordy setup docs.
- **Test commands:**
  - `npx vitest run`
  - `npm run typecheck`
  - `E2E_PORT=8798 npx playwright test`
  - All three must be green at the end of each code task (Tasks 1–3, 6).

## Review Focus

1. **`.env` value with quotes or a trailing space** (`D1_DATABASE_ID="…" `): the wrapper should accept it after trimming quotes and spaces. Test in Task 1.
2. **Real ID in the shell environment and also in `.env`:** the environment wins. Test in Task 1.
3. **`SITE_URL` with a trailing slash:** no double slash in `og:image`. Test in Task 2.
4. **`wrangler.deploy.jsonc` left over from an earlier run:** overwritten every run, and never committed (gitignore). Checked in Task 1.
5. **Wrangler's exit code:** a failing wrangler command must fail `npm run deploy`. Test in Task 1 via `exitCodeOf`.

---

### Task 1: D1 ID placeholder and remote wrapper

**Files:**
- Create: `scripts/wrangler-remote-lib.ts`, `scripts/wrangler-remote.ts`, `tests/shared/wranglerRemote.test.ts`, `tests/shared/publicConfig.test.ts`, `.env.example`
- Modify: `wrangler.jsonc` (top-level `database_id` and its SETUP comment), `package.json` (`deploy`, `db:migrate:remote`, new `wrangler`), `.gitignore` (add `wrangler.deploy.jsonc`), `docs/SETUP.md`, `docs/TROUBLESHOOTING.md`, `docs/REFERENCE.md`, `README.md`, `tests/docs/setup-guide.test.ts`

**Interfaces:**
- Produces (in `scripts/wrangler-remote-lib.ts`):
  - `PLACEHOLDER = "YOUR_D1_DATABASE_ID"`
  - `resolveDatabaseId(env: Record<string, string | undefined>, dotenvText: string | null): { ok: true; id: string } | { ok: false; message: string }`
  - `fillConfig(configText: string, id: string): { ok: true; text: string } | { ok: false; message: string }`
  - `exitCodeOf(status: number | null): number` (null, meaning killed by a signal, becomes 1)
- Consumes: `parseDevVars` from `scripts/spike-lib.ts`. If it doesn't trim quotes, add a trimming step in the lib and don't change `parseDevVars`'s behaviour.

- [ ] **Step 1: Write the failing tests** in `tests/shared/wranglerRemote.test.ts`:
  - `resolveDatabaseId({}, "D1_DATABASE_ID=f64bccb2-0000-4000-8000-000000000000")` → ok with that id.
  - The environment wins over `.env`.
  - Quoted value with a trailing space → ok and trimmed.
  - Missing → `ok:false`, message contains `.env` and `D1_DATABASE_ID`.
  - Placeholder value → `ok:false`.
  - `"not-a-uuid"` → `ok:false`.
  - `fillConfig` on the real `wrangler.jsonc` text replaces the one placeholder and keeps every comment line.
  - Zero occurrences → `ok:false`; two occurrences → `ok:false`.
  - `exitCodeOf(0)` = 0, `exitCodeOf(2)` = 2, `exitCodeOf(null)` = 1.

  In `tests/shared/publicConfig.test.ts`:
  - The top-level `database_id` in `wrangler.jsonc` equals `PLACEHOLDER` (parse after stripping `//` comments).
  - `.gitignore` lists `wrangler.deploy.jsonc` and `.env`.
  - `.env.example` exists with both keys.

- [ ] **Step 2: Run them.** `npx vitest run tests/shared/wranglerRemote.test.ts tests/shared/publicConfig.test.ts`. Expected: FAIL (module missing, real ID present).
- [ ] **Step 3: Implement the lib.** Write the lib. Set the placeholder in `wrangler.jsonc` and change the comment above it to: the real ID goes in `.env` as `D1_DATABASE_ID` (see docs/SETUP.md). Add the `.gitignore` line and `.env.example`, using placeholder values `YOUR_D1_DATABASE_ID` and `https://inkling.<your-subdomain>.workers.dev`.
- [ ] **Step 4: Implement the CLI.** `scripts/wrangler-remote.ts`:
  - Read `process.env` and `.env` (or `null` if it doesn't exist), then resolve and fill.
  - On failure: print the message to stderr and exit 1 without writing anything.
  - On success: write `wrangler.deploy.jsonc`, then `spawnSync("npx", ["wrangler", ...process.argv.slice(2), "--config", "wrangler.deploy.jsonc"], { stdio: "inherit" })`, then `process.exit(exitCodeOf(status))`.
  - Update `package.json` scripts exactly as in spec §1.
- [ ] **Step 5: Run the tests.** Expected: PASS.
- [ ] **Step 6: Manual checks (no network writes).**
  - With no `.env`: `npm run wrangler -- --version` prints the missing-ID message and exits 1, and no `wrangler.deploy.jsonc` is created.
  - With `D1_DATABASE_ID=11111111-1111-4111-8111-111111111111 npm run wrangler -- --version`: prints the version, and `wrangler.deploy.jsonc` holds that ID.
  - `git status` doesn't show `wrangler.deploy.jsonc`.
  - Delete the file afterwards.
- [ ] **Step 7: Docs and setup-guide test** (spec §1 "Docs").
  - `SETUP.md`: the `database_id` step becomes "copy `.env.example` to `.env`, put the ID in `D1_DATABASE_ID`". The "deploy again" step adds setting `SITE_URL` to the printed workers.dev URL.
  - `TROUBLESHOOTING.md`: the database-not-found section points at `.env`. The three commands become `npm run wrangler -- d1 execute ig-dashboard --remote --command "…"` (same SQL).
  - Update `D1_COMMANDS` in `tests/docs/setup-guide.test.ts` to those three strings.
  - Add `{ sha256: "0162a378787c577309498650ecc55fcb9481b7143613215f29c4e7f9eff246a1", length: 36 }` (the old real ID) to `BANNED`, and extend the "no private values" scan to `wrangler.jsonc` and `src/brand/brand.ts`.
  - Add `npm run wrangler` to the command tables in `REFERENCE.md` and `README.md`. Mention `.env` where `.dev.vars` is explained.
  - Keep the word `database_id` in `SETUP.md`.
- [ ] **Step 8: Full suite.** `npx vitest run && npm run typecheck && E2E_PORT=8798 npx playwright test`. Expected: all pass.
- [ ] **Step 9: Commit:** `feat(config): D1 id from .env via a wrangler wrapper; placeholder in wrangler.jsonc`.

### Task 2: SITE_URL from the environment at build time

**Files:**
- Modify: `scripts/brand/vite.ts`, `src/brand/brand.ts` (remove `siteUrl`), `tests/web/brandHead.test.ts`, `tests/e2e/redesign-brand.spec.ts`, `playwright.config.ts` (`webServer.env`), `tests/shared/publicConfig.test.ts`

**Interfaces:**
- Produces:
  - `brandHeadTags(b: Brand, a: Assets, siteUrl?: string): HtmlTagDescriptor[]`
  - `normaliseSiteUrl(raw: string | undefined): { ok: true; url: string | undefined } | { ok: false; message: string }`: `undefined` or empty → `url: undefined`; the trailing `/` is stripped; anything not starting with `http://` or `https://` → `ok: false`.
  - `brandPlugin(): Plugin` (same name, now reads `SITE_URL`)

- [ ] **Step 1: Write the failing tests** in `tests/web/brandHead.test.ts`:
  - With `"https://example.test"`: `og:image` and `twitter:image` equal `"https://example.test" + assets.preview`, and `twitter:card` is `summary_large_image`.
  - With `"https://example.test/"`: same, with no `//` after the host.
  - With `undefined`: no `og:image`, `og:image:width`, `og:image:height`, `og:image:alt` or `twitter:image` tags, and `twitter:card` is `summary`. The title, description and icons are unchanged.
  - `normaliseSiteUrl` cases: `undefined`, `""`, a trailing slash, `"inkling.example"` (not ok).

  In `publicConfig.test.ts`: `src/brand/brand.ts`, `scripts/` and `vite.config.ts` contain no `workers.dev`.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
  - `brandPlugin` gets `SITE_URL` from `process.env.SITE_URL ?? loadEnv(config.mode, config.root, "").SITE_URL`, using the `configResolved` hook.
  - A bad value throws with the message.
  - Unset during `command === "build"`: one `console.warn` line, "SITE_URL is not set: link previews will have no image. Put SITE_URL=https://… in .env."
  - Remove `siteUrl` from `brand.ts`.
- [ ] **Step 4: e2e.**
  - `playwright.config.ts`: `webServer.env = { ...process.env, SITE_URL: \`http://localhost:${port}\` }`.
  - `redesign-brand.spec.ts`: expect the image to be `\`http://localhost:${port}\` + assets.preview` (read `E2E_PORT` the same way the config does).
- [ ] **Step 5: Full suite.** Expected: all pass. Also run `npm run build` with no `SITE_URL`: the warning appears once and `dist/index.html` has no `og:image`.
- [ ] **Step 6: Commit:** `feat(brand): link-preview image URL from SITE_URL, not a hardcoded host`.

### Task 3: Move the logo source into src

**Files:**
- Move: `docs/brand/mark/inkling.js` → `src/brand/mark/inkling.js` (`git mv`)
- Modify: `src/brand/brand.ts` (`MARK_SOURCE`), `tests/web/brandSource.test.ts:14-15`, `tests/web/mark.test.ts:14`, and any comment naming the old path (`git grep -n "docs/brand/mark"`)
- Regenerate: `npm run brand` outputs (`src/web/components/brand/markPaths.ts`, `src/brand/assets.generated.json`, and any `public/` icons it rewrites)

- [ ] **Step 1: Update the tests first.**
  - `MARK_SOURCE` is `"src/brand/mark/inkling.js"`.
  - `existsSync("docs/brand/mark/inkling.js")` is false.
  - `mark.test.ts` reads the new path.
- [ ] **Step 2: Run them.** `npx vitest run tests/web/brandSource.test.ts tests/web/mark.test.ts`. Expected: FAIL.
- [ ] **Step 3: Move the file.** `git mv`, update `MARK_SOURCE`, run `npm run brand`.
- [ ] **Step 4: Check the icons.** Compare the icon PNGs to the originals byte for byte. If only hashed filenames changed, delete the old files as `npm run brand` does, so there are no orphaned icons. The rendered icons must be identical.
- [ ] **Step 5: Full suite.** Expected: all pass.
- [ ] **Step 6: Commit:** `refactor(brand): logo source lives in src/brand/mark`.

### Task 4: Archive branches (independent of Tasks 1–3; run in parallel)

Git only, no product code. Work in a scratch worktree, never in the cleanup worktree.

- [ ] **Step 1: Create the orphan branches.** For each row of spec §3:
  - `git worktree add --orphan -b <branch> <scratch-path>`
  - `git -C <scratch-path> checkout 94d7bd7 -- <paths>`
  - Write `README.md` (3–6 lines: what this archive holds, "copied from main at 94d7bd7 on 2026-12-15", not runnable code, other archive branches listed in the repo's CLAUDE.md).
  - Commit `docs(archive): <topic> moved off main`.
  - `archive/specs-and-plans` is created now with `docs/superpowers/` only. This cleanup's spec and plan are added after Task 6.
- [ ] **Step 2: Verify.** For each branch, `git ls-tree -r --name-only <branch> | grep -v '^README.md$' | sort` must equal `git ls-tree -r --name-only 94d7bd7 -- <paths> | sort`. Print the counts.
- [ ] **Step 3: Push.** `git push -u origin <branch>` for all six. Remove the scratch worktrees.

### Task 5: UI-PERF-FIXES → GitHub issues (independent; run in parallel)

- [ ] **Step 1: Read the file.** Read `docs/UI-PERF-FIXES.md` in full. Check every item for private values (real account numbers, handles, URLs with the owner's subdomain) and drop or generalise any you find.
- [ ] **Step 2: Create the issues.** One per numbered item, with titles, bodies and labels as in spec §4: `gh issue create -R personalisaacw/inkling --title … --body-file … --label …`. The footer is ≤6 lines condensed from "Before you start".
- [ ] **Step 3: Verify.** `gh issue list -R personalisaacw/inkling --state open --limit 50` shows 12 new issues. Report their numbers and titles. Don't delete the file here (Task 6 does).

### Task 6: Remove from main, fix references, project rule

Depends on Tasks 3, 4 and 5.

**Files:**
- Delete:
  - `docs/superpowers/` (except this cleanup's own spec and plan, which stay until merge prep)
  - `docs/brand/`, `docs/redesign/`, `docs/research/`, `docs/perf/`
  - `scripts/perf/`, `scripts/brand/glass-compare.ts`
  - `ig-creator-dashboard-plan.md`, `docs/RENAME-HOSTNAME.md`, `docs/RESUME-AFTER-META-RESTRICTION.md`, `docs/NEEDS-LIVE-TESTING.md`, `docs/UI-PERF-FIXES.md`
- Modify:
  - `tests/e2e/pill-nav.spec.ts:555`: path → `test-results/pill-nav/final-blur-stripes.png`
  - Comments naming `docs/perf/...` (`src/web/charts/chartQueue.ts:111`, `tests/e2e/perf-*.spec.ts`, `tests/e2e/helpers/swipeTrace.ts`, `tests/e2e/helpers/perfCeilings.ts` if it names a path) → `research/perf branch: docs/perf/<file>`
- Create: `CLAUDE.md` (spec §5)

- [ ] **Step 1: Write the failing test** in `tests/shared/publicConfig.test.ts`: none of the removed paths exist, and `CLAUDE.md` contains `archive/specs-and-plans`.
- [ ] **Step 2: Run it.** Expected: FAIL.
- [ ] **Step 3: Remove and fix.** `git rm -r` the paths, edit the references, write `CLAUDE.md`.
- [ ] **Step 4: Check for dangling references.**
  - `git grep -nE "docs/(superpowers|brand|redesign|research|perf)|NEEDS-LIVE-TESTING|UI-PERF-FIXES|RENAME-HOSTNAME|RESUME-AFTER|ig-creator-dashboard-plan|glass-compare|scripts/perf"` → only hits that name a branch (`research/perf branch: …`), plus `CLAUDE.md`.
  - Also check `DESIGN.md`, `PRODUCT.md` and `README.md` for links to removed files, and fix them.
- [ ] **Step 5: Full suite.** Expected: all pass.
- [ ] **Step 6: Commit:** `chore: main holds only what the public needs; planning docs live on archive branches`.

### Task 7: Merge prep, merge, and post-merge (orchestrator, with the owner's go-ahead)

- [ ] **Step 1: Review.** Final whole-branch review by a fresh reviewer subagent, then fix P0/P1 findings.
- [ ] **Step 2: Archive this cleanup's docs.** Add this spec and plan to `archive/specs-and-plans` (commit and push), and `git rm` them from `chore/public-cleanup`.
- [ ] **Step 3: Owner's `.env`.** Create `.env` in the main checkout with the real `D1_DATABASE_ID` and `SITE_URL=https://inkling.isaacw.workers.dev`. Run these read-only checks:
  - `npm run wrangler -- d1 migrations list ig-dashboard --remote`: lists the applied migrations, nothing pending except what's expected.
  - `npm run wrangler -- deploy --dry-run`: succeeds.
- [ ] **Step 4: Merge.** Merge to `main` and push, only after the owner chooses (via finishing-a-development-branch).
- [ ] **Step 5: Create `testing/100-followers`.** Branch from the new `main`, `git checkout 94d7bd7 -- docs/NEEDS-LIVE-TESTING.md`, commit, push.
- [ ] **Step 6: Branch cleanup** (spec §6).
  - For each worktree, check that `lsof +D` shows no running process.
  - `git worktree remove`, `git branch -D`, `git push origin --delete` for the listed remote branches.
  - Switch the main checkout to `main` and delete the stale untracked pace-gaps files.
- [ ] **Step 7: Update memory** entries that point at removed `main` paths (growth-tab: `docs/NEEDS-LIVE-TESTING.md` is now on `testing/100-followers`; UI fixes are now GitHub issues).
