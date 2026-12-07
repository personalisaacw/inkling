# Logo Drop Colour and Sharper App Icons Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the Inkling mark its own drop colour (`#2DD4BF` in light and dark) everywhere it appears, and ship a 1024 px apple-touch-icon.

**Architecture:** A new CSS token `--mark-drop` drives the in-app `Mark` component. The icon export script (`docs/brand/mark/export.cjs --app`) uses the same value for the favicon and PNG tiles, and renders `apple-touch-icon.png` natively at 1024 px. UI teal (`--signal*`) is untouched.

**Tech Stack:** React 19, Tailwind 4 CSS tokens, Vitest, Playwright (used by the export script to rasterise SVG).

**Spec:** `docs/superpowers/specs/2026-12-07-logo-colour-and-icon-quality-design.md`

## Global Constraints

- Logo drop: `#2DD4BF` in both light and dark (picked by eye). Nothing else changes colour.
- `--signal` stays `#0A8478` / `#2DD4BF`; `--signal-soft` and `--signal-text` unchanged; no UI use of teal moves to `--mark-drop`.
- Mark geometry, tile colour (`#F5F7FA`), ink (`#131A2A` / `#EEF2F8`), insets, file names and URLs unchanged.
- `apple-touch-icon.png` is 1024×1024; `icon-192.png` 192, `icon-512.png` 512, `icon-maskable-512.png` 512. Each rendered at its exact size (viewport = output size, deviceScaleFactor 1, no resizing step).
- Commits as `Isaac Wang <personalisaacw@gmail.com>`; no Claude attribution or co-author trailers anywhere.

## Review Focus

- Dark mode in the browser: `--mark-drop` must not be overridden in the dark block (pinned by the token test's "declared once in :root" check).
- Favicon in a dark browser tab: the SVG's own `prefers-color-scheme: dark` style must use `#2DD4BF` for the drop and `#EEF2F8` for the line (pinned in Task 2's favicon test).
- Old teal leaking into the logo: no `0a8478` anywhere in `favicon.svg` (pinned in Task 2 and the e2e brand spec).
- Service-worker precache must still include the regenerated icons (globPatterns unchanged; reviewer confirms `npm run build` output lists them).
- UI teal regressions: charts/live dots still use `--signal` (the existing tokens test keeps `signal: ["#0A8478", "#2DD4BF"]`).

---

### Task 1: `--mark-drop` token and Mark component

**Files:**
- Modify: `src/web/styles.css` (`:root` block near line 23, dark block near line 53)
- Modify: `src/web/components/brand/Mark.tsx` (drop path fill)
- Modify: `DESIGN.md` (colour table near line 20, and the line 16/20 "the drop" mentions)
- Test: `tests/web/tokens.test.ts`, `tests/web/mark.test.ts`

**Interfaces:**
- Produces: CSS custom property `--mark-drop: #2DD4BF` (declared once in `:root`), mapped in `@theme` as `--color-mark-drop` like the other tokens.

- [ ] **Step 1: Write the failing tests**
  - In `tests/web/tokens.test.ts`, add to `same`: `"mark-drop": "#2DD4BF"`.
  - In `tests/web/mark.test.ts`, replace `expect(html).toContain('var(--signal)')` with `expect(html).toContain('fill="var(--mark-drop)"')` and add `expect(html).not.toContain('var(--signal)')`.
- [ ] **Step 2: Run** `npx vitest run tests/web/tokens.test.ts tests/web/mark.test.ts` — Expected: FAIL on `--mark-drop` and on the Mark fill.
- [ ] **Step 3: Implement**
  - Add `--mark-drop: #2DD4BF;` once in `:root` of `styles.css` (not in the dark block); add the `@theme` mapping following the existing pattern.
  - In `Mark.tsx`, drop path `fill="var(--mark-drop)"`; update its doc comment ("the drop is the logo teal").
  - `DESIGN.md`: add a row `| --color-mark-drop | #2DD4BF | #2DD4BF | the mark's drop only (header mark, favicon, app icons) |`; remove "the drop" from the `--color-signal` row's use list; add one sentence under Roles: the logo is a brand mark with its own drop colour, `#2DD4BF` in both modes (picked by eye), lighter than `--signal` in light mode; its shape is carried by the ink line (16:1), so the drop is exempt from the 3:1 UI rule and must never be used for UI.
- [ ] **Step 4: Run** `npx vitest run` — Expected: all pass.
- [ ] **Step 5: Commit** `git add src/web/styles.css src/web/components/brand/Mark.tsx DESIGN.md tests/web/tokens.test.ts tests/web/mark.test.ts && git commit -m "feat: the mark gets its own drop colour, lighter teal in light mode"`

### Task 2: Export script colours, 1024 px apple-touch-icon, regenerated icons

**Files:**
- Modify: `docs/brand/mark/export.cjs` (the `A` constant and the PNG list)
- Regenerate: `public/icons/favicon.svg`, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`
- Modify: `tests/e2e/redesign-brand.spec.ts` ("favicon is the teal mark")
- Create: `tests/web/appIcons.test.ts`

**Interfaces:**
- Consumes: the colour value from Task 1 (`#2DD4BF`). The script cannot read CSS; hard-code them in `A` with a comment pointing at `--mark-drop` in `src/web/styles.css`.

- [ ] **Step 1: Write the failing tests** in `tests/web/appIcons.test.ts` (node fs only; read PNG width/height from the IHDR chunk: big-endian uint32 at bytes 16 and 20):
  - `apple-touch-icon.png is 1024x1024`
  - `icon-192.png is 192x192`, `icon-512.png is 512x512`, `icon-maskable-512.png is 512x512`
  - `favicon uses the logo teal`: lowercase `public/icons/favicon.svg` contains `2dd4bf`, contains `eef2f8` and `131a2a`, does not contain `0a8478`; the substring after `prefers-color-scheme:dark` contains `2dd4bf`.
  - `apple-touch-icon is a full-resolution render`: assert the PNG file is larger than 8 KB (a 1024 render of this art is well above that; the old 180 px file was 2.9 KB).
  - Update the e2e "favicon is the teal mark" test: expect `2dd4bf`, and `not.toContain('0a8478')`.
- [ ] **Step 2: Run** `npx vitest run tests/web/appIcons.test.ts` — Expected: FAIL (180 px touch icon, old teal).
- [ ] **Step 3: Implement**
  - In `export.cjs`, set `A.acc = '#2DD4BF'` and `A.dacc = '#2DD4BF'` (comment: keep in step with `--mark-drop`).
  - In the PNG list, make `apple-touch-icon.png` 1024 (inset stays `0.66`). Keep `deviceScaleFactor` at 1 and the viewport equal to the output size so every PNG is rendered natively.
  - Run `node docs/brand/mark/export.cjs --app` from the repo root. It must only write into `public/icons/`; the `docs/brand/mark/now|usual` folders must stay unchanged (`git status` shows none of them).
- [ ] **Step 4: Run** `npx vitest run` and `npm run typecheck` and `npm run build` — Expected: all pass; build output lists the icons in the precache.
- [ ] **Step 5: Look at it**: open `public/icons/apple-touch-icon.png` and `icon-512.png` and confirm the drop is the brighter teal and edges are crisp.
- [ ] **Step 6: Commit** `git add docs/brand/mark/export.cjs public/icons tests/web/appIcons.test.ts tests/e2e/redesign-brand.spec.ts && git commit -m "feat: app icons use the logo teal; apple-touch-icon rendered at 1024px"`

### After the tasks (orchestrator)

- Verify loop: header mark at desktop 1440×900 and mobile 390×844, light and dark, console clean.
- Final review by a fresh reviewer; full test suite with output.

## Later list
- Link previews (public preview page in front of Access).
- Versioned icon file names; real root `/favicon.ico` and `/apple-touch-icon.png`.
- Generate `markPaths.ts` from `mark.js` instead of hand-copying; one colour source for script and CSS.
