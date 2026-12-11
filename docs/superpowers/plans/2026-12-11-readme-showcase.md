# Inkling README Showcase and Profile Card Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Annotated, real-screen showcase images for Inkling (a profile card cover plus a five-feature README tour), a README rebuilt around them, and the Inkling card staged on Isaac's GitHub profile.

**Architecture:** A demo seed scenario puts a post mid-first-hour. A Playwright script captures raw screens from the local demo, then renders HTML templates (device frames + teal callout pills, defined as data in `scenes.ts`) to PNGs in `docs/showcase/`. The README references those PNGs with `<picture>` light/dark sources. The profile repo gets the cover and a card in place of Reel Intelligence on a local branch.

**Tech Stack:** TypeScript, tsx, Playwright (Chromium), Vitest (node project `shared`), pngjs, Wrangler demo env, GitHub-flavoured Markdown.

**Spec:** `docs/superpowers/specs/2026-12-11-readme-showcase-design.md`

## Global Constraints

- Every screen is the real app in demo mode; never real account data, never hand-drawn UI.
- Brand from `DESIGN.md`: dark field `#0B101B`, surface `#141B29`, ink `#EEF2F8`, ink-2 `#AAB4C5`, line `#253046`, signal `#2DD4BF`, signal-soft `#0E2F2E`, signal-text `#5EEAD4`; light: paper `#F5F7FA`, surface `#FFFFFF`, ink `#131A2A`, ink-2 `#4A5468`, line `#E2E7EE`, signal `#0A8478`, signal-soft `#DDF3F0`, signal-text `#08675E`. System UI font stack. No gradient text, no emoji icons.
- Mark: use the path data from `src/web/components/brand/markPaths.ts` (`MARK_PATHS.full`), line in ink, drop `#2DD4BF`. Never redraw it.
- Cover headline exactly: "Know in the first hour whether a post is taking off." Cover pills exactly: "0.9× vs your usual post" (with "0.9×" in signal-text), "Weekly posting goal", "Live views, by the minute". Chips: "Cloudflare free tier", "Installable on iPhone". (If the live scenario changes the ratio shown, the pill uses the ratio on the captured screen.)
- Cover is 1200×630 CSS px rendered at 2× (2400×1260), dark only. Tour images at 2×, light and dark.
- Each image file under 400 KB. Callout pill text at least 20 CSS px at 1200 px width.
- Demo port is configurable: scripts read `SHOWCASE_PORT` (default `8798`), because 8787 is often taken by other worktrees.
- Copy rules: plain language, short sentences, no em dashes in README copy, sentence case headings.
- Commits authored as `Isaac Wang <personalisaacw@gmail.com>`; no Claude attribution or co-author trailers anywhere.
- The worktree has no `node_modules`: run `npm ci` once (or symlink the main checkout's) before testing.

## Review Focus

- Live scenario leaking into the default demo: `npm run demo` must look exactly as before (newest post ~30 h old). Pinned in Task 1.
- Showcase run with no demo server up: the script must fail fast with a message naming the port, not write blank or error-page PNGs. Pinned in Task 2.
- Callouts pointing at the wrong thing after a UI change: callout targets are computed from DOM selectors at capture time, not hard-coded pixels, and a missing selector fails the run. Pinned in Task 2.
- Images that look fine in dark but broken in light GitHub theme (wrong `<picture>` source order, missing light file). Pinned in Task 4's README test.
- Stale "Gram Dash" copy anywhere a visitor lands (README, PRODUCT.md, page titles in images). Pinned in Task 4.

---

### Task 1: Live first-hour demo scenario

**Files:**
- Create: `scripts/demoPlan.ts`
- Modify: `scripts/seed-demo.ts` (replace inline `BASE_PLAN`/`PLAN` with `demoPlan(scenario)`), `package.json` (add script)
- Test: `tests/shared/demoPlan.test.ts`

**Interfaces:**
- Produces: `export type DemoScenario = 'default' | 'live'`; `export function demoPlan(scenario: DemoScenario): readonly PlanEntry[]` where `PlanEntry = { ageH: number; seed: number; type: 'REELS' | 'FEED'; caption: string }` (the `(i % 3) * 0.37` jitter stays applied inside). `seed-demo.ts` reads `process.env.DEMO_SCENARIO` (`'live'` or unset). npm script `"demo:seed:live": "wrangler d1 migrations apply ig-dashboard-demo --local --env demo && DEMO_SCENARIO=live tsx scripts/seed-demo.ts"`.

- [ ] **Step 1: Write the failing tests** in `tests/shared/demoPlan.test.ts`:
  - `default plan is unchanged`: `demoPlan('default')` deep-equals the current nine entries with jitter (first entry `ageH: 30`, caption "Behind the scenes of this week’s shoot").
  - `live plan puts the newest post mid-first-hour`: `demoPlan('live')[0].ageH * 60` is between 30 and 45 minutes, and the remaining entries equal `demoPlan('default')` (same seeds, captions, ages).
  - `live newest post is a Reel with a seed that breaks out`: type `'REELS'`, and `isBreakout(seed)` from `src/shared/demoCurves` is true, so the card reads above "your usual".
- [ ] **Step 2: Run** `npx vitest run tests/shared/demoPlan.test.ts` — expect FAIL (module not found).
- [ ] **Step 3: Implement** `scripts/demoPlan.ts` and wire it into `seed-demo.ts`. Live mode prepends a new newest post (`ageH` ≈ 0.6, caption "Golden hour edit, start to finish") and keeps every default post. The seed must still write the account-level follower/non-follower rows so the Home split appears for the live post; check `demoAccountViews` covers ages under an hour.
- [ ] **Step 4: Run** `npx vitest run tests/shared/demoPlan.test.ts` — expect PASS. Then run `npm test` — expect all green (regression).
- [ ] **Step 5: Verify in the app.** `npm run build && npm run demo:seed:live && npx wrangler dev --env demo --port 8798 --inspector-port 9339`, open `http://localhost:8798/` at 390×844 dark. Expect: latest post minutes old, live chart with teal non-follower and periwinkle follower lines, "×your usual" badge above 1.0. Then `npm run demo:reset` and confirm the default newest post is back to ~30 h.
- [ ] **Step 6: Commit** `git add scripts/demoPlan.ts scripts/seed-demo.ts package.json tests/shared/demoPlan.test.ts && git commit -m "feat(demo): live first-hour seed scenario for showcase shots"`

### Task 2: Showcase capture and cover image

**Files:**
- Create: `scripts/showcase/scenes.ts` (data), `scripts/showcase/capture.ts` (Playwright capture), `scripts/showcase/render.ts` (HTML → PNG), `scripts/showcase/templates.ts` (HTML builders), `scripts/showcase/run.ts` (entry), `docs/showcase/cover.png`
- Modify: `package.json` (script `"showcase": "tsx scripts/showcase/run.ts"`), `.gitignore` (add `.showcase-raw/` and `.superpowers/`)
- Test: `tests/shared/showcaseScenes.test.ts`, `tests/shared/showcaseOutput.test.ts`

**Interfaces:**
- Produces in `scenes.ts`:
  - `type Callout = { text: string; emphasis?: string; selector: string; side: 'left' | 'right' | 'top' | 'bottom' }` — `selector` is a CSS selector in the captured page; `emphasis` is a prefix rendered in signal-text.
  - `type Shot = { id: string; route: string; viewport: 'desktop' | 'mobile'; scheme: 'light' | 'dark'; scenario: DemoScenario; fullPage?: boolean }`
  - `type Scene = { id: string; kind: 'cover' | 'phone' | 'laptop'; shots: Shot[]; callouts: Callout[]; title?: string; caption?: string; schemes: ('light' | 'dark')[] }`
  - `export const SCENES: Scene[]` (Task 2 adds `cover`; Task 3 adds the five tour scenes).
- Produces in `capture.ts`: `captureShot(shot: Shot, callouts: Callout[], port: number): Promise<{ png: string; targets: { x: number; y: number }[] }>` — saves a raw screenshot under `.showcase-raw/` and returns each callout's target point (centre of the selector's bounding box, CSS px in the viewport). Dismisses the surface hint via `localStorage['gd-surface-hint'] = '1'` before load. Throws `Error('Showcase: selector not found: <selector> on <route>')` when a selector matches nothing.
- Produces in `render.ts`: `renderScene(scene: Scene, scheme: 'light' | 'dark', port: number): Promise<string>` — returns the written path `docs/showcase/<scene.id>-<scheme>.png` (cover: `docs/showcase/cover.png`).
- `run.ts` checks `http://localhost:${port}/api/health` first and exits 1 with `Showcase: no demo server on port <port>. Start it with ...` if it isn't 200. Accepts optional scene ids as args to render a subset.

- [ ] **Step 1: Write the failing tests.**
  - `tests/shared/showcaseScenes.test.ts`: every scene id is unique; every scene has 2–3 callouts (cover exactly 3, in the order and wording from Global Constraints); every callout `text` ≤ 32 chars; `cover` has `schemes: ['dark']` and shots for desktop and mobile Home.
  - `tests/shared/showcaseOutput.test.ts` (skips with a clear message if `docs/showcase/cover.png` is absent): read with pngjs; `width === 2400 && height === 1260`; file size < 400 * 1024.
- [ ] **Step 2: Run** `npx vitest run tests/shared/showcase*.test.ts` — expect FAIL (no `scenes.ts`).
- [ ] **Step 3: Implement** scenes, capture, templates and render. The cover template reproduces the approved mockup A layout (reference: `docs/showcase/reference/cover-directions.html`, copy it there from `.superpowers/brainstorm/7178-1797011541/content/cover-directions.html` and keep only option A): pitch left at x=64, browser frame (26 px bar, three dots, 12 px radius) at left 540 / top 72 / width 620, phone frame (34 px radius, 7 px bezel) overlapping at left 488 / top 250 / width 172, three pills with 2 px teal leader lines and 6 px target dots. Leader-line targets come from `captureShot` targets scaled into the frame, not hand-placed. Render with Playwright `page.setContent` at 1200×630, `deviceScaleFactor: 2`. If a PNG exceeds 400 KB, add `sharp` as a devDependency and re-encode (`png({ palette: true, quality: 95, effort: 10 })`), then check for banding in the verify step.
- [ ] **Step 4: Generate.** Start the demo with the live scenario (Task 1 Step 5 commands), then `SHOWCASE_PORT=8798 npm run showcase cover`. Expect `docs/showcase/cover.png` written. Stop the server and run `SHOWCASE_PORT=8798 npm run showcase cover` again: expect exit 1 with the "no demo server" message.
- [ ] **Step 5: Run** `npx vitest run tests/shared/showcase*.test.ts` — expect PASS.
- [ ] **Step 6: Verify loop (UI-WORKFLOW).** State the expectation (matches mockup A; pills point at the ×usual badge, the weekly goal tile and the live chart line; wordmark in ink, not grey). Open the PNG at full size and at 430 px wide (embed it in a scratch HTML page and screenshot at 430 px). Name any gap in measurable terms and fix. Max 3 rounds, then report.
- [ ] **Step 7: Commit** `git add scripts/showcase docs/showcase package.json .gitignore tests/shared/showcase*.test.ts && git commit -m "feat(showcase): capture pipeline and profile cover image"`

### Task 3: Feature tour images

**Files:**
- Modify: `scripts/showcase/scenes.ts` (add five scenes), `scripts/showcase/templates.ts` (phone and laptop templates)
- Create: `docs/showcase/{first-hour,audience,why-it-worked,growth,weekly-goal}-{light,dark}.png`
- Test: extend `tests/shared/showcaseScenes.test.ts` and `tests/shared/showcaseOutput.test.ts`

**Interfaces:**
- Consumes: `Scene`, `Callout`, `captureShot`, `renderScene` from Task 2.
- Produces: scene ids `first-hour`, `audience`, `why-it-worked`, `growth`, `weekly-goal`, each `schemes: ['light', 'dark']`; canvas 1200×750 CSS px at 2× (2400×1500). Template `phone` = mockup B (phone 264 px wide incl. bezel, pills on one side with leader lines). Template `laptop` = cover's browser frame at ~760 px wide, pills on the right. Background: paper with a faint signal glow in light; `#0B101B` with glow in dark.

- [ ] **Step 1: Write the failing tests.** Scenes test: the five ids exist in this order after `cover`; kinds are `phone`, `phone`, `laptop`, `phone`, `phone`; `first-hour` and `audience` use `scenario: 'live'`. Output test: for each id and scheme the file exists, is 2400×1500 and < 400 KB.
- [ ] **Step 2: Run** `npx vitest run tests/shared/showcase*.test.ts` — expect FAIL.
- [ ] **Step 3: Implement.** Scenes and callouts (≤ 32 chars each, plain wording; final copy is the implementer's call within these intents):
  - `first-hour` (mobile Home, live): views by the minute; ×your usual badge; capture healthy status.
  - `audience` (mobile, live post detail with "Follower vs Non-follower" toggle on): non-follower line; follower line; the split readout.
  - `why-it-worked` (desktop post detail, default scenario `demo-seed-1`): stats row; Drivers panel; views over time.
  - `growth` (mobile `/growth`): followers gained headline; post markers on the line; "after your posts" list.
  - `weekly-goal` (mobile Home or `/goal`): progress bar; streak "weeks met in a row"; day dots.
  Use stable selectors (add `data-showcase` attributes only if no stable selector exists, and list any you add in the commit message).
- [ ] **Step 4: Generate** with the demo running: `SHOWCASE_PORT=8798 npm run showcase` (the live scenario serves the live shots; the default-scenario shot uses `demo-seed-1`, which is present in both scenarios).
- [ ] **Step 5: Run** `npx vitest run tests/shared/showcase*.test.ts` — expect PASS; then `npm test` — expect green.
- [ ] **Step 6: Verify loop** on all ten images: expectation per image, view each in light and dark, check every pill lands on its target and nothing is clipped by the phone frame or the nav pill. Max 3 rounds.
- [ ] **Step 7: Commit** `git add scripts/showcase docs/showcase tests/shared && git commit -m "feat(showcase): five annotated feature tour images, light and dark"`

### Task 4: README and rename

**Files:**
- Modify: `README.md` (rewrite top half, keep scripts table and architecture below), `PRODUCT.md` (title "Product: Inkling" and any other "Gram Dash")
- Test: `tests/shared/readme.test.ts`

**Interfaces:**
- Consumes: image paths from Tasks 2–3 (`docs/showcase/cover.png`, `docs/showcase/<id>-<scheme>.png`).

- [ ] **Step 1: Write the failing test** `tests/shared/readme.test.ts`:
  - `README.md` and `PRODUCT.md` contain no "Gram Dash" (case-insensitive).
  - Every local `src`/`srcset` path in README exists on disk.
  - Every `<picture>` has a `prefers-color-scheme: dark` source pointing at a `-dark.png` and an `<img>` pointing at the matching `-light.png`, with non-empty `alt`.
  - Section order: H1 "Inkling" precedes "What it does", which precedes "Run it yourself", which precedes "How it works", which precedes "Scripts".
  - README links `docs/SETUP.md`.
- [ ] **Step 2: Run** `npx vitest run tests/shared/readme.test.ts` — expect FAIL.
- [ ] **Step 3: Write the README.** Order: cover image (full width) → `# Inkling` → one-line pitch (the tagline) and a sentence on what it is (private Instagram analytics on Cloudflare's free tier, minute by minute in the first hour) → link "Set it up yourself" to `docs/SETUP.md` → `## What it does`: five numbered features, each a short heading, one or two plain sentences, and its `<picture>` → `## Run it yourself`: `npm install` / `npm run demo`, then the SETUP.md link → `## How it works`: the existing architecture bullets, trimmed → `## Scripts`: existing table plus `demo:seed:live` and `showcase` rows. Keep it concise (see the user's preference for short docs).
- [ ] **Step 4: Run** `npx vitest run tests/shared/readme.test.ts` — expect PASS; `npm test` — green.
- [ ] **Step 5: Verify the rendered README.** Render with `gh api markdown -f mode=gfm -f text="$(cat README.md)"` into a scratch HTML page wrapped in github-markdown-css with image paths rewritten to absolute file URLs; screenshot at 1012 px (GitHub content width) and 390 px, light and dark. Expect images to switch with the theme and nothing to overflow.
- [ ] **Step 6: Commit** `git add README.md PRODUCT.md tests/shared/readme.test.ts && git commit -m "docs: Inkling README with annotated feature tour"`

### Task 5: Profile card (staged, not pushed)

**Files (in a clone of `personalisaacw/personalisaacw`, at `~/Git/per/personalisaacw`):**
- Create: `assets/inkling.png` (copy of `docs/showcase/cover.png`)
- Modify: `README.md` (replace the Reel Intelligence `<td>` in the second table row)

**Interfaces:**
- Consumes: `docs/showcase/cover.png` from Task 2.

- [ ] **Step 1: Clone and branch.** `gh repo clone personalisaacw/personalisaacw ~/Git/per/personalisaacw` (skip if present), `git checkout -b add-inkling`, confirm `git config user.email` is `personalisaacw@gmail.com`.
- [ ] **Step 2: Replace the card.** Same markup shape as the other cards:
  ```html
  <td width="50%" valign="top">
  <a href="https://github.com/personalisaacw/inkling"><img src="assets/inkling.png" alt="Inkling: know in the first hour whether an Instagram post is taking off"></a>
  <h3><a href="https://github.com/personalisaacw/inkling">Inkling</a></h3>
  Know in the first hour whether your Instagram post is taking off, with views captured minute by minute.
  <br><br>
  <a href="https://github.com/personalisaacw/inkling#what-it-does">See it in action</a> · <a href="https://github.com/personalisaacw/inkling/blob/main/docs/SETUP.md">Run your own</a><br>
  <sub>Every minute of the first hour captured · follower vs non-follower split · runs free on Cloudflare</sub>
  </td>
  ```
- [ ] **Step 3: Verify** with the Task 4 Step 5 render method at 1012 px, light and dark: the four cards align, the Inkling cover sits level with Jarvis, no "Reel Intelligence" text remains (`grep -c "Reel Intelligence" README.md` → 0).
- [ ] **Step 4: Commit locally only.** `git add assets/inkling.png README.md && git commit -m "Add Inkling to featured projects"`. Do not push: Isaac pushes once the Inkling repo is public.

---

## Later

- Animated "simulate new post" clip for the README hero (approach B).
- Add Inkling to the profile's "Now building" line.
- Re-run `npm run showcase` whenever a featured screen changes.
