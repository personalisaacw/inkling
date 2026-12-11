# Beginner Setup Guide Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rewrite `docs/SETUP.md` so a new Instagram creator who can use a terminal, but has nothing else set up (no Meta developer account, no Cloudflare account, no Node), can get Inkling running on their own accounts without help.

**Architecture:** This is a docs-only change. Nothing in app code or app behaviour changes. `docs/SETUP.md` becomes one ordered walkthrough (Parts 0–6) followed by a reference section. A small Vitest test keeps the guide honest: every command, path and secret it names must exist in the repo, and no private value may appear in it.

**Tech Stack:** Markdown; Vitest (the existing `shared` node project) for the docs check.

**Spec:** the design was approved in chat on 2026-12-11; it is reproduced in "Approved design" below. Base branch: `main`.

## Approved design

- **Reader:** a new Instagram creator. They can open a terminal and type commands, have only basic tech knowledge and no developer experience. They have **only** an Instagram account.
- **Goal:** they get from nothing to Inkling tracking their own account, on their own Cloudflare, without asking anyone.
- **Not doing:** a setup script, making the repo public (the owner's own step), any change to app code or behaviour.
- **Shape of `docs/SETUP.md`:** numbered parts in order. Each part opens with "What you'll need / about how long" and ends with "You should now see…".
  - **Part 0, Before you start:**
    - A list of every account they'll create (Facebook, Meta developer, Meta business portfolio, Cloudflare) and that it's all free.
    - How to install Node (current LTS, **22.12 or newer**) and git, and how to check each with `node -v` and `git --version`.
    - `git clone https://github.com/personalisaacw/inkling.git`, `cd inkling`, `npm install`.
    - An optional `npm run demo`.
  - **Part 1, Instagram:**
    - Switch to a Professional account. Creator or Business both work.
    - The account must be public.
  - **Part 2, Meta:**
    1. A Facebook account (needed only to register as a Meta developer). **No Facebook Page is needed, and Instagram does not need to be linked to a Page.**
    2. Register at developers.facebook.com. Meta sends a code to your phone and email.
    3. Create a **business portfolio**. It is required: the app must be owned by one.
    4. Create the app with the use case "Manage messaging & content on Instagram", owned by that portfolio.
    5. Use cases → Customize → "API setup with Unified login". Create a login configuration with `instagram_basic`, `instagram_manage_insights` (not in the default; add it) and `instagram_manage_comments`. The other default permissions can stay. The token's expiry is chosen in this configuration. Meta's docs don't say whether a "never expires" option exists, so say so plainly and tell the reader to pick the longest offered.
    6. Add yourself as an **Instagram Tester**. Accept the invite in Instagram on the web: Settings → Website permissions → Apps and websites → Tester invites.
    7. Generate the token. It is shown once and starts with `EAA`.
    8. Run `npm run probe`.
    - No App Review and no business verification are needed for your own account.
  - **Part 3, Cloudflare:**
    1. Sign up, then `npx wrangler login`.
    2. `npx wrangler d1 create ig-dashboard`.
    3. Edit `wrangler.jsonc`: **replace the `database_id` that's there** with yours, and optionally change `name`. Explain that the name sets the URL.
    4. `npm run db:migrate:remote`, `npx wrangler secret put IG_ACCESS_TOKEN`, `npm run deploy`.
  - **Part 4, Lock it down with Cloudflare Access.** Same content as today, in beginner wording.
  - **Part 5, Add it to your iPhone.**
  - **Part 6, When your token stops working:** a new token, the probe, `wrangler secret put`.
  - **Reference (after the walkthrough):** the spike, Troubleshooting, Free-plan limits, Commands. Plus a short glossary of Worker, D1, secret, token, terminal command.
- **Change list:**
  - **Keep:** every technical fact in today's guide (secrets, Access paths, probe, back-off text and troubleshooting SQL, D1 limits, "no keys need to be shared with anyone").
  - **Change:** order and wording. The Meta part uses Meta's confirmed facts. The database-id step says "replace the id that's there".
  - **Add:** Part 0, the "You should now see…" checks, the glossary.
  - **Remove:** the stale `00000000-0000-0000-0000-000000000000` wording, and the business-portfolio / Page hedging that Meta's docs now settle. Steps that weren't checked against the live dashboards keep *(label may differ)*.
- **Also:**
  - `README.md` gets one line pointing beginners to `docs/SETUP.md` Part 0.
  - The `wrangler.jsonc` comment says "replace this id with yours".
- **Privacy (owner instruction):** neither the guide nor the README may contain the owner's private info. Use placeholders like `<your-subdomain>` and `you@example.com`.

## Global Constraints

- Docs only. Do not change any file under `src/`, `scripts/` or `migrations/`, and do not change any value in `wrangler.jsonc` (comments only).
- Node requirement stated as: **22.12 or newer** (Wrangler's `engines` field is `>=22.12.0`).
- Clone URL: `https://github.com/personalisaacw/inkling.git`. The folder is `inkling`.
- Banned from `README.md` and `docs/SETUP.md` (private values): the D1 database id prefix, the owner's workers.dev subdomain, the owner's personal and employer email addresses (including the employer email domain), the name of the owner's old project, and the owner's first name. The test holds only SHA-256 hashes of these, never the plaintext. The owner's GitHub username is allowed only as part of the clone URL `github.com/personalisaacw/inkling`.
- Secrets named in the guide must be exactly those in `src/worker/env.ts`: `IG_ACCESS_TOKEN`, `IG_USER_ID`, `CF_ACCESS_AUD`, `CF_ACCESS_TEAM_DOMAIN`. Do not tell anyone to set `ALLOW_UNAUTHENTICATED` or `DEMO_MODE` in production. A single line saying "never set `ALLOW_UNAUTHENTICATED` on a deployed Worker" is fine.
- Writing style: plain words, short sentences, no em dashes, no unexplained jargon. Mark unverified dashboard labels *(label may differ)*.

## Review Focus

- The reader copies a command exactly as printed. Every `npm run X` must exist in `package.json`, and every repo path must exist (covered by the Task 1 test).
- The reader skips the `database_id` edit. The guide must make that step hard to miss and say what error they'd see (the deploy or migrate fails because the id isn't theirs).
- The reader has an old Node. Part 0 must say how to check the version and what to do if it's below 22.12.
- The reader's token was generated without `instagram_manage_insights`. The probe step must tell them which FAIL line means that and how to fix it.
- Private values leak into public docs (covered by the Task 1 test).

---

### Task 1: Docs check test (fails against today's guide)

**Files:**
- Create: `tests/docs/setup-guide.test.ts`
- Modify: `vitest.config.ts` (add `"tests/docs/**/*.test.ts"` to the `shared` project's `include`)

**Interfaces:**
- Produces: the test file Task 2 must make pass. Run it with `npx vitest run --project shared tests/docs`.

- [ ] **Step 1: Write the tests.** They read `README.md` and `docs/SETUP.md` with `node:fs` from the repo root.
  - `every npm script the docs name exists`: collect `npm run <name>` from both files. Each `<name>` is a key of `package.json` `scripts`.
  - `every repo path the docs name exists`: collect backticked paths matching `^(src|scripts|migrations|docs|tests)/[\w./-]+$` or the root files `wrangler.jsonc`, `package.json`, `.dev.vars`. Each exists, except `.dev.vars` (gitignored, the user creates it) and globs containing `*`.
  - `secrets named match the Worker env`: every `wrangler secret put <NAME>` in SETUP.md is one of `IG_ACCESS_TOKEN`, `IG_USER_ID`, `CF_ACCESS_AUD`, `CF_ACCESS_TEAM_DOMAIN`.
  - `no private values`: neither file contains any banned value from Global Constraints (checked by hash). `personalisaacw` appears only inside `github.com/personalisaacw/inkling`.
  - `beginner essentials are present`: SETUP.md contains `22.12`, `node -v`, `git --version`, `git clone https://github.com/personalisaacw/inkling.git`, `business portfolio`, `Instagram Tester`, `instagram_manage_insights`, `You should now see`, and does **not** contain `00000000-0000-0000-0000-000000000000`.
- [ ] **Step 2: Run it.** `npx vitest run --project shared tests/docs`. Expected: FAIL. At least `beginner essentials are present` fails on today's guide. The first three tests should already pass; if any fail, note why in the report.
- [ ] **Step 3: Commit.** `git add tests/docs/setup-guide.test.ts vitest.config.ts && git commit -m "test(docs): check setup guide commands, paths, secrets and private values"`

### Task 2: Rewrite the guide, README line, wrangler comment

**Files:**
- Modify: `docs/SETUP.md` (full restructure per "Approved design")
- Modify: `README.md` (one line under "Quick start" pointing new creators to `docs/SETUP.md`, Part 0)
- Modify: `wrangler.jsonc` (the top-level `database_id` comment becomes: `// SETUP: replace this id with the one printed by \`npx wrangler d1 create ig-dashboard\` (docs/SETUP.md, Part 3)`; comment only)

**Interfaces:**
- Consumes: the Task 1 test.

- [ ] **Step 1: Rewrite `docs/SETUP.md`.** Follow "Approved design" part by part. Move every fact in today's guide into the new structure; drop none (the Keep column). Explain the `ig-dashboard` database name: it's a historical name, the reader can keep it, and it's used by `npm run db:migrate:remote` and the troubleshooting commands. Cover each Review Focus point where it belongs.
- [ ] **Step 2: Update `README.md` and the `wrangler.jsonc` comment.**
- [ ] **Step 3: Run the docs test.** `npx vitest run --project shared tests/docs`. Expected: PASS.
- [ ] **Step 4: Run the full unit suite.** Move `.dev.vars` aside first if it exists, as SETUP.md says. Run `npm test`. Expected: all pass.
- [ ] **Step 5: Commit.** `git add docs/SETUP.md README.md wrangler.jsonc && git commit -m "docs(setup): step-by-step guide for a creator starting from just Instagram"`

### Task 3: Walk the beginner commands on a clean clone

**Files:** none changed (verification only; any fix goes back to Task 2's files).

- [ ] **Step 1:** Clone the branch into the scratchpad: `git clone --branch <branch> <worktree path> <scratch>/inkling`. Then run, in order, the Part 0 commands from the guide: `node -v`, `git --version`, `npm install`.
- [ ] **Step 2:** Run `E2E_PORT=8798 npm run demo:ci` in the background. Check that `curl -s http://localhost:8798/` returns HTML. Stop the server by its process id.
- [ ] **Step 3:** With no `.dev.vars` and no `IG_ACCESS_TOKEN`, run `npm run probe`. Record its message. The guide's description of the no-token case must match. If it doesn't, fix the guide and re-run Task 2 Step 3.
- [ ] **Step 4:** Report the outputs. Delete the scratch clone.

## Later (not in this branch)

- Before making the repo public: audit the history and docs for private info. That includes the D1 id in `wrangler.jsonc`, the Meta restriction notes in `docs/`, brand exploration files, and the remote launch guide at the repo root.
- Squash-merge this branch so earlier commits that spelled out private values in the test and plan never reach main.
- An `npm run setup` script for the Cloudflare part.
- Walk Meta's and Cloudflare's dashboards with a fresh test account and remove the *(label may differ)* marks that turn out right.
