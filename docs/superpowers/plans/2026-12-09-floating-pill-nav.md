# Floating Glass Pill Nav Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the Home / Posts nav with an Apple-style floating glass capsule. It sits at the bottom on phones and at the top centre on desktop, with a sliding bubble, hold-and-slide, shrink-on-scroll (phones) and a scroll-edge fade.

**Architecture:** A new `PillNav` component (`src/web/nav/`) replaces the inline `<nav>` in `root.tsx`. It is rendered as a sibling of `.page-root`, so no transformed, filtered or semi-transparent ancestor breaks `position: fixed` or `backdrop-filter`. Pure logic (active tab, shrink rule) lives in `pillNav.ts` with node unit tests. Styling lives in `src/web/nav/pill.css`, imported from `styles.css`. Behaviour is proven by Playwright e2e against the demo server.

**Tech Stack:** React 19 + TanStack Router, Tailwind v4 (`@theme` tokens in `src/web/styles.css`), Vitest (node env, `renderToStaticMarkup` and CSS string checks), Playwright 1.65 (Chromium).

**Spec:** `docs/superpowers/specs/2026-12-09-floating-pill-nav-design.md` (approved). Visual reference: `docs/research/floating-pill-demo/index.html`. Copy its CSS values; don't reinvent them.

## Global Constraints

- **Git identity:** every commit authored and committed as `Isaac Wang <personalisaacw@gmail.com>`. Run `git config --show-origin --get-all user.email` before the first commit. No `Co-Authored-By: Claude`, no "Generated with Claude Code", no session links, in any commit message.
- **Pill fill:** `color-mix(in srgb, var(--color-surface) 45%, transparent)`. **Blur:** `backdrop-filter: blur(7px) saturate(180%)`, plus the `-webkit-` prefix. The same in light, dark and all three surface styles. This is a deliberate contrast exception (spec ruling 1): do not raise it to "fix" contrast.
- **Solid fallback:** under `@media (prefers-reduced-transparency: reduce), (prefers-contrast: more)` the pill and the edge fade lose `backdrop-filter`, and the pill is `var(--color-surface)`. Under `prefers-contrast: more` add `box-shadow: 0 0 0 1px var(--color-ink-2)`.
- **Motion:** spring `var(--spring)` 420ms for the bubble; `var(--ease-out)` for everything else; animate only `transform` / `translate` / `scale` / `opacity` / `filter`, except the tab `height` / `min-width` / `padding` change when shrinking (spec-approved demo behaviour; it lasts 320ms). Under `prefers-reduced-motion: reduce`, every transition is `none` and the lifted bubble is not scaled.
- **Targets:** every tab is at least 44px tall in every state.
- **Contracts that must not change:** `<nav aria-label="Primary">`; links with accessible names exactly "Home" and "Posts"; real `href`s (`/`, `/posts`); the active link carries the router's `data-status="active"`.
- **Hold-and-slide constants** come from `src/web/components/segmented.ts` (`HOLD_MS` 180, `DRAG_PX` 6, `startsDrag`, `nearestEnabled`, `tryCapture`). Lift scale 1.14.
- **No arrow-key handling** on the nav (spec ruling 2).
- Breakpoint: phone is `max-width: 639.98px`; desktop is `min-width: 640px` (matches the existing CSS).
- Run e2e on a free port: `E2E_PORT=8791 npx playwright test <file>`. Port 8787 is used by another project on this machine.

## Review Focus

1. **Router modifiers:** Cmd/Ctrl-click or middle-click on a tab must still open a new tab. The hold-and-slide handler must not `preventDefault` a plain click, or swallow modified clicks. *Test in Task 4.*
2. **Hold then release on the same tab** must neither navigate nor reload, and the gallery must not open. *Test in Task 4.*
3. **Shrunk pill and keyboard:** Tab-focusing a link while the pill is shrunk must expand it, so the labels are visible. *Test in Task 5.*
4. **Post detail page:** `/posts/$id` must show Posts active, with the bubble under Posts. *Test in Task 1 (regression) and Task 3 (bubble).*
5. **Resize across 640px** (rotate or window resize): the bubble must re-measure, not stay at stale offsets. *Test in Task 3.*

---

## File map

| File | Responsibility | Tasks |
|---|---|---|
| `tests/e2e/pill-nav.spec.ts` (new) | Regression and new e2e for the nav | 1, 3, 4, 5, 6 |
| `src/web/nav/pillNav.ts` (new) | Pure: tabs, `activeTabIndex`, `nextShrunk` | 2 |
| `tests/web/pillNav.test.ts` (new) | Unit tests for `pillNav.ts` and the CSS contract | 2, 3, 5, 6 |
| `src/web/nav/PillNav.tsx` (new) | Component: markup, bubble, hold-and-slide, shrink, edge fade | 3, 4, 5, 6 |
| `src/web/nav/pill.css` (new) | All pill and edge-fade styles | 3, 4, 5, 6 |
| `src/web/routes/root.tsx` | Remove the old nav and `navClass`, render `<PillNav />` | 3 |
| `src/web/styles.css` | `@import "./nav/pill.css"`, `--pill-h` token, body padding | 3 |
| `src/web/surface/switcher.css:179` | Hint offset above the pill | 3 |
| `src/web/surface/surfaces.css:55-88` | Drop the glass `.controls-nav` rules; desktop header band removed | 3, 6 |
| `tests/web/liveRing.test.ts:23-25` | Update to `--pill-h` | 3 |
| `tests/e2e/redesign-layout.spec.ts:39-52` | Update "bottom bar / in header" to floating geometry | 3 |
| `DESIGN.md` | Navigation, glass exception, Motion rows, never-do | 3, 4, 5, 6 |

Tasks 1 and 2 are independent (they can run in parallel). Tasks 3 → 4 → 5 → 6 are sequential, because they share `PillNav.tsx` and `pill.css`.

---

### Task 1: Regression baseline for the Keep column

**Files:**
- Create: `tests/e2e/pill-nav.spec.ts`

**Interfaces:**
- Produces: the spec file, with a `test.describe('keep')` block that later tasks append to (never edit these tests to make them pass).

- [ ] **Step 1: Write the regression tests** (all must pass against the **current** code)

```ts
// keep: contract
test('Primary nav has Home and Posts links with real hrefs', async ({ page }) => {
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: 'Primary' });
  await expect(nav.getByRole('link', { name: 'Home', exact: true })).toHaveAttribute('href', '/');
  await expect(nav.getByRole('link', { name: 'Posts', exact: true })).toHaveAttribute('href', '/posts');
});
// keep: active state, including post detail
test('Home is active only on /, Posts on /posts and /posts/$id', async ({ page }) => {
  // goto '/': Home data-status="active", Posts not
  // goto '/posts': Posts active, Home not
  // click the first post row link in main, wait for /posts/<id>: Posts active, Home not
});
// keep: 44px targets at 390 and 1440 (boundingBox height >= 44 for both links)
// keep: long-press on a nav link at 390 does not open the style gallery
test('holding a nav link does not open the style gallery', async ({ page }) => {
  // 390x844, goto '/'; mouse down on the Home link centre, wait 700ms, mouse up
  // expect(page.locator('.page-root')).not.toHaveAttribute('data-gallery', 'open')
});
// keep: the style hint sits above the nav at 390
test('style hint sits above the nav on phones', async ({ page }) => {
  // 390x844; clear localStorage 'gd-surface-hint' before load (addInitScript) so the hint shows
  // hint = page.getByRole('status').filter({ hasText: 'press and hold' })
  // expect(hint.bottom) <= nav.top
});
```

The existing "tab bar never covers main content at 390" in `redesign-layout.spec.ts` stays as is; it is part of the baseline.

- [ ] **Step 2: Run against the current code**

Run: `E2E_PORT=8791 npx playwright test tests/e2e/pill-nav.spec.ts tests/e2e/redesign-layout.spec.ts`
Expected: all PASS. If any fail, the test is wrong (the code is the baseline). Fix the test, not the code.

- [ ] **Step 3: Commit:** `test(nav): regression baseline for the Primary nav`

---

### Task 2: Pure pill logic

**Files:**
- Create: `src/web/nav/pillNav.ts`
- Test: `tests/web/pillNav.test.ts`

**Interfaces:**
- Produces:
  - `export const NAV_TABS: readonly { to: '/' | '/posts'; label: 'Home' | 'Posts'; icon: 'home' | 'posts' }[]` (Home, then Posts)
  - `export function activeTabIndex(pathname: string): number`: `0` for `/`, `1` for `/posts` or anything under `/posts/`, `-1` otherwise (`/postsx` → `-1`)
  - `export const SHRINK_AFTER_Y = 80`, `export const EXPAND_ABOVE_Y = 40`, `export const SCROLL_DELTA = 6`
  - `export function nextShrunk(shrunk: boolean, y: number, dy: number): boolean`: returns `true` when `dy > SCROLL_DELTA && y > SHRINK_AFTER_Y`; `false` when `dy < -SCROLL_DELTA || y < EXPAND_ABOVE_Y`; otherwise `shrunk` unchanged

- [ ] **Step 1: Write the failing tests:**
  - `activeTabIndex`: `'/'` → 0, `'/posts'` → 1, `'/posts/abc'` → 1, `'/postsx'` → -1, `'/nope'` → -1.
  - `nextShrunk`:
    - `(false, 200, 10)` → true
    - `(false, 60, 10)` → false (not past 80)
    - `(true, 300, -10)` → false
    - `(true, 30, 2)` → false (near the top)
    - `(true, 300, 3)` → true (small jitter keeps the state)
    - `(false, 300, -3)` → false
  - `NAV_TABS` labels are exactly `['Home', 'Posts']`.
- [ ] **Step 2: Run:** `npx vitest run tests/web/pillNav.test.ts`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement** `src/web/nav/pillNav.ts` to the interface above.
- [ ] **Step 4: Run:** the same command. Expected: PASS.
- [ ] **Step 5: Commit:** `feat(nav): pure tab and shrink logic for the pill nav`

---

### Task 3: The pill: markup, glass, bubble, placement

**Files:**
- Create: `src/web/nav/PillNav.tsx`, `src/web/nav/pill.css`
- Modify: `src/web/routes/root.tsx:15-18,44-56` (delete `navClass` and the `<nav>`; render `<PillNav />` after the `.page-root` div, before `<SurfaceGallery>`, and pass `inert={gallery}` through as a prop)
- Modify: `src/web/styles.css` (add `@import "./nav/pill.css";` after the switcher import; replace `--tabbar-h: 3.5rem` with `--pill-h: 3.75rem`; phone `body` padding becomes `calc(var(--pill-h) + 1.5rem + env(safe-area-inset-bottom))`)
- Modify: `src/web/surface/switcher.css:179` → `bottom: calc(var(--pill-h) + 1.5rem + env(safe-area-inset-bottom));`
- Modify: `src/web/surface/surfaces.css:74-87` (delete the `.controls-nav` glass rules; keep the `.controls-header::before` fallback)
- Modify: `tests/web/liveRing.test.ts:23-25`, `tests/e2e/redesign-layout.spec.ts:39-52`
- Modify: `DESIGN.md` Navigation bullet (`DESIGN.md:98`) and the glass rules paragraph (`DESIGN.md:54`)
- Test: `tests/web/pillNav.test.ts`, `tests/e2e/pill-nav.spec.ts`

**Interfaces:**
- Consumes: `NAV_TABS`, `activeTabIndex` (Task 2); `Icon` (`name: 'home' | 'posts'`); `Link` and `useRouterState` from `@tanstack/react-router`.
- Produces (DOM contract later tasks rely on):
  - `<nav aria-label="Primary" class="pill-nav" data-shrunk?>`
  - `> <div class="pill-glass" data-lifted?>`
  - `> <span class="pill-bubble" aria-hidden="true">` plus two `<a class="pill-tab">`, each containing `<Icon>` and `<span class="pill-label">`
  - The bubble is positioned by the CSS variables `--bubble-x` (px) and `--bubble-w` (px) on `.pill-glass`, measured from the active tab's `offsetLeft` / `offsetWidth`. They are re-measured in a `ResizeObserver` on `.pill-glass` and on route change.
  - Component signature: `export function PillNav({ inert }: { inert?: boolean }): JSX.Element`.

- [ ] **Step 1: Write the failing tests**
  - Unit (`tests/web/pillNav.test.ts`, CSS contract on `pill.css`):
    - contains `blur(7px) saturate(180%)` and `-webkit-backdrop-filter`
    - contains `var(--color-surface) 45%`
    - contains `border-radius: 999px`
    - contains a `@media (prefers-reduced-transparency: reduce), (prefers-contrast: more)` block that sets `backdrop-filter: none`
    - contains a `prefers-reduced-motion: reduce` block
  - Update `liveRing.test.ts` 'shares one tab bar height variable' → 'shares one pill height variable': `css` contains `--pill-h` and `calc(var(--pill-h) + 1.5rem + env(safe-area-inset-bottom))`; `root.tsx` does not contain `navClass`.
  - Replace the e2e geometry test in `redesign-layout.spec.ts:39-52` with 'Primary nav floats: bottom on phones, top centre on desktop':
    - at 390×844: `nav.bottom <= 844 - 16`; `nav.left >= 16`; `nav.right <= 390 - 16`; `|nav centre x - 195| <= 1`
    - at 1440×900: `nav.top >= 0`; `nav.bottom <= header.bottom + 1`; `|nav centre x - 720| <= 1`
  - New e2e in `pill-nav.spec.ts`:
    - 'glass in every surface style': for each of `depth`, `glass`, `spotlight` (set localStorage `gd-surface` via `addInitScript`), the computed `backdrop-filter` of `.pill-glass` contains `blur(7px)`.
    - 'solid under more contrast': `emulateMedia({ contrast: 'more' })` → computed `backdrop-filter` is `none`.
    - 'bubble sits under the active tab': after going to `/posts`, the bubble's box overlaps the Posts link's box horizontally by at least 90%. Repeat on `/posts/<first id>` (Review Focus 4).
    - 'bubble re-measures across 640px': at 1440 on `/posts`, resize to 390 and wait 500ms, then repeat the overlap check (Review Focus 5).
- [ ] **Step 2: Run:** `npx vitest run tests/web/pillNav.test.ts tests/web/liveRing.test.ts && E2E_PORT=8791 npx playwright test tests/e2e/pill-nav.spec.ts tests/e2e/redesign-layout.spec.ts`. Expected: the new and updated tests FAIL, and Task 1's keep tests PASS.
- [ ] **Step 3: Implement** `PillNav` and `pill.css`, copying values from the demo (`docs/research/floating-pill-demo/index.html`, the `.pillnav`, `.glass`, `.bubble` and `[data-theme="dark"]` blocks; spec §2).
  - Map the demo tokens to the app's (`--surface` → `--color-surface`, and so on).
  - Phone: fixed, bottom `calc(1rem + env(safe-area-inset-bottom))`, centred. Desktop: fixed, `top: 10px`, centred, row layout; the icon is visible in both layouts.
  - Active link colour `--color-ink`, others `--color-ink-2`. Focus ring: the existing focus style.
  - z-index 40 (below the tooltip at 50).
  - Remove the header nav markup; the header keeps the lockup and `HeaderMenu`.
- [ ] **Step 4: Update DESIGN.md:**
  - Navigation bullet: describe the floating capsule (phone bottom, desktop top centre), the bubble, the 45% / 7px glass in every style, the solid fallbacks, and 44px targets.
  - Glass rules paragraph: add "Exception: the floating nav pill uses 45% fill / 7px blur by the owner's choice (2026-12-09); its labels can fall below 4.5:1 over busy content. The reduced-transparency and more-contrast fallbacks make it solid."
- [ ] **Step 5: Run** the Step 2 command, plus the full unit suite `npx vitest run --project shared`. Expected: all PASS.
- [ ] **Step 6: [UI] Verify loop** (UI-WORKFLOW):
  - Before each screenshot, state the expectation.
  - Screenshots at 390×844 and 1440×900, light and dark, `depth` and `glass`, on `/` and `/posts`. Compare with `docs/superpowers/specs/assets/2026-12-09-floating-pill-nav/before/` and the demo `shots/`.
  - Console clean.
  - Save the screenshots to `docs/superpowers/specs/assets/2026-12-09-floating-pill-nav/after/task3-*.png`.
- [ ] **Step 7: Commit:** `feat(nav): floating glass pill replaces the tab bar and header links`

---

### Task 4: Hold-and-slide and press feedback

**Files:**
- Modify: `src/web/nav/PillNav.tsx`, `src/web/nav/pill.css`, `DESIGN.md` (Motion table row "Nav pill")
- Test: `tests/e2e/pill-nav.spec.ts`

**Interfaces:**
- Consumes: the Task 3 DOM contract; `HOLD_MS`, `DRAG_PX`, `startsDrag`, `nearestEnabled`, `tryCapture` from `src/web/components/segmented.ts`; `useNavigate` from the router.
- Produces: `data-lifted` on `.pill-glass` while dragging. While lifted, `--bubble-x` follows the pointer: the bubble centre equals the pointer x, clamped to the glass's inner box.

- [ ] **Step 1: Write the failing e2e tests (390×844, on `/`):**
  - 'hold and slide from Home to Posts navigates': mouse down on Home, wait 250ms, assert `.pill-glass` has `data-lifted`; move in 6 steps to the Posts centre, mouse up; expect the URL `/posts` and Posts `data-status="active"`.
  - 'pointercancel keeps the route': down on Home, wait 250ms, move halfway, then dispatch `pointercancel` on `.pill-glass`; expect the URL `/` and no `data-lifted`.
  - 'hold and release on the same tab does nothing': down on Home, wait 250ms, up; URL `/`, no gallery `data-gallery="open"`, and no full reload (set `window.__mark = 1` before; it is still 1 after) (Review Focus 2).
  - 'modified click opens a new tab': `context.waitForEvent('page')` while `page.getByRole('link', { name: 'Posts', exact: true }).click({ modifiers: ['ControlOrMeta'] })`; the new page URL ends with `/posts`, and the original stays on `/` (Review Focus 1).
  - 'native link drag cannot cancel the gesture': both tabs have `draggable="false"`.
- [ ] **Step 2: Run:** `E2E_PORT=8791 npx playwright test tests/e2e/pill-nav.spec.ts`. Expected: the new tests FAIL; earlier tests PASS.
- [ ] **Step 3: Implement** pointer handlers on `.pill-glass`:
  - `pointerdown` (primary button, no modifier keys) starts a press timer of `HOLD_MS`; a move greater than `DRAG_PX` also lifts (`startsDrag`).
  - Lifting calls `tryCapture`.
  - `pointerup` while lifted: `navigate({ to: NAV_TABS[nearestEnabled(centres, [false, false], x)].to })` if it differs from the current tab.
  - `pointercancel`: drop the lift and keep the route.
  - A plain short tap is left to the `<Link>` (do not `preventDefault`). After a drag, swallow the one synthetic `click` that follows.
  - Add `draggable={false}` to both links and `touch-action: none` on `.pill-glass`.
  - Lifted styles come from the demo `.glass.lifted .bubble` (scale 1.14, surface 70%, highlight and shadow). Press feedback: `.pill-glass:active:not([data-lifted])` scale .98 over 120ms.
  - Reduced motion: no scale.
- [ ] **Step 4: Run:** the Step 2 command, plus Task 1's keep tests. Expected: all PASS.
- [ ] **Step 5: Add the DESIGN.md Motion row:** "Nav pill: bubble slides on `--spring` 420ms; hold 180ms or move 6px lifts it (scale 1.14) and it follows the pointer; release navigates to the nearest tab; press scale .98 (120ms)."
- [ ] **Step 6: [UI] Verify loop:** close-up screenshots of the resting, lifted and focused states at 390, in light and dark. Save them to `after/task4-*.png`.
- [ ] **Step 7: Commit:** `feat(nav): hold-and-slide on the pill nav`

---

### Task 5: Shrink on scroll (phones)

**Files:**
- Modify: `src/web/nav/PillNav.tsx`, `src/web/nav/pill.css`, `DESIGN.md` (Motion row)
- Test: `tests/e2e/pill-nav.spec.ts`, `tests/web/pillNav.test.ts`

**Interfaces:**
- Consumes: `nextShrunk` (Task 2).
- Produces: `data-shrunk` on `.pill-nav` while shrunk (phones only; never set at 640px or wider).

- [ ] **Step 1: Write the failing tests:**
  - Unit: `pill.css` contains `.pill-nav[data-shrunk]` and a `min-width: 640px` block that resets it.
  - E2e 'shrinks on scroll down and restores on scroll up' (390×844, `/posts`):
    - scroll by 60px six times, 40ms apart; expect `data-shrunk`; each `.pill-label` has computed opacity `0`; each tab is still ≥ 44px tall
    - scroll up by 60px twice; expect no `data-shrunk`
  - E2e 'focus expands a shrunk pill': shrink as above, then `page.keyboard.press('Tab')` until a pill link is focused (or `focus()` the Home link); expect no `data-shrunk` (Review Focus 3).
  - E2e 'never shrinks on desktop': at 1440, scroll down by 600px in steps; no `data-shrunk`.
- [ ] **Step 2: Run:** `npx vitest run tests/web/pillNav.test.ts && E2E_PORT=8791 npx playwright test tests/e2e/pill-nav.spec.ts`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement:**
  - A passive `scroll` listener runs `nextShrunk(prev, scrollY, scrollY - lastY)`, but only while `matchMedia('(max-width: 639.98px)')` matches.
  - `focusin` on the nav clears the shrunk state.
  - Shrunk styles come from the demo `.pillnav.min` block: scale .9, translate 6px down, tabs 44px tall and 64px wide, labels opacity 0 and absolutely positioned so they keep their accessible names.
  - Re-measure the bubble on `transitionend`.
- [ ] **Step 4: Run:** the Step 2 command. Expected: PASS.
- [ ] **Step 5: Add the DESIGN.md Motion row:** "Nav pill shrink (phones): scrolling down past 80px hides the labels and shrinks the pill (scale .9, 320ms ease-out); it returns on scroll up, near the top, or on focus. Reduced motion: an instant change."
- [ ] **Step 6: [UI] Verify loop:** the shrunk state at 390, light and dark, over the Posts list and the Home chart. Save to `after/task5-*.png`.
- [ ] **Step 7: Commit:** `feat(nav): pill shrinks while scrolling down on phones`

---

### Task 6: Scroll-edge fade and the desktop header

**Files:**
- Modify: `src/web/nav/PillNav.tsx` (render `<div className="scroll-edge" aria-hidden="true" />` as a sibling of the nav), `src/web/nav/pill.css`, `src/web/routes/root.tsx:35` (header classes), `src/web/surface/surfaces.css:55-72` (header band only below 640px), `DESIGN.md` (Navigation and never-do wording)
- Test: `tests/e2e/pill-nav.spec.ts`, `tests/web/pillNav.test.ts`

**Interfaces:**
- Consumes: the Task 3 DOM contract.
- Produces: `.scroll-edge`. Phone: fixed bottom, height `calc(110px + env(safe-area-inset-bottom))`. Desktop: fixed top, height 72px. z-index 35 (under the pill at 40, over content). The desktop header is z-index 38, above the fade.

- [ ] **Step 1: Write the failing tests:**
  - Unit: `pill.css` has `.scroll-edge` with `blur(6px)` and a `mask-image`, and the `prefers-reduced-transparency` / `prefers-contrast` block covers `.scroll-edge`.
  - E2e 'edge fade only at the pill edge':
    - 390: the `.scroll-edge` box bottom equals 844 and its height is ≤ 110 plus the safe area
    - 1440: its top equals 0 and its height is 72
    - `pointer-events` is `none`
  - E2e 'desktop header stays crisp and sticky': at 1440 on `/posts`, scroll 600px; the header box top is 0; the header computed `border-bottom-width` is `0px`; and `elementFromPoint` at the lockup centre returns the lockup link or its child (not `.scroll-edge`).
  - E2e 'no glass band behind the desktop pill in glass style': at 1440 with `gd-surface=glass`, the computed `content` of `.controls-header::before` is `none` or its `backdrop-filter` is `none`.
  - E2e 'phone header unchanged': at 390 the header keeps its `border-bottom-width: 1px`.
- [ ] **Step 2: Run:** `npx vitest run tests/web/pillNav.test.ts && E2E_PORT=8791 npx playwright test tests/e2e/pill-nav.spec.ts`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement:**
  - Edge values come from the demo `.edge` blocks: phone paper 70% → 0; desktop paper 90% at 30% → 0; in glass style the paper tint is dropped and only the blur kept.
  - Desktop header: `sm:sticky sm:top-0 sm:z-[38] sm:border-b-0` in every style.
  - `surfaces.css`: wrap the `.controls-header` sticky and `::before` band rules in `@media (max-width: 639.98px)`.
- [ ] **Step 4: Update DESIGN.md:** Navigation now mentions the scroll-edge fade and the borderless sticky desktop header. In the never-do list, change "No glass on glass" to add "(the desktop header has no glass band, so the nav pill never stacks on it)".
- [ ] **Step 5: Run:** the Step 2 command, plus `E2E_PORT=8791 npx playwright test` (full e2e) and `npx vitest run` (full unit). Expected: all PASS.
- [ ] **Step 6: [UI] Final verify loop:**
  - 390×844 and 1440×900; light and dark; `depth`, `glass` and `spotlight`; Home, Posts and a post page.
  - States: resting, hover (desktop), focus, lifted, shrunk.
  - Emulated `contrast: 'more'` and reduced motion.
  - Console clean.
  - Save to `after/*.png` and compare side by side with `before/`.
- [ ] **Step 7: Commit:** `feat(nav): scroll-edge fade and borderless sticky desktop header`

---

## Later (not in this branch)

- User transparency slider (iOS 27 style).
- Bottom accessory slot above the pill.
- Desktop shrink-on-scroll.
- A light-bending (refraction) layer, if a cross-browser approach appears.
