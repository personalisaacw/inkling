# Inkling Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rename Gram Dash to Inkling with the N13 mark, move it to the ink-and-teal tokens, and build the bento Home, the surface styles and switcher, the component set and the motion set, without breaking any Keep item.

**Architecture:**
- Tailwind v4 with role tokens in `src/web/styles.css`, plus a small `src/web/surface/surfaces.css` for the surface recipes.
- Pure logic goes in small `.ts` modules that vitest tests in Node:
  - `src/shared/usual.ts`
  - `src/web/surface/*.ts`
  - `src/web/components/segmented.ts`
  - `src/web/home/heroModel.ts`
- Components are thin React wrappers over that logic. Behaviour that needs a browser is proven with Playwright e2e.
- The worker gains one additive field, `PostDetail.usualCurve`.

**Tech Stack:**
- Vite 8, React 19, TanStack Router/Query, ECharts 6
- Tailwind v4 (`@tailwindcss/vite`), vite-plugin-pwa
- Cloudflare Worker (Hono) + D1
- vitest 4 (`shared` project in Node, `worker` project in workers pool), Playwright 1.65

**Spec:** `docs/superpowers/specs/2026-12-04-inkling-redesign.md` (approved 2026-12-04). It cites:
- `docs/redesign/00-current-state.md`
- `docs/redesign/01-change-list.md`
- `DESIGN.md` (sections "Surface styles", "Components", "Motion", "Never do", "Charts")

Implementers read the spec section named in their task, and the DESIGN.md section when one is named.

## Global Constraints

### Identity and commits
- Every commit is authored and committed as `Isaac Wang <personalisaacw@gmail.com>`. Check with `git config --get user.email` before the first commit.
- No Claude attribution anywhere: no `Co-Authored-By`, no "Generated with", no session links.

### Colour and tokens
- No colour literal (hex, `rgb(`, `hsl(`) in `src/web/**/*.{ts,tsx}`. Colours come only from CSS variables in `src/web/styles.css`, which keeps teal swappable later.
- Token names and values are exactly the spec 5.2 table.

### Keep (regressions)
- Every existing test in `tests/e2e/demo.spec.ts` passes **unchanged**. The only allowed edit to that file is none; port handling lives in `playwright.config.ts`.
- Accessible names, roles and nesting listed in `01-change-list.md` "Keep" stay exactly as they are:
  - regions "Views chart", "Stats", "Metrics compared", "Most similar post", "Top comments"
  - `role=group` "Time window" and "Compare with" with `aria-pressed` buttons
  - "Analytical view", "Last 15 posts", "Simulate new post", "Open post", "Refresh"
  - the `^Live` heading, "Demo data"
  - `main ul > li`, `stats > div`, `grid > div > div`
- The `gd.post.*` storage keys are unchanged. New keys: `gd-surface`, `gd-surface-hint`.

### Motion and accessibility
- Under `prefers-reduced-motion: reduce`, only colour and opacity changes of 150ms or less remain.
- Glass becomes solid under `(prefers-reduced-transparency: reduce), (prefers-contrast: more)`.
- No horizontal overflow at 390px, and touch targets of at least 44px.
- Focus ring: 2px `var(--signal)`, 2px offset.
- DESIGN.md "Never do": no gradient text, no emoji icons, no row of identical stat cards.

### Environment
- Port 8787 is taken on this machine, and the orchestrator's dev server uses 8790.
  - Run e2e with `E2E_PORT=8791 npx playwright test …`.
  - Run a visual-check server with `E2E_PORT=8792 npm run demo:ci`, then open `http://localhost:8792`.
  - Never run two demo servers from the same checkout at once; they share `.wrangler/state`.
- New e2e tests go in new files `tests/e2e/redesign-*.spec.ts`, so `demo.spec.ts` stays untouched (planner's call; the spec lists new tests under the e2e heading without fixing a file).
- Unit tests in `tests/web/` run in Node with no DOM. To render a component, use `renderToStaticMarkup(createElement(...))` from `react-dom/server` in a `.test.ts` file. Do not add jsdom.

### UI verify loop (every task marked **[UI]**)
This is UI-WORKFLOW's verify loop:
1. Write the expected look in 1–2 lines.
2. Start the visual server on 8792.
3. Take screenshots at 1440×900 and 390×844, in light and dark (`emulateMedia({ colorScheme })`), in the states the task names.
4. Check the console for errors.
5. Judge against DESIGN.md and fix.

Save screenshots to the session scratchpad, not the repo. Use the Playwright MCP if you have it; otherwise use a throwaway script with `@playwright/test`'s `chromium`. Report what you checked.

## Review Focus

Each item has its test in the named task.

1. **Mobile tab bar covers content (T3).** At 390px the fixed bottom tab bar must not cover the last controls, and existing phone e2e clicks must not be intercepted. Expect body bottom padding equal to the bar height plus the safe area.
2. **A brand-new post with no capture yet, or no earlier posts (T11).** The hero shows the waiting copy, with no chip, no chart and no crash. With fewer than 3 earlier posts there is no chip and no usual line.
3. **localStorage throws or holds junk, as in Safari private mode (T15).** The surface falls back to `depth`, writes fail silently, and the inline pre-paint script never throws.
4. **No thumbnail, or a thumbnail that fails to load, in glass mode (T15).** The backdrop shows the token blend, never a blank or broken image.
5. **Long-press on an interactive element (T17).** Holding on a button, link, segmented control or chart must not open the gallery. Only page background and tile background count.

---

## File map

| File | Responsibility | Task |
|---|---|---|
| `playwright.config.ts`, `package.json` (`demo:ci`) | `E2E_PORT` | T1 |
| `tests/e2e/redesign-layout.spec.ts` | overflow at 390 on every screen; tab bar clearance | T1, T3 |
| `src/web/styles.css` | role tokens, radius, `.metric`, `.tile` (depth), focus ring, motion tokens | T2, T18 |
| `tests/web/tokens.test.ts` | pins 5.2 and checks for no colour literal in `src/web` | T2 |
| `src/web/components/brand/Mark.tsx`, `src/web/components/brand/markPaths.ts` | N13 mark | T3 |
| `src/web/routes/root.tsx` | lockup, Primary nav, tab bar, header menu, backdrop host | T3, T15, T17 |
| `docs/brand/mark/export.cjs`, `public/icons/*`, `index.html`, `vite.config.ts` | name and icons | T4 |
| `src/web/components/Icon.tsx`, `LiveRing.tsx`, `Tooltip.tsx`, `Skeleton.tsx`, `RollingNumber.tsx` | components | T5–T8 |
| `src/web/components/SegmentedControl.tsx`, `src/web/components/segmented.ts` | segmented control | T9 |
| `src/shared/usual.ts`, `src/shared/api-types.ts`, `src/worker/api.ts` | "your usual" | T10 |
| `src/web/home/heroModel.ts`, `src/web/home/FirstHourChart.tsx`, `src/web/home/*Tile.tsx`, `src/web/routes/index.tsx` | Home bento | T11, T12 |
| `src/web/routes/posts.tsx` | Posts list | T13 |
| `src/web/routes/PostPage.tsx`, `src/web/components/post/*`, `src/web/components/charts/StagedChart.tsx` | post detail | T14 |
| `src/web/surface/surface.ts`, `surfaces.css`, `GlassBackdrop.tsx` | surface store, recipes, backdrop | T15 |
| `src/web/surface/spotlight.ts`, `useSpotlight.ts` | spotlight | T16 |
| `src/web/surface/longPress.ts`, `SurfaceGallery.tsx`, `HeaderMenu.tsx`, `SurfaceHint.tsx` | switcher | T17 |
| `src/web/main.tsx` (router options), view-transition names | motion | T18, T19 |

## Order

- T1 → T2 → T3 → T4 → (T5, T6, T7, T8, T9) → T10 → T11 → T12 → T13 → T14 → T15 → T16 → T17 → T18 → T19.
- T5–T9 are independent of each other (disjoint files), but **run them one after another**. All implementers share one worktree, one git index and one `.wrangler/state`, so parallel runs would collide.

---

## Phase 1: Foundation

### Task 1: E2E port and baseline

**Files:**
- Modify: `playwright.config.ts`, `package.json` (script `demo:ci`)
- Create: `tests/e2e/redesign-layout.spec.ts`

**Interfaces:**
- Produces: `E2E_PORT` env var (default 8787), honoured by Playwright and `demo:ci`.

- [ ] **Step 1: Make the port configurable.**
  - `playwright.config.ts`: `const port = process.env.E2E_PORT ?? '8787'`. Use it in `baseURL` and in `webServer.url` (`http://localhost:${port}/api/health`).
  - `package.json` `demo:ci`: end with `wrangler dev --env demo --port ${E2E_PORT:-8787}`. Playwright passes env through to the webServer.
- [ ] **Step 2: Write the Keep test for overflow at 390.** Add to `tests/e2e/redesign-layout.spec.ts`:
  ```ts
  for (const path of ['/', '/posts', '/posts/<first seeded id via /api/posts>']) {
    test(`no horizontal overflow at 390 on ${path}`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      // resolve the post id from page.request.get('/api/posts')
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    });
  }
  ```
- [ ] **Step 3: Run the full baseline.**
  - Run `npm test && npm run typecheck && E2E_PORT=8791 npx playwright test`.
  - Expected: everything passes against the current code. If a pre-existing test fails, stop and report; don't fix it here.
- [ ] **Step 4: Commit.** Message: `test: configurable e2e port and 390px overflow baseline`.

### Task 2: Ink-and-teal tokens, type, radius, tile base

Spec 5.2 and 5.3. DESIGN.md "Colour", "Type", "Spacing and shape".

**Files:**
- Modify: `src/web/styles.css`, `tests/web/tokens.test.ts`, `DESIGN.md` (Colour section only)
- Modify every token user:
  - `src/web/components/Button.tsx`, `Sparkline.tsx`, `StatusBadge.tsx`, `MetricCard.tsx`
  - `src/web/components/post/Delta.tsx`, `StatsBand.tsx`, `MetricGrid.tsx`, `SimilarPost.tsx`
  - `src/web/routes/index.tsx` (the "Open post" link colour), `src/web/routes/root.tsx` (nav underline)
  - every `rounded-panel` user

**Interfaces:**
- Produces:
  - CSS vars: `--paper --surface --ink --ink-2 --ink-3 --line --signal --signal-soft --signal-text --series-follower --series-nonfollower --good --warn --bad --action --action-ink`, mapped in `@theme` as `--color-<name>`.
  - Radii `--radius-control` 10px, `--radius-tile` 16px, `--radius-pill` 999px, giving utilities `rounded-control`, `rounded-tile`, `rounded-pill`.
  - Classes:
    - `.metric`: weight 700, `letter-spacing:-0.045em`, tabular-nums, line-height 1.02
    - `.metric-unit`: normal tracking, `0.45em`, ink-3
    - `.tile`: surface fill, `rounded-tile`, the DESIGN.md soft-depth shadow stack and hairline. T15 adds the other styles.
- Removed: `--accent`, `--accent-soft`, `--band*`, `--radius-panel`.

- [ ] **Step 1: Rewrite `tests/web/tokens.test.ts`.** It keeps the light/dark split by the dark media marker.
  - Map `differing` holds the exact 5.2 values for `paper surface ink ink-2 ink-3 line signal signal-soft signal-text series-follower warn bad`, e.g. `signal: ['#0A8478', '#2DD4BF']`. Compare case-insensitively.
  - Declared once in `:root`:
    - `--series-nonfollower: var(--signal)`
    - `--good: var(--ink-2)`
    - `--action: var(--ink)`
    - `--action-ink: var(--paper)`
  - `css` contains none of `--accent`, `--band`, `#c13584`, `#f06ba8`, `live-pulse`.
  - `@theme` maps each token as `--color-<n>: var(--<n>);`.
  - `--radius-tile: 16px`, `--radius-control: 10px`, `--radius-pill: 999px`.
  - No colour literal in `src/web`: walk `src/web` recursively for `.ts`/`.tsx` files and assert none matches `/(?<![\w&])#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b|\brgba?\(|\bhsla?\(/i`.
- [ ] **Step 2: Run it and see it fail.** `npx vitest run tests/web/tokens.test.ts`. Expected: FAIL on the values and the removed tokens.
- [ ] **Step 3: Rewrite the tokens and move every use.** Rewrite the `:root`, dark and `@theme` blocks to 5.2. Then move each use, by meaning:
  - Button primary → `bg-action text-action-ink`
  - links, live and charts → `signal` / `text-signal-text`
  - Sparkline and SimilarPost `var(--accent)` → `var(--signal)`
  - MetricGrid's own bar → `var(--signal)`
  - StatusBadge `accent` tone → `signal-text`; its `good` tone already maps to `--good`
  - Delta: up `text-signal-text`, down `text-bad`, flat `text-ink-2`
  - StatsBand: `bg-surface text-ink border border-line`, inner lines `border-line`, label `text-ink-2`. Keep every element, aria-label and class that sets layout.
  - nav active underline → `border-signal`
  - focus ring → `var(--signal)`
  - `.live-dot` → `var(--signal)` for now (T5 replaces it)
  - `rounded-panel` → `rounded-tile`
  - MetricCard's number → `.metric`
  - Update the DESIGN.md Colour section to the 5.2 table and the roles, with a note that teal is "for now".
- [ ] **Step 4: Run the checks.**
  - `npm test && npm run typecheck`: PASS.
  - `E2E_PORT=8791 npx playwright test`: PASS. The stats-band e2e tests matter most here.
- [ ] **Step 5: [UI] Verify loop.** Check home, posts and post at 1440/390, light and dark, against `docs/redesign/before/`. Expect the same layout, teal where magenta was, and a light stats tile. No contrast problems.
- [ ] **Step 6: Commit.** Message: `feat: ink and teal role tokens, metric type and tile radius`.

### Task 3: Mark, header lockup, Primary nav and mobile tab bar

Spec 5.1 (Mark, lockup) and 5.5 Shell. Brand artefacts: `docs/brand/mark/mark.js`, `docs/brand/14-mark-system.html`.

**Files:**
- Create:
  - `src/web/components/brand/markPaths.ts`: path data per tier, generated once from `mark.js` 'now' with a header comment naming the generator command
  - `src/web/components/brand/Mark.tsx`
  - `tests/web/mark.test.ts`
- Modify: `src/web/routes/root.tsx`, `src/web/styles.css` (tab-bar clearance), `DESIGN.md` (add a "Brand" section: mark, tiers, lockup, clear space), `tests/e2e/redesign-layout.spec.ts`

**Interfaces:**
- Produces: `Mark({ size, title? }: { size: number; title?: string })`.
  - The tier comes from size: ≥48 full, 24–47 small, else fav.
  - Inline `<svg viewBox="0 0 64 64">`. The line and dashes use `stroke="currentColor"`; the drop uses `fill="var(--signal)"`.
  - It's `aria-hidden` unless `title` is given.
- The nav is a single `<nav aria-label="Primary">`: in the header at 640px and up, a fixed bottom tab bar below 640px. Tab items have a 16px icon (temporary inline SVG until T5 lands `Icon`, then switch) and a label, at least 44px tall.

- [ ] **Step 1: Write `tests/web/mark.test.ts`.**
  - Load `docs/brand/mark/mark.js` via `vm.runInNewContext` with a `module` object, as `export.cjs` does.
  - For each `(size, tier)` in `[[64,'full'],[32,'small'],[16,'fav']]`, collect every `d="…"` from `I.svg('now', { size, tier })`.
  - Expect them to equal, in order, the `d` values in `renderToStaticMarkup(createElement(Mark, { size }))`.
  - Also assert the markup contains `currentColor` and `var(--signal)`, and no `#`-hex.
- [ ] **Step 2: Run it and see it fail** (the module is missing).
- [ ] **Step 3: Implement `markPaths.ts` and `Mark.tsx`.** Generate the path strings from `mark.js` with a one-off node snippet, and record that snippet in the file header.
- [ ] **Step 4: Rebuild the shell.**
  - The header lockup is `<Mark size={24}/>` plus "Inkling": weight 650, `tracking-[-0.025em]`, still a link to `/` with a ≥44px target.
  - The active nav item gets a `--signal` indicator.
  - At <640px, `body` gets `padding-bottom: calc(<bar height> + env(safe-area-inset-bottom))`.
- [ ] **Step 5: Add e2e tests to `redesign-layout.spec.ts`.**
  - `header shows the Inkling lockup`: `page.locator('header')` has text "Inkling" and contains an `svg`.
  - `tab bar never covers main content at 390`: at 390×844 on `/posts`, scroll to the bottom. The last `main ul > li` bounding box bottom must be ≤ the `nav[aria-label="Primary"]` top.
  - `Primary nav is a bottom bar on mobile and in the header on desktop`: compare bounding-box positions.
- [ ] **Step 6: Run** `npx vitest run tests/web/mark.test.ts`, then `E2E_PORT=8791 npx playwright test`. All pass, including the phone tests in `demo.spec.ts`.
- [ ] **Step 7: [UI] Verify loop.** Check the header at 1440/390, light and dark, and the tab bar on all three screens. The mark is crisp at 24px and the drop is teal.
- [ ] **Step 8: Commit.** Message: `feat: Inkling mark, header lockup and mobile tab bar`.

### Task 4: Name and icons

Spec 5.1 (name, icon files, theme colours).

**Files:**
- Modify:
  - `docs/brand/mark/export.cjs`: add `--app` mode
  - `public/icons/*`: regenerated; add `icon-maskable-512.png`
  - `index.html`, `vite.config.ts`, `DESIGN.md` (title line)
- Create: `tests/e2e/redesign-brand.spec.ts`

**Interfaces:**
- `node docs/brand/mark/export.cjs --app` writes `favicon.svg`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png` (inset .58) and `apple-touch-icon.png` (180) into `public/icons/`, using direction 'now'.
- Colours:
  - light: tile `#F5F7FA`, ink `#131A2A`, drop `#0A8478`
  - favicon dark: ink `#EEF2F8`, drop `#2DD4BF`
- Without `--app`, the existing behaviour is unchanged.

- [ ] **Step 1: Write `tests/e2e/redesign-brand.spec.ts`.**
  - `title is Inkling`: `await expect(page).toHaveTitle('Inkling')`, and `meta[name=apple-mobile-web-app-title]` content is `Inkling`.
  - `manifest is Inkling`: fetch the manifest href from `link[rel=manifest]`. Expect:
    - `name` and `short_name` are `Inkling`
    - `description` is `Know in the first hour whether a post is taking off.`
    - `theme_color` and `background_color` are `#F5F7FA` (case-insensitive)
    - an icon with `purpose: 'maskable'` and src `icons/icon-maskable-512.png`
  - `favicon is the teal mark`: `/icons/favicon.svg` text contains `0A8478` and `2DD4BF` (case-insensitive) and no `c13584`.
  - `theme-color metas`: light `#F5F7FA`, dark `#0B101B`.
- [ ] **Step 2: Run it and see it fail.**
- [ ] **Step 3: Implement.**
  - Add `--app` to `export.cjs`, run it, and commit the generated files.
  - Update `index.html` (title, apple title, theme-color metas) and the `vite.config.ts` manifest.
- [ ] **Step 4: Run** `E2E_PORT=8791 npx playwright test`. All pass.
- [ ] **Step 5: [UI] Check.**
  - Open the four PNGs and the favicon (light and dark) at 100%.
  - The maskable icon's mark sits inside the 80% safe circle.
- [ ] **Step 6: Commit.** Message: `feat: rename to Inkling and regenerate icons in ink and teal`.

---

## Phase 2: Components

Each component lives in `src/web/components/`. Its tests are in `tests/web/<name>.test.ts`, rendered with `renderToStaticMarkup`.

### Task 5: Icon and LiveRing

Spec 5.7.

**Interfaces:**
- Produces:
  - `type IconName = 'views'|'reach'|'interactions'|'followers'|'clock'|'health'|'home'|'posts'|'style'|'external'`
  - `Icon({ name, label?, className? })`: a 16×16 `<svg>`, `stroke="currentColor"`, `stroke-width="1.75"`, `fill="none"`. `aria-hidden="true"` unless `label` is given, then `role="img" aria-label`.
  - `LiveRing({ className? })`: `<span class="live-ring" aria-hidden="true">`.
  - CSS `.live-ring`: a 8px signal dot with a 1.6s expanding ring. Under reduced motion there is no animation and the ring isn't visible.

- [ ] **Step 1: Write the tests.**
  - `icon.test.ts`: for every `IconName`, the markup has `width="16"`, `stroke-width="1.75"`, `aria-hidden="true"` and at least one `<path` or `<circle`. With a `label`, it has `role="img"`.
  - `liveRing.test.ts`: the markup has `live-ring` and `aria-hidden`. `styles.css` contains `.live-ring`, contains a reduced-motion block mentioning `.live-ring`, and no longer contains `live-dot`.
- [ ] **Step 2: See them fail.**
- [ ] **Step 3: Implement.**
  - Replace `.live-dot` and `live-pulse` in `styles.css` and the `index.tsx` usage with `LiveRing`.
  - Switch the T3 tab-bar glyphs to `Icon` `home`/`posts`.
  - Put icons beside the metric labels in `MetricCard`: add an `icon?: IconName` prop and pass it where the label is Views/Reach/Interactions/Followers.
- [ ] **Step 4: Run** `npm test && npm run typecheck`, then `E2E_PORT=8791 npx playwright test`.
- [ ] **Step 5: [UI] Verify loop.** Check the live state (after Simulate) and metric labels at 1440/390.
- [ ] **Step 6: Commit.** Message: `feat: icon set and live ring`.

### Task 6: Tooltip

Spec 5.7.

**Interfaces:**
- Produces: `Tooltip({ content, children, focusable = true }: { content: ReactNode; children: ReactElement; focusable?: boolean })`.
  - It clones the child with `aria-describedby`. When `focusable`, it adds `tabIndex=0` to a child that isn't natively focusable.
  - It shows a `role="tooltip"` element after 400ms of hover, or straight away on focus, and hides on Esc, blur or leave. It's positioned above, and flips below if clipped. It stays inside the viewport at 390px.
  - Use `focusable={false}` inside links (posts rows).

- [ ] **Step 1: Write the tests.**
  - Unit `tooltip.test.ts`: the static markup has no `role="tooltip"` and no `title=`, and the child carries `aria-describedby`.
  - E2E `tests/e2e/redesign-components.spec.ts` › `metric tooltip`:
    - On `/`, hover the hero views value.
    - The tooltip is not visible at 200ms, and is visible with the exact formatted number (`formatExact`) by 1s.
    - `Escape` hides it.
- [ ] **Step 2: See them fail.**
- [ ] **Step 3: Implement.** Replace `title=` on metric values with Tooltip in:
  - `MetricCard`
  - `TractionPanel` (the `whyMissing` spans)
  - the `posts.tsx` `Num`, with `focusable={false}`

  Leave `title` on non-metric text (captions, timestamps) alone.
- [ ] **Step 4: Run** the unit tests and e2e.
- [ ] **Step 5: [UI] Verify loop.** Check hover and keyboard focus at 1440, and the tooltip near the right edge at 390.
- [ ] **Step 6: Commit.** Message: `feat: tooltip replaces native titles on metrics`.

### Task 7: Skeleton

Spec 5.7.

**Interfaces:**
- Produces:
  - `Skeleton({ className })`: an `aria-hidden` block with class `skeleton` (shimmer; a static tint under reduced motion).
  - `HomeSkeleton()`, `PostsSkeleton()`, `PostSkeleton()`: each is `<div role="status">` with `<span className="sr-only">Loading</span>` plus blocks shaped like the final layout. HomeSkeleton matches the bento shape from T12; until then it uses the hero and two tiles.

- [ ] **Step 1: Write `skeleton.test.ts`.**
  - Each screen skeleton's markup has `role="status"` and `Loading`, and no `Loading…`.
  - No file in `src/web` contains `Loading…` or `Loading...`. Walk the files as in T2.
  - `styles.css` has a reduced-motion rule for `.skeleton`.
- [ ] **Step 2: See it fail.**
- [ ] **Step 3: Implement it and replace every "Loading…"** (`grep -rn "Loading" src/web`).
- [ ] **Step 4: Run** the unit tests and e2e.
- [ ] **Step 5: [UI]** Throttle the network in Playwright (`page.route` with a delay) and screenshot each skeleton at 1440/390, light and dark.
- [ ] **Step 6: Commit.** Message: `feat: skeleton loaders replace loading text`.

### Task 8: RollingNumber

Spec 5.7, DESIGN.md "Motion".

**Interfaces:**
- Produces: `RollingNumber({ value, format = formatCompact, className }: { value: number | null; format?: (n: number | null) => string; className?: string })`.
  - The element's `textContent` always equals `format(value)` exactly. Animated digit stacks must not add text: use pseudo-elements or `aria-hidden` wrappers whose text isn't in `textContent`. Easiest is CSS transforms on the real digit spans.
  - Digits roll over 300ms with `var(--ease-out)`, and each digit cell is fixed-width with tabular nums.
  - Under reduced motion it changes instantly.

- [ ] **Step 1: Write `rollingNumber.test.ts`.**
  - For `12345` with `formatExact`, the markup with tags stripped equals `formatExact(12345)`.
  - For `null`, it equals `formatCompact(null)`.
  - For `1_234_567` with `formatCompact`, it equals `formatCompact(1234567)`.
- [ ] **Step 2: See it fail.**
- [ ] **Step 3: Implement.** Wire it into `MetricCard` for `size="hero"` only, keeping the Tooltip.
- [ ] **Step 4: Run** the unit tests and e2e.
- [ ] **Step 5: [UI]** Watch the hero number change during a demo tick (live post). There's no width jump, and it's instant with reduced motion.
- [ ] **Step 6: Commit.** Message: `feat: rolling hero number`.

### Task 9: SegmentedControl

Spec 5.7.

**Files:**
- Create: `src/web/components/segmented.ts`, `src/web/components/SegmentedControl.tsx`, `tests/web/segmented.test.ts`

**Interfaces:**
- Produces from `segmented.ts`:
  - `stepEnabled(disabled: boolean[], from: number, dir: 1 | -1): number`: the next enabled index in `dir`, clamped (no wrap). Returns `from` if none.
  - `nearestEnabled(centers: number[], disabled: boolean[], x: number): number`: the index of the enabled option whose centre is closest to `x`. Ties go to the lower index.
  - `startsDrag(elapsedMs: number, dx: number): boolean`: `elapsedMs >= 180 || Math.abs(dx) >= 6`.
- Produces `SegmentedControl<T extends string | number>({ label, options, value, onChange, className? }: { label: string; options: { value: T; label: ReactNode; disabled?: boolean }[]; value: T; onChange: (v: T) => void; className?: string })`.
  - It renders `<div role="group" aria-label={label}>` with one `<button type="button" aria-pressed disabled?>` per option, each at least 44px.
  - A sliding pill sits under the active option. Dragging uses pointer capture, the pill scales 1.14, follows the pointer 1:1, then springs (`var(--spring)`) to `nearestEnabled` on release.
  - Arrow Left/Right call `onChange(options[stepEnabled(...)].value)` and move focus to it.
  - Reduced motion: no slide.

- [ ] **Step 1: Write the tests.**
  - `stepEnabled([false,true,false], 0, 1) === 2`
  - `stepEnabled([false,true,true], 0, 1) === 0`
  - `stepEnabled([false,false], 0, -1) === 0`
  - `nearestEnabled([10,30,50], [false,true,false], 29) === 0` (the 30 option is disabled, and the tie between 10 and 50 resolves low)
  - `nearestEnabled([10,30,50], [false,false,false], 41) === 2`
  - `startsDrag(179, 5) === false`, `startsDrag(180, 0) === true`, `startsDrag(0, -6) === true`
  - Static markup: `role="group"`, `aria-label`, and one `aria-pressed="true"` button.
- [ ] **Step 2: See them fail.**
- [ ] **Step 3: Implement.** It isn't adopted anywhere yet; T14 adopts it.
- [ ] **Step 4: Run** `npm test && npm run typecheck`.
- [ ] **Step 5: Commit.** Message: `feat: segmented control with hold-and-slide`.

---

## Phase 3: Home bento and Posts list

### Task 10: "Your usual" data

Spec 5.4, "× your usual" and "Your-usual curve".

**Files:**
- Create: `src/shared/usual.ts`, `tests/shared/usual.test.ts`
- Modify: `src/shared/api-types.ts` (add `usualCurve: number[] | null` to `PostDetail`, with a doc comment), `src/worker/api.ts:201-260`, `tests/worker/api.test.ts` (in the `post detail comparison` describe)

**Interfaces:**
- Produces:
  - `USUAL_MIN = 3`
  - `usualRatio(views: number | null | undefined, previousViews: (number | null)[]): number | null`: `views / mean(valid previous)`. It's null if `views` is null, there are fewer than 3 non-null previous values, or the mean is 0.
  - `meanCurve(curves: number[][]): number[] | null`: the element-wise mean over curves of equal length (61), or null if fewer than 3 curves.
  - `FINAL_AGE_MS = 48 * 3_600_000`
  - `finalUsualRatios(posts: PostSummary[], now: number): (number | null)[]`: aligned with `posts` (newest first). For post `i` aged ≥ `FINAL_AGE_MS` with non-null `latest.views`, the result is `usualRatio(views, posts.slice(i+1, i+16).map(p => p.latest?.views ?? null))`. Otherwise null.
  - `PostDetail.usualCurve`: `meanCurve` over `viewsCurve(e.pts, e.row.posted_at, 60)` for each `previous` post that has first-hour rows. It's null otherwise, including when there are no snapshots or no previous posts.

- [ ] **Step 1: Write `tests/shared/usual.test.ts`.**
  - `usualRatio(230, [100,100,100]) === 2.3`
  - `usualRatio(50, [100,null,100]) === null`
  - `usualRatio(50, [100,null,100,100]) === 0.5`
  - `usualRatio(null, [1,1,1]) === null`
  - `usualRatio(5, [0,0,0]) === null`
  - `meanCurve([[0,2],[0,4],[0,6]])` equals `[0,4]`
  - `meanCurve([[1],[1]]) === null`
  - `finalUsualRatios`: with 5 posts where only index 0 is under 48h, index 0 → null. Index 1 with views 200 and next posts' views [100,100,100] → 2. The last two indices → null (fewer than 3 after them).
- [ ] **Step 2: Write the worker tests** in `tests/worker/api.test.ts`, reusing that describe's seeding helpers.
  - `usualCurve is the mean first-hour curve of earlier posts`: seed 3 earlier posts with known snapshots. Assert `d.usualCurve.length === 61` and that index 10 and index 60 equal the hand-computed means.
  - `usualCurve is null with fewer than 3 earlier posts`: seed 2 → `null`.
- [ ] **Step 3: See both fail.** `npx vitest run tests/shared/usual.test.ts tests/worker/api.test.ts`.
- [ ] **Step 4: Implement** `usual.ts`, the type field and the worker computation (initialise to `null` beside `similar`; compute in the `if (previous.length)` block from `byPost`).
- [ ] **Step 5: Run** `npm test && npm run typecheck`. Expected: PASS, and the `query-plans` test is still green (no new SQL).
- [ ] **Step 6: Commit.** Message: `feat: your-usual ratio and first-hour usual curve`.

### Task 11: Hero model and first-hour chart

Spec 5.4, hero contents and first-hour chart. Use the `dataviz` skill when building the chart.

**Planner's decision for user confirmation:** "your usual" is a total-views curve. To compare like with like:
- The two series are drawn **stacked**: followers as the lower band, non-followers on top. So the top edge equals total views, which is what the dashed usual line compares against.
- Each band keeps its spec colour and stroke (non-follower signal at 2.6px with a light area; follower series-follower at 2.2px).

If the user prefers the spec's unstacked lines, drop the stacking and keep everything else.

**Files:**
- Create: `src/web/home/heroModel.ts`, `src/web/home/FirstHourChart.tsx`, `tests/web/heroModel.test.ts`

**Interfaces:**
- Produces:
  ```ts
  interface FirstHourSeries {
    upto: number;                     // last minute drawn: min(age, 60), or 60 when not live
    split: boolean;                   // false → one 'All views' line
    follower: number[];               // cumulative, length upto+1 (empty if !split)
    total: number[];                  // cumulative total (follower + non-follower, or dViews when !split)
    usual: number[] | null;           // detail.usualCurve
    now: number | null;               // minute of the "now" line; null when not live
  }
  interface HeroModel {
    live: boolean;
    heading: string;                  // `Live · ${age} min` | 'Latest post'
    waiting: boolean;                 // post.latest === null
    ratio: number | null;
    chip: { text: string; tone: 'up' | 'down' } | null; // '↑ 2.3× your usual' | '0.8× your usual'
    chart: FirstHourSeries | null;    // null when waiting or no detail
  }
  heroModel(post: PostSummary, detail: PostDetail | undefined, now: number): HeroModel
  ```
  - `live = now - post.postedAt < LIVE_WINDOW_MS`.
  - `ratio = usualRatio(post.latest?.views, detail?.previous.map(p => p.values.views) ?? [])`.
  - The chip text uses one decimal.
  - The cumulative series sum `detail.minute` rows with `minute ≤ upto` (`estFollower`, `estNonFollower`, `dViews`). `split` means at least one non-null `estFollower`.
- Produces `FirstHourChart({ series, label }: { series: FirstHourSeries; label: string })`:
  - an inline SVG, `role="img"` with `aria-label`, x over 0–60 and y from 0 to the max of total and usual
  - `var(--signal)` for the non-follower band and its stroke, `var(--series-follower)` for the follower band, `var(--ink-3)` dashed for usual
  - when `now` is set, a dashed `currentColor` "now" line with a signal dot and a `LiveRing`
  - when `!split`, a visible caption "All views · follower split not available yet"
  - the line paths have class `draw` for T18

- [ ] **Step 1: Write `tests/web/heroModel.test.ts`.**
  - Waiting: `latest: null` → `waiting: true`, `chip: null`, `chart: null`.
  - Fewer than 3 previous → `chip: null`, `chart.usual: null` when `usualCurve` is null.
  - Ratio 2.3 → `{ text: '↑ 2.3× your usual', tone: 'up' }`. Ratio 0.8 → `{ text: '0.8× your usual', tone: 'down' }`. Ratio exactly 1.0 → tone `up`.
  - Live at age 20 → `heading 'Live · 20 min'`, `chart.upto 20`, `chart.now 20`, `total.length 21`.
  - Not live (age 300) → `heading 'Latest post'`, `upto 60`, `now null`.
  - No `estFollower` anywhere → `split false`, `follower []`, and `total` from `dViews`.
  - `renderToStaticMarkup(FirstHourChart)` has `role="img"`, `var(--signal)`, `stroke-dasharray`, and no hex.
- [ ] **Step 2: See it fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test && npm run typecheck`.
- [ ] **Step 5: Commit.** Message: `feat: hero model and first-hour chart`.

### Task 12: Home bento [UI]

Spec 5.4. DESIGN.md "Surface styles" (bento), "Components", "Never do".

**Files:**
- Create: `src/web/home/HeroTile.tsx`, `src/web/home/SupportTiles.tsx` (NonFollowerTile, CaptureTile, FollowersTile, AudienceTile)
- Modify: `src/web/routes/index.tsx`, `src/web/components/Skeleton.tsx` (HomeSkeleton to the bento shape)
- Create: `tests/e2e/redesign-home.spec.ts`

**Interfaces:**
- Consumes: `heroModel`, `FirstHourChart` (T11), `LiveRing`/`Icon` (T5), `Tooltip` (T6), `HomeSkeleton` (T7), `RollingNumber` via `MetricCard size="hero"` (T8), `usePost`.
- Layout:
  - **≥1024px:** `grid-cols-12`. The hero is `col-span-8 row-span-2`. The four support tiles are `col-span-4`, with unequal heights.
  - **<1024px:** the hero, then non-followers and capture side by side (half width), then followers and audience at full width.
  - Every tile is `.tile`.
- Hero:
  - a `<section aria-labelledby="latest-heading">` with `h2#latest-heading` = `model.heading`, plus `LiveRing` when live
  - the caption as `<p>` (line-clamp 2)
  - "posted …"
  - `MetricCard label="Views" size="hero"`
  - the chip as `<span>` (up: `bg-signal-soft text-signal-text`; down: `bg-line text-ink-2`; `rounded-pill`)
  - `FirstHourChart`
  - the link "Open post →" to `/posts/$id`, text `text-signal-text`
- The health strip, Refresh, "Simulate new post" and the error text sit in a slim row above the grid.
- `usePost(newest?.id)` is always called, not only when live.

- [ ] **Step 1: Write `tests/e2e/redesign-home.spec.ts`.**
  - `home shows the your-usual chip and first-hour chart after Simulate`: click "Simulate new post", wait for `heading /^Live/` (30s).
    - Expect `getByRole('img', { name: /first hour/i })` to be visible.
    - Expect `getByText(/× your usual/)` to be visible within 90s. If the seeded data can't yield 3 earlier values at the new post's age, investigate with superpowers:systematic-debugging; don't weaken the test.
  - `home is a bento on desktop`: at 1440, the hero's bounding-box width is greater than 1.8 × the first support tile's width, and the two tops are equal.
  - `home stacks on mobile`: at 390, the hero's top is above every support tile, and no overflow.
- [ ] **Step 2: See them fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test && npm run typecheck && E2E_PORT=8791 npx playwright test`. All pass, including `simulate new post shows the live card` and `a new post opens on the 15m stage…` unchanged.
- [ ] **Step 5: [UI] Verify loop.**
  - Home at 1440/390, light and dark.
  - States: latest (not live), live after Simulate, waiting-for-first-capture, no earlier posts (route-mock `/api/posts/*` with `previous: []`, `usualCurve: null`), loading skeleton, and posts error.
  - Compare against `docs/redesign/before/home-*`. Then run `/impeccable critique home` and fix any P0/P1.
- [ ] **Step 6: Commit.** Message: `feat: bento home with your-usual chip and first-hour chart`.

### Task 13: Posts list [UI]

Spec 5.5, Posts list.

**Files:**
- Modify: `src/web/routes/posts.tsx`
- Create: `tests/e2e/redesign-posts.spec.ts`

**Interfaces:**
- Consumes: `finalUsualRatios` (T10), `Tooltip` (T6), `PostsSkeleton` (T7).
- The list is one `.tile` wrapping `<ul>`, with rows as `li > Link`, hairline separators and no hover background jump.
- A "vs usual" figure on each row:
  - `${r.toFixed(1)}×`, in `text-signal-text` when ≥1.0 and `text-ink-2` otherwise
  - `–` when null
  - Tooltip text: "Final views compared with the average of the 15 posts before it. Shown once a post is 2 days old."
  - On mobile it sits under the views figure.

- [ ] **Step 1: Write the tests.**
  - `posts rows show vs usual`: on `/posts`, `main ul > li` count is still 8, and at least one row contains text matching `/^\d+\.\d×$/`.
  - `no overflow at 390` is covered by T1.
- [ ] **Step 2: See them fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the full e2e suite.
- [ ] **Step 5: [UI] Verify loop.** Check posts at 1440/390, light and dark, a long caption (route-mock a 200-character caption), the loading skeleton and the error state.
- [ ] **Step 6: Commit.** Message: `feat: restyled posts list with vs-usual figure`.

---

## Phase 4: Post detail

### Task 14: Post detail restyle and SegmentedControl adoption [UI]

Spec 5.5, Post detail.

**Files:**
- Modify:
  - `src/web/routes/PostPage.tsx`
  - `src/web/components/post/StatsBand.tsx`, `MetricGrid.tsx`, `ViewToggle.tsx`, `SimilarPost.tsx`, `TopComments.tsx`
  - `src/web/components/charts/StagedChart.tsx`, `TractionPanel.tsx`
- Create: `tests/e2e/redesign-post.spec.ts`

**Interfaces:**
- Consumes: `SegmentedControl` (T9), `Icon`, `Tooltip`, `PostSkeleton`.
- "Time window" becomes `SegmentedControl label="Time window"`; unreached stages become `disabled`. "Compare with" becomes `SegmentedControl label="Compare with"`. Button names stay `15m`/`1h`/`12h`/`60h` and `Last 15 posts`, etc.
- Every section is a `.tile`. Stats is a `.tile` and keeps `aria-label="Stats"` and its `> div` children.
- Analytical view keeps its name and `aria-pressed`, restyled as an icon button at least 44px.

- [ ] **Step 1: Write the test.**
  - `time window supports arrow keys`: open the breakout post (as `demo.spec.ts` › `breakout post shows one staged views chart` does).
  - Focus the pressed stage button and press `ArrowRight`. The next enabled stage has `aria-pressed="true"`. On the newest simulated post, `ArrowRight` from `15m` stays on `15m` (later stages are disabled).
- [ ] **Step 2: See it fail.**
- [ ] **Step 3: Implement.** Keep the chart header height stable (the existing test `phone chart header keeps its height…`).
- [ ] **Step 4: Run** `npm test && npm run typecheck && E2E_PORT=8791 npx playwright test`. Every `demo.spec.ts` test passes unchanged.
- [ ] **Step 5: [UI] Verify loop.**
  - Post detail at 1440/390, light and dark, in both the simple and analytical views, and on every stage.
  - Also check: no earlier posts, the comments permission and other-failure messages, capture gaps, and a 7-digit number in Stats.
  - Compare against `docs/redesign/before/post-*`, then run `/impeccable critique post detail`.
- [ ] **Step 6: Commit.** Message: `feat: post detail on tiles with segmented controls`.

---

## Phase 5: Surfaces

### Task 15: Surface store, recipes and glass backdrop [UI]

Spec 5.6, recipes and glass. DESIGN.md "Surface styles" (copy the recipe values exactly).

**Files:**
- Create:
  - `src/web/surface/surface.ts`, `src/web/surface/surfaces.css` (imported from `styles.css`), `src/web/surface/GlassBackdrop.tsx`
  - `tests/web/surface.test.ts`, `tests/e2e/redesign-surface.spec.ts`
- Modify: `index.html` (inline pre-paint script), `src/web/routes/root.tsx` (mount the backdrop)

**Interfaces:**
- Produces:
  - `type Surface = 'depth' | 'glass' | 'spotlight'`
  - `SURFACES: readonly Surface[]`
  - `SURFACE_KEY = 'gd-surface'`
  - `readSurface(storage: Pick<Storage, 'getItem'> | null): Surface`: returns `'depth'` on a missing, invalid or throwing store
  - `writeSurface(storage: Pick<Storage, 'setItem'> | null, s: Surface): void`: never throws
  - `useSurface(): [Surface, (s: Surface) => void]`: sets `document.documentElement.dataset.surface` and persists
- CSS:
  - `html[data-surface="glass"] .tile` and `html[data-surface="spotlight"] .tile` use the DESIGN.md recipes.
  - `--spot` is `var(--signal)` in light and `var(--signal-text)` in dark.
  - Reduced transparency or more contrast makes glass tiles `background: var(--surface)` with no backdrop-filter.
- The inline script in `<head>` duplicates the `readSurface` rules (allowed values only, wrapped in try/catch) and sets `data-surface` before paint.
- `GlassBackdrop({ url }: { url: string | null })`:
  - renders only when the surface is glass
  - a fixed full-viewport `aria-hidden` layer: `blur(60px) saturate(140%)`, scale 1.2, brightness 0.7 in dark
  - a paper overlay at 55% in light and 35% in dark, using `color-mix` with tokens
  - on `url` null or image `onError`, it gets class `backdrop-fallback`: a gradient from `var(--ink)` to `var(--signal)`
  - its source is `usePosts().data?.[0]?.thumbnailUrl`

- [ ] **Step 1: Write the unit tests.**
  - `readSurface(null) === 'depth'`
  - `readSurface({ getItem: () => 'glass' }) === 'glass'`
  - `readSurface({ getItem: () => 'neon' }) === 'depth'`
  - `readSurface({ getItem: () => { throw new Error() } }) === 'depth'`
  - `writeSurface({ setItem: () => { throw new Error() } }, 'glass')` does not throw
  - `SURFACES` deep-equals `['depth','glass','spotlight']`
- [ ] **Step 2: Write the e2e tests.**
  - `surface set before paint`: `addInitScript` sets `localStorage['gd-surface']='glass'`; after `goto('/')`, `html` has `data-surface="glass"`.
  - `invalid stored surface falls back to depth`: same with `'neon'` → `depth`.
  - `glass backdrop falls back without a thumbnail`: route-mock `/api/posts` with `thumbnailUrl: null` on the first post, set glass → `.backdrop-fallback` is visible.
  - `reduced transparency makes glass solid`: in glass, with `emulateMedia({ contrast: 'more' })`, the computed `backdrop-filter` of the first `.tile` is `none`.
- [ ] **Step 3: See them fail.**
- [ ] **Step 4: Implement.**
- [ ] **Step 5: Run** the unit tests and e2e.
- [ ] **Step 6: [UI] Verify loop.**
  - All three screens in each surface (spotlight is static until T16), at 1440/390, light and dark, and with the fallback backdrop.
  - Text contrast on glass is at least 4.5:1: sample with `npx impeccable detect http://localhost:8792`.
- [ ] **Step 7: Commit.** Message: `feat: surface styles with glass backdrop`.

### Task 16: Spotlight engine

Spec 5.6, Spotlight.

**Files:**
- Create: `src/web/surface/spotlight.ts`, `src/web/surface/useSpotlight.ts`, `tests/web/spotlight.test.ts`
- Modify: the bento grid (T12), the posts tile and the post detail container: attach `useSpotlight` to each grid root

**Interfaces:**
- Produces from `spotlight.ts`:
  - `edgeStrength(d: number): number` = `Math.max(0, 1 - d / 110) ** 1.4`
  - `lerp(a: number, b: number, t: number): number`
  - `stepStrength(current: number, target: number): number`: moves toward target by 0.2 of the gap when rising, 0.07 when falling
  - `distToRect(x: number, y: number, r: { left: number; top: number; right: number; bottom: number }): number`: 0 inside
  - `isSettled(a: number, b: number, eps = 0.001): boolean`
- `useSpotlight(ref: RefObject<HTMLElement>)`:
  - active only when the surface is `spotlight`, the pointer is `fine`, and motion is not reduced
  - one `pointermove` listener on the grid; the position lerps 0.2 per frame
  - per `.tile`, it sets `--lx`, `--ly`, `--edge`, `--fill`
  - the rAF loop stops when everything is settled
  - touch and reduced motion get a static edge from CSS (no JS)

- [ ] **Step 1: Write the tests.**
  - `edgeStrength(0) === 1`, `edgeStrength(110) === 0`, `edgeStrength(200) === 0`
  - `edgeStrength(55)` ≈ `0.5 ** 1.4` (to 6 decimal places)
  - `stepStrength(0,1) === 0.2`, `stepStrength(1,0)` ≈ `0.93`
  - `lerp(0,10,0.2) === 2`
  - `distToRect(5,5,{left:0,top:0,right:10,bottom:10}) === 0`, `distToRect(13,14,…) === 5`
  - `isSettled(1, 1.0005) === true`
- [ ] **Step 2: See them fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the tests and typecheck.
- [ ] **Step 5: [UI]** In spotlight at 1440, light and dark, move the pointer across the bento. Edges light up within ~110px and fade out slowly. Check `performance` for no rAF after it settles (log or a Performance trace).
- [ ] **Step 6: Commit.** Message: `feat: spotlight proximity engine`.

### Task 17: Switcher: long-press gallery, "Style…" menu, hint [UI]

Spec 5.6, Switcher.

**Files:**
- Create:
  - `src/web/surface/longPress.ts`, `src/web/surface/useLongPress.ts`, `src/web/surface/SurfaceGallery.tsx`, `src/web/surface/SurfaceHint.tsx`, `src/web/components/HeaderMenu.tsx`
  - `tests/web/longPress.test.ts`
- Modify: `src/web/routes/root.tsx`, `tests/e2e/redesign-surface.spec.ts`

**Interfaces:**
- Produces from `longPress.ts`:
  - `HOLD_MS = 450`, `CANCEL_PX = 8`
  - `pressState(elapsedMs: number, dist: number): 'pending' | 'fire' | 'cancel'`
  - `isPressTarget(el: Element): boolean`: false if the element or an ancestor matches `a, button, input, select, textarea, label, [role=button], [role=group], [role=radio], [role=dialog], [contenteditable], canvas, svg[role=img]`
- `useLongPress(onFire)` on `<main>` and the page background:
  - while pending, the page container scales to 0.965 (transform, `var(--ease-out)`)
  - it cancels on move ≥8px, on scroll, or on pointerup before 450ms
- `SurfaceGallery({ open, onClose })`:
  - `role="dialog" aria-modal="true" aria-label="Surface style"`
  - the page zooms to 0.66 behind it
  - a `role="radiogroup"` of three `role="radio"` previews named "Soft depth", "Frosted glass", "Spotlight", each a live mini render of tiles in that style, with `aria-checked` for the current one
  - side by side ≥640px, stacked below
  - choosing one calls `setSurface` and closes; Esc or a backdrop click cancels
  - focus is trapped, and on close it returns to the opener
- `HeaderMenu`:
  - a `<button aria-label="Display options" aria-haspopup="menu" aria-expanded>` (Icon `style`, at least 44px)
  - opens a `role="menu"` with `role="menuitem"` "Style…", which opens the gallery
  - arrow keys, Esc and focus return work
- `SurfaceHint`: shown once when `localStorage['gd-surface-hint']` is unset.
  - Copy: "Tip: press and hold the background to change the style."
  - It's a non-modal `role="status"` toast above the tab bar with a "Dismiss" button. It auto-hides after 8s and sets the key.
  - `pointer-events` only on its own box.

- [ ] **Step 1: Write the unit tests.**
  - `pressState(449, 0) === 'pending'`, `pressState(450, 7) === 'fire'`, `pressState(100, 8) === 'cancel'`
  - `isPressTarget` with a fake element tree: implement it via `el.closest(selector) === null`, and test with a stub `{ closest: (s) => … }`
- [ ] **Step 2: Write the e2e tests.**
  - `long-press opens the gallery and Glass persists`:
    - At 1440 on `/`, `mouse.move` to a point in `main` outside any tile (between bento tiles or below the grid; find it with `elementFromPoint` returning `main` or the grid), then `down`, wait 600ms, `up`.
    - Expect `dialog "Surface style"`. Click `radio "Frosted glass"`.
    - Expect `html[data-surface=glass]`. Reload; it's still glass.
  - `long-press on a button does nothing`: hold on "Refresh" for 600ms → no dialog.
  - `Style… opens from the keyboard`: Tab to "Display options", Enter, then ArrowDown/Enter on "Style…" → the dialog is visible and focus is inside it. Escape → the dialog is gone and focus is back on "Display options".
  - `hint shows once`: a fresh context shows the tip; after Dismiss and a reload, it's gone.
- [ ] **Step 3: See them fail.**
- [ ] **Step 4: Implement.** Make sure the hint never blocks an existing e2e click. The full `demo.spec.ts` must stay green.
- [ ] **Step 5: Run** `npm test && npm run typecheck && E2E_PORT=8791 npx playwright test`.
- [ ] **Step 6: [UI] Verify loop.** Check the hold feedback, the gallery at 1440 and 390, light and dark, keyboard focus rings, and the hint above the tab bar at 390.
- [ ] **Step 7: Commit.** Message: `feat: surface switcher with long-press gallery and Style menu`.

---

## Phase 6: Motion

### Task 18: Motion tokens, stagger, press and hover, chart draw-in, reduced-motion audit [UI]

Spec 5.8. DESIGN.md "Motion" (copy `--spring`'s `linear()` exactly).

**Files:**
- Modify: `src/web/styles.css`, `src/web/components/charts/EChart.tsx` / `StagedChart.tsx`, `src/web/home/FirstHourChart.tsx`, the tile containers on the three screens
- Create: `src/web/motion.ts` (`prefersReducedMotion(): boolean`), `tests/e2e/redesign-motion.spec.ts`

**Interfaces:**
- CSS tokens: `--ease-out`, `--spring`, `--dur-press:120ms`, `--dur-hover:200ms`, `--dur-number:300ms`, `--dur-view:420ms`, `--dur-draw:600ms`.
- Stagger: `.stagger > *` fades in and rises 8px, with `animation-delay: calc(var(--i) * 40ms)`. Containers set `style={{ '--i': n }}` on children. It runs on mount only.
- Press and hover:
  - `button:active` and `.tile.is-link:active` scale to 0.97.
  - In depth mode, `.tile.is-link:hover` lifts one shadow step.
  - Home hero and posts rows that are links get `is-link`.
- Charts:
  - ECharts `animation: !prefersReducedMotion()`, `animationDuration: 600`, `animationDurationUpdate: 0`.
  - The chart remounts on stage change (`key={stage}`), so only the first render and a stage change draw in; polling doesn't.
  - Home `.draw` paths use `pathLength="1"` and animate `stroke-dashoffset` from 1 to 0 over `var(--dur-draw)`.
- A single `@media (prefers-reduced-motion: reduce)` block disables all of the above, plus `.live-ring`, `.skeleton` shimmer, RollingNumber, the SegmentedControl slide, and the switcher scale and zoom.

- [ ] **Step 1: Write `tests/e2e/redesign-motion.spec.ts`.**
  - `reduced motion: nothing animates`:
    - `emulateMedia({ reducedMotion: 'reduce' })`. Simulate a post so the live ring and chart exist, and wait for `/^Live/`.
    - Then `await page.waitForTimeout(700)`.
    - Expect `document.getAnimations().filter(a => a.playState === 'running').length` to be 0.
    - Repeat on `/posts` and on post detail.
  - `motion on: tiles stagger`: without reduced motion, on `/`, the first two `.stagger > *` have different computed `animation-delay`.
- [ ] **Step 2: See them fail** (the live ring alone should fail the first test only if the reduced-motion rules are missing; the stagger test fails).
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the full suite: `npm test && npm run typecheck && E2E_PORT=8791 npx playwright test`.
- [ ] **Step 5: [UI]** Screen-record or take frame screenshots at 100ms intervals of Home's first load and a stage change. Then check reduced motion in each surface.
- [ ] **Step 6: Commit.** Message: `feat: motion tokens, stagger, press feedback and chart draw-in`.

### Task 19: Shared-element view transitions [UI]

Spec 5.8, View transitions; change-list decision 2 (from Home and the Posts list).

**Files:**
- Modify:
  - `src/web/main.tsx`: `createRouter({ …, defaultViewTransition: !prefersReducedMotion() })`, so TanStack Router feature-detects `startViewTransition`
  - `src/web/styles.css`: `::view-transition-group(*) { animation-duration: var(--dur-view); animation-timing-function: var(--ease-out) }`, and none under reduced motion
  - `HeroTile.tsx`, `posts.tsx` Row, `PostPage.tsx` header
- Create: `tests/e2e/redesign-transitions.spec.ts`

**Interfaces:**
- `viewTransitionName` style values: `th-<id>` on the thumbnail, `tt-<id>` on the title or caption, `vv-<id>` on the views figure.
- They're set on the Home hero, each posts row, and the post detail header for the same id. No other element on a page may share a name, including the Similar post thumbnail.

- [ ] **Step 1: Write the tests.**
  - `posts row and detail share transition names`: on `/posts`, the first row's thumbnail computed `view-transition-name` is `th-<id>`. After clicking it, the detail header thumbnail has the same value.
  - `transition names are unique on every page`: on `/`, `/posts` and post detail, collect every non-`none` `view-transition-name` and expect no duplicates.
  - `no console errors during navigation`: collect `page.on('console')` errors while going Home → post → back → Posts → post. Expect none.
- [ ] **Step 2: See them fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the full suite.
- [ ] **Step 5: [UI]** Capture frames mid-transition (Chromium) for Home → detail and Posts → detail at 1440 and 390. With reduced motion, the change is instant.
- [ ] **Step 6: Commit.** Message: `feat: shared-element view transitions into post detail`.

---

## After the last task (orchestrator, not an implementer)
- Final reviewer (superpowers:requesting-code-review). Give it: the spec, this plan, the diff against `main`, the FEATURE-WORKFLOW definition of done and UI-WORKFLOW Scenario 3.
  - The reviewer compares `docs/redesign/before/` with fresh "after" screenshots, saved to `docs/redesign/after/`.
  - It runs `/impeccable critique`, `/impeccable audit` and `npx impeccable detect src/web` plus the localhost URL.
- superpowers:verification-before-completion: `npm test && npm run typecheck && E2E_PORT=8791 npx playwright test`, with the output shown.
- superpowers:finishing-a-development-branch.

## Later (not in this branch)
- Final colour decision (teal is "for now").
- Renaming the `gd.*` storage keys.
- Re-export the `docs/brand/` mark files in the final colours.
