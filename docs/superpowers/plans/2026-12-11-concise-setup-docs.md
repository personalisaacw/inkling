# Concise Setup Docs Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rewrite the accurate but wordy `docs/SETUP.md` (332 lines, ~4,900 words) into a short main path plus two side docs, keeping all content.

**Architecture:** Docs only. `docs/SETUP.md` holds the main path. `docs/TROUBLESHOOTING.md` and `docs/REFERENCE.md` hold everything else. The Vitest docs check extends to all three files and enforces a line budget.

**Tech Stack:** Markdown (GitHub-flavoured: `<details>`, `> [!WARNING]`), Vitest `shared` project.

**Spec:** the design was approved in chat on 2026-12-11 and is reproduced below. The source of facts is `docs/SETUP.md` at commit `6455194` (`git show 6455194:docs/SETUP.md`).

## Approved design

- **`docs/SETUP.md`:** the main path only, **at most 170 lines**.
  - **Intro (about 10 lines):**
    - What you'll end up with: a private dashboard on your phone.
    - About 1.5 hours total.
    - What you'll need: an Instagram account, your phone, a computer.
    - One note: "Meta and Cloudflare rename menus often. If a label doesn't match, look for the closest one."
    - "No keys are ever shared with anyone."
  - **Steps (`## 1. …` to `## 7. …`):**
    1. Install Node (22.12 or newer) and git. Windows: use Git Bash.
    2. Get the code: clone, `npm install`, optional `npm run demo`.
    3. Make Instagram Professional.
    4. Create the Meta app and token, then run `npm run probe`.
    5. Deploy to Cloudflare. Make the `database_id` replacement unmissable.
    6. Lock it down with Cloudflare Access.
    7. Add it to your phone.
  - **Then:**
    - `## Done` checklist.
    - `## When your token stops working` (short).
    - `## Other docs`: one line each saying what TROUBLESHOOTING and REFERENCE cover. State that neither is needed for setup.
- **`docs/TROUBLESHOOTING.md`:**
  - One `###` heading per problem, named by the symptom or message, followed by the fix.
  - Includes "Reading the probe report" (every OK/FAIL case from the old guide).
  - Includes the pause/back-off explanation.
  - The three `npx wrangler d1 execute ...` commands are kept **character for character**.
- **`docs/REFERENCE.md`:**
  - the Phase 0 spike
  - free-plan limits (CPU, D1 rows read)
  - all `npm run` commands
  - for developers (`.dev.vars`, `npm test`, `npm run dev`, `ALLOW_UNAUTHENTICATED` warning, `TOKEN_ENC_KEY` note)
  - "Unified login vs Instagram Login" (`EAA` vs `IGAA`)
  - the official Meta doc links
  - the glossary
- **`README.md`:** unchanged unless a link breaks.

## Global Constraints

- Docs only. Change only `docs/SETUP.md`, `docs/TROUBLESHOOTING.md` (new), `docs/REFERENCE.md` (new) and `tests/docs/setup-guide.test.ts`.
- **Keep every fact** from `6455194:docs/SETUP.md`. Move it, shorten the words, but don't drop it.
- **Step style:**
  - Numbered steps, one action each, imperative. Where to click comes first.
  - Clicks are written as `**A** > **B**`.
  - The exact value to type goes in code.
  - After each hard step: `You should see …`.
- **Caveats** go in `<details><summary>Question?</summary>…</details>` under the step they belong to.
- **Callouts:** at most one `> [!WARNING]` in SETUP.md (the token is a password), plus at most two `> [!TIP]`/`> [!NOTE]`.
- **No `*(label may differ)*`** anywhere. The single intro note covers it.
- No em dashes. Plain words. No paragraph longer than 3 sentences in SETUP.md.
- **Private values:** none. The existing hashed check covers this.
- **Clone URL:** `https://github.com/personalisaacw/inkling.git`. Node **22.12 or newer**.

## Review Focus

- **A fact silently dropped in the move.** The final reviewer diffs the old file against the three new files, fact by fact.
- **A troubleshooting fold-out in SETUP that sends the reader to the wrong TROUBLESHOOTING heading.** Links must use real anchors.
- **The `database_id` step losing prominence** while being shortened.
- **Probe guidance:** "FAIL accounts" (token rejected) versus "No Instagram account is assigned to this token." (OK plus message) must stay correct.
- **GitHub rendering:** a `<details>` block needs a blank line after `</summary>` so the Markdown inside renders.

---

### Task 1: Extend the docs check (RED)

**Files:** Modify `tests/docs/setup-guide.test.ts`

- [ ] **Step 1:** Scan all three docs plus README. The npm-script, path, secret, banned-hash and `personalisaacw` checks run over `README.md`, `docs/SETUP.md`, `docs/TROUBLESHOOTING.md` and `docs/REFERENCE.md`. Paths and links: also check that relative Markdown links between these docs (`](TROUBLESHOOTING.md#anchor)`, etc.) point to an existing file. Where an anchor is given, it must match a heading in that file, using GitHub slug rules: lowercase, spaces become `-`, punctuation except `-` removed.
- [ ] **Step 2:** Add or adjust the essentials tests:
  - SETUP.md is at most 170 lines and contains none of `label may differ` or `—`.
  - SETUP.md keeps its current essentials (`22.12`, `node -v`, `git --version`, the clone URL, `business portfolio`, `Instagram Tester`, `instagram_manage_insights`, `You should see`), and also contains `database_id`, `TROUBLESHOOTING.md` and `REFERENCE.md`.
  - TROUBLESHOOTING.md contains each of the three `npx wrangler d1 execute ig-dashboard --remote --command "..."` lines exactly as in `6455194:docs/SETUP.md`. Copy them into the test as constants. They hold no private values.
  - REFERENCE.md contains `npm run spike` and `BREAKOUT_MULTIPLIER`.
  - At most one `[!WARNING]` in SETUP.md.
- [ ] **Step 3:** Run `npx vitest run --project shared tests/docs`. Expected: FAIL, because the new files are missing and SETUP.md is over 170 lines.
- [ ] **Step 4:** Commit with `test(docs): extend docs check to split setup docs and line budget`.

### Task 2: Write the three docs (GREEN)

**Files:** Modify `docs/SETUP.md`. Create `docs/TROUBLESHOOTING.md` and `docs/REFERENCE.md`.

- [ ] **Step 1:** Write `TROUBLESHOOTING.md` and `REFERENCE.md` first, moving every non-main-path fact from the old SETUP.md.
- [ ] **Step 2:** Rewrite `SETUP.md` to the design and constraints. Use this as the target for step style:

  > 7. Select **App roles** > **Roles** > **Add People** > **Instagram Tester**, and enter your Instagram username.
  > 8. On **instagram.com** (not the app), go to **Settings** > **Website permissions** > **Apps and websites** > **Tester invites** and accept.

- [ ] **Step 3:** Write a fact map in the report: every fact or section of the old file, and where it now lives. Note anything deliberately merged.
- [ ] **Step 4:** Run `npx vitest run --project shared tests/docs` (PASS), then `npm test` (all green, no `.dev.vars`).
- [ ] **Step 5:** Commit with `docs(setup): short main path, troubleshooting and reference split out`.

## Later

- Screenshots of the hardest Meta step, taken from a fresh test account.
- Everything still on the previous plan's Later list.
- Old references to "section 3 / section 8" in docs/RESUME-AFTER-META-RESTRICTION.md and "around line 133" in docs/RENAME-HOSTNAME.md are stale.
- docs/RENAME-HOSTNAME.md contains the owner's workers.dev subdomain: include it in the pre-public privacy audit. Do not quote the subdomain.
