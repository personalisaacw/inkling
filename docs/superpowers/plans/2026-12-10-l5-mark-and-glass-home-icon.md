# Inkling L5 mark and glass iPhone icon: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task by task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the N13 mark with L5 "Surface dip" everywhere. Render the iPhone home-screen icon (`apple-touch-icon`) with a baked Liquid-Glass-style shine whose strength the user picks from a comparison sheet.

**Architecture:**
- A new UMD geometry source, `docs/brand/mark/inkling.js`, replaces `mark.js` as `MARK_SOURCE`.
- `scripts/brand/pure.ts` gains a pure `glassIconSvg(brand, px, strength)` built from that source.
- `generate.ts` uses it only for the apple-touch icon.
- A throwaway comparison script renders the three strengths to PNGs for the user's pick, which becomes the shipped constant.

**Tech stack:** TypeScript, Node vm-loaded UMD JS, SVG, Playwright Chromium (rendering), Vitest, React (`Mark.tsx`).

**Spec:** `docs/superpowers/specs/2026-12-10-l5-mark-and-glass-home-icon-design.md` (read it; the glass recipe and anti-goals are there).

## Global Constraints
- **Git identity:** every commit is authored and committed as `Isaac Wang <personalisaacw@gmail.com>`. Check with `git config --show-origin --get-all user.email` before the first commit.
- **No Claude attribution:** no Co-Authored-By trailer, no "Generated with" line, anywhere.
- Don't push. Work only in the worktree `.claude/worktrees/l5-glass-icon` (branch `l5-glass-icon`). Run `npm install` once if `node_modules` is missing.
- **L5 geometry, verbatim:** the line `M5 45 C17 45 21 53 32 53 C43 53 47 45 59 45`, stroke width `4.6·k`, round caps and joins. The drop is `tear(32, 35, 11.5, 25)`. `k = { full: 1, small: 1.2, fav: 1.45 }`. Tier by size: 48 px and up full, 24–47 small, below 24 fav. The line is drawn first, then the drop.
- **Colours** come only from `brand.colours` (`ink.light #131A2A`, `ink.dark #EEF2F8`, `paper.light #F5F7FA`, `markDrop #2DD4BF`). Glass tints are derived from these, never new brand tokens.
- **Tile inset 0.66** for all app icons except maskable (0.58) and `.ico` (0.8), as today.
- **Glass goes only on the apple-touch icon** (hashed 1024 PNG and `public/apple-touch-icon.png`).
- **Anti-goals:** no gloss half-moon, bevel, emboss, outer glow, or large or offset drop shadow, and nothing at the tile's square corners or edges, which iOS clips.
- Run `npm run brand` on macOS only, and commit its outputs.
- Run the full suite with `npm test` and type-check with `npm run typecheck`. Both must pass at the end of every task.

## Review Focus
1. **The header at 24 px in dark mode.** The line is `currentColor` and must stay readable on `#0B101B`, and the wide L5 must not crowd the "Inkling" word. Owner: Task 1 (screenshot step).
2. **The 16 px favicon and `.ico`.** The fav tier's heavy line plus the drop must not merge into a blob. Owner: Task 1 (render a 16 px PNG and look at it at 800% zoom).
3. **Glass leaking into other surfaces.** Shared helpers could add gradients or filters to the flat icons. Owner: Task 2 test `flat icons contain no glass markup`.
4. **Duplicate SVG ids.** Two glass SVGs on one page, as on the comparison sheet, must not share gradient, clip or filter ids. Owner: Task 2 test `ids are unique per call`.
5. **A stale iOS icon cache** making the on-device check look unchanged. Owner: Task 5 (remove and re-add the shortcut, step written out).

---

### Task 1: L5 mark source, consumers and removal of N13

**Files:**
- Create: `docs/brand/mark/inkling.js`
- Delete: `docs/brand/mark/mark.js`, `docs/brand/mark/export.cjs`, `docs/brand/mark/now/`, `docs/brand/mark/usual/`
- Modify:
  - `src/brand/brand.ts` (`MARK_SOURCE`)
  - `scripts/brand/pure.ts` (`loadMark`, `markPathsSource`, `faviconSvg`, `iconHtml`, `previewHtml`)
  - `src/web/components/brand/Mark.tsx`
  - `DESIGN.md:93-95` (brand section: L5 description, new source path, tiers `4.6/5.52/6.67` line width, no dashes)
  - `README.md:35`
- Regenerate: `npm run brand` (`markPaths.ts`, `public/icons/*`, `public/og/*`, `favicon.ico`, `public/apple-touch-icon.png`, `assets.generated.json`)
- Test: `tests/web/mark.test.ts`, `tests/web/brandSource.test.ts`

**Interfaces:**
- **Produces:** `inkling.js` is UMD (`module.exports` in Node, `window.Inkling` in the browser) and exposes:
  - `svg(o: { size?: number; tier?: 'full'|'small'|'fav'|'auto'; ink?: string; drop?: string; tile?: string; tileRadius?: number; inset?: number }): string`
  - `paths(tier): { line: string; drop: string; lineWidth: number }`
  - `TIERS: Record<tier, { k: number }>`
  - `SHIFT: [number, number]`
  - `tierOf(size: number): tier`
- **SVG output rules:** the output has `viewBox="0 0 64 64"`, `role="img"`, `aria-label="Inkling"`, and the line path before the drop path. `SHIFT` is applied as a `translate` on the mark group, computed once from the bounding box of the full tier so the mark's centre sits at (32, 31), matching round 7's lift.
- **Produces:** `markPaths.ts` exports `MARK_PATHS: Record<MarkTier, { line: string; drop: string; lineWidth: number }>`. Its path `d` values already include `SHIFT` (bake it into the coordinates, or apply the same translate in `Mark.tsx`; pick one and make the test below agree).

- [ ] **Step 1: Update the failing tests.**
  - `mark.test.ts`:
    - Load `docs/brand/mark/inkling.js`.
    - For `[64,'full'],[32,'small'],[16,'fav']`, assert that `dValues(renderToStaticMarkup(Mark{size}))` equals `dValues(inkling.svg({ size, tier }))`, and that the html contains `currentColor`, `fill="var(--mark-drop)"`, `stroke-linecap="round"`, no hex colours and no `stroke-dasharray` or third path (`dValues(html).length === 2`).
    - Add `it('line width scales by tier')`: expect `paths('full').lineWidth` to be 4.6, `paths('small').lineWidth` to be 5.52 and `paths('fav').lineWidth` to be 6.67 (`toBeCloseTo(…, 2)`).
    - Add `it('mark is optically centred')`: parse every coordinate of the full-tier line and drop and expand by half the line width. Check `(minX+maxX)/2` is within 0.75 of 32 and `(minY+maxY)/2` is within 0.75 of 31.
    - Keep the aria tests.
  - `brandSource.test.ts`: add `it('MARK_SOURCE is the L5 source')`, expecting `MARK_SOURCE` to be `'docs/brand/mark/inkling.js'`, plus `existsSync('docs/brand/mark/mark.js')` false.

- [ ] **Step 2: Run them and see them fail.**
  - Run: `npx vitest run tests/web/mark.test.ts tests/web/brandSource.test.ts`
  - Expected: FAIL (`inkling.js` not found or `MARK_SOURCE` mismatch).

- [ ] **Step 3: Write `inkling.js`.**
  - Port `f`, `tear` and the L5 draw from `docs/brand/24-mark-sketches-round7.html` (lines ~104–112 and the `L5` entry).
  - The tile wrapper is the same as old `mark.js` (`rect` with `rx` default 14.4, plus `translate(32·(1−inset)) scale(inset)`).

- [ ] **Step 4: Point everything at the new source.**
  - Set `MARK_SOURCE = "docs/brand/mark/inkling.js"`.
  - In `pure.ts`:
    - Change the `Mark` interface to the new API.
    - `markPathsSource()` emits `{ line, drop, lineWidth }` per tier from `paths(tier)`, with the header comment updated to say L5.
    - `faviconSvg`, `iconHtml` and `previewHtml` call `svg({...})` with no `dir` argument.
    - The favicon's embedded `<style>` keeps the same light/dark rules (line `stroke`, drop `fill`).
  - Rewrite `Mark.tsx`:
    - Two paths: the line (`fill="none"`, `stroke="currentColor"`, `strokeWidth={p.lineWidth}`, round cap and join), then the drop (`fill="var(--mark-drop)"`).
    - Doc comment: "The Inkling mark: an ink line dipping under a teal drop."

- [ ] **Step 5: Delete the N13 files and update the docs.**
  - Delete the N13 files listed above.
  - Update the DESIGN.md brand section (mark description, source path, tiers) and README.md:35.
  - Do not edit old specs, plans or sketch sheets.

- [ ] **Step 6: Regenerate and run everything.**
  - Run: `npm run brand && npm test && npm run typecheck`
  - Expected: all pass, including `appIcons.test.ts` (sizes, hashes, exact file sets).

- [ ] **Step 7: Look at it (UI verify loop).**
  - First write the expectation in one line: "Header lockup shows L5 at 24 px, line in ink, teal drop above the dip, centred on the word's x-height, readable in light and dark."
  - Then `E2E_PORT=8791 npm run demo:ci` (in the background).
  - Take Playwright screenshots of `/` at 1440×900 and 390×844, in light and dark (`emulateMedia colorScheme`).
  - Render `public/favicon.ico`'s 16 px image and the 1024 apple-touch PNG, and look at each.
  - Check the console for errors.
  - Stop the server you started.
  - Save the screenshots to the scratchpad and report on them.

- [ ] **Step 8: Commit.**
  ```bash
  git add -A docs/brand/mark src scripts public tests DESIGN.md README.md
  git commit -m "feat(brand): replace the N13 mark with L5 Surface dip"
  ```

### Task 2: Glass renderer for the apple-touch icon

**Files:**
- Modify: `scripts/brand/pure.ts`
- Test: create `tests/web/glassIcon.test.ts`

**Interfaces:**
- **Consumes:** `loadMark().paths('full')` and `SHIFT` from Task 1.
- **Produces:**
  - `export type GlassStrength = 'subtle' | 'medium' | 'strong'`
  - `export const GLASS: Record<GlassStrength, GlassParams>`
  - `export function glassIconSvg(b: Brand, px: number, strength: GlassStrength, idPrefix?: string): string`. It returns a full `<svg width=px height=px viewBox="0 0 64 64">`, an opaque full-bleed square with the mark at inset 0.66 (full tier).
  - `export function glassIconHtml(b: Brand, px: number, strength: GlassStrength): string`. It returns `<body style="margin:0">…</body>`, the same as `iconHtml`.
- **`GlassParams`** (numbers on the 64 grid; opacities 0–1):
  - `tileTop` and `tileBottom` (hex, derived from `paper.light`)
  - `topBandOpacity` and `topBandHeight` (fraction of 64)
  - `dropTop` and `dropBottom` (hex, derived from `markDrop`)
  - `rimWidth`, `rimOpacity` and `rimLowOpacity` (the faint lower echo)
  - `shadowDy`, `shadowBlur`, `shadowOpacity` and `shadowColour` (deep teal for the drop)
  - `lineTop` (hex, slightly lighter than `ink.light`) and `lineRimOpacity`
  - `lineShadowOpacity`
- **Starting values** (tuned in Task 3):
  - **Subtle:** tile `#FBFCFD`→`#EBEFF4`, band 0.35/0.30, drop `#5EE6D3`→`#1FBFA9`, rim 0.9 w / 0.55 / 0.15, shadow dy 1.2, blur 1.0, 0.18 `#0B5F55`, line `#2A3446`, line rim 0.18, line shadow 0.10.
  - **Medium:** tile `#FFFFFF`→`#E4E9F0`, band 0.5/0.35, drop `#7BEBDC`→`#17B29D`, rim 1.1 / 0.75 / 0.25, shadow 1.5/1.4/0.26, line `#323D52`, line rim 0.28, line shadow 0.16.
  - **Strong:** tile `#FFFFFF`→`#DCE2EB`, band 0.65/0.40, drop `#9AF0E4`→`#11A38F`, rim 1.3 / 0.9 / 0.35, shadow 1.8/1.8/0.34, line `#3A465D`, line rim 0.38, line shadow 0.22.

- [ ] **Step 1: Write the failing tests** in `glassIcon.test.ts`:
  - `it('is an opaque full-bleed tile')`: for each strength, the svg has `width="1024"`, its first painted element is a `rect` with `width="64" height="64"` and no `rx` (or `rx="0"`), and it contains no `fill-opacity`/`opacity` on that rect.
  - `it('uses the brand colours')`: the output contains `brand.colours.markDrop`-derived `dropTop`/`dropBottom` from `GLASS[strength]`, and the L5 line and drop `d` values from `loadMark().paths('full')`.
  - `it('has rim light, gradients and a shadow filter')`: it contains `<linearGradient`, `<clipPath`, `<filter` with `feGaussianBlur`, and at least one stroke of `#fff`/`#FFFFFF` clipped by a clip path.
  - `it('has no glow, bevel or tile-edge stroke')`: it doesn't contain `feSpecularLighting`, `feDiffuseLighting` or `feMorphology`, and there is no `stroke` on the tile rect.
  - `it('ids are unique per call')`: two calls with different `idPrefix` share no `id="…"` value.
  - `it('flat icons contain no glass markup')`: `iconHtml(brand, 512, .66)`, `faviconSvg(brand)` and `previewHtml(brand)` contain no `linearGradient`, `feGaussianBlur` or `clipPath`. (The preview's CSS radial wash is fine; it isn't SVG markup.)
  - `it('strengths increase')`: `GLASS.subtle.rimOpacity < GLASS.medium.rimOpacity < GLASS.strong.rimOpacity`, and the same for `shadowOpacity`.

- [ ] **Step 2: Run them and see them fail.**
  - Run: `npx vitest run tests/web/glassIcon.test.ts`
  - Expected: FAIL (`glassIconSvg` is not exported).

- [ ] **Step 3: Implement `GLASS`, `glassIconSvg` and `glassIconHtml`.**
  - **Layer order inside the scaled mark group:**
    1. The tile gradient rect, then the top band (a rect filled with a white→transparent vertical gradient).
    2. The line shadow, then the drop shadow: the same paths filled or stroked in the shadow colour, `translate(0 dy)`, `filter` blur.
    3. The line, stroked with its vertical gradient (`gradientUnits="userSpaceOnUse"` across the line's y-range).
    4. The line rim: a white stroke of the line path at `lineRimOpacity`, clipped to a rect covering the upper half of the line's y-range.
    5. The drop, filled with its vertical gradient.
    6. The drop rim: the drop path stroked white at `rimWidth·2`, clipped to the drop itself so only the inner half shows. Mask it with a linear gradient from the upper-left (opacity `rimOpacity`) to transparent by the vertical middle. Draw a second, fainter copy masked to the bottom 25% at `rimLowOpacity`.
  - **Ids:** prefix every id with `idPrefix ?? 'g'`.

- [ ] **Step 4: Run the tests and see them pass.**
  - Run: `npx vitest run tests/web/glassIcon.test.ts && npm run typecheck`
  - Expected: PASS.

- [ ] **Step 5: Commit.**
  ```bash
  git add scripts/brand/pure.ts tests/web/glassIcon.test.ts
  git commit -m "feat(brand): glass renderer for the iPhone home-screen icon"
  ```

### Task 3: Comparison sheet (user decision point)

**Files:**
- Create:
  - `scripts/brand/glass-compare.ts` (dev tool, not run by `npm run brand`)
  - `docs/brand/36-glass-home-icon.md`
- Modify: `docs/brand/previews/README.md` (new top section)
- Output: `docs/brand/previews/l5-glass-00.png` … `l5-glass-03.png`

**Interfaces:**
- **Consumes:** `glassIconSvg`, `GLASS` and `iconHtml` from Tasks 1 and 2.

- [ ] **Step 1: Write `glass-compare.ts`.**
  - It builds one HTML page per panel and screenshots each with Playwright at a 430 px viewport and `deviceScaleFactor` 2 (the phone-preview convention in `docs/brand/previews/`). Panels:
    - **00:** five tiles at 180 px with the iOS corner mask: flat L5, subtle, medium, strong, plus reference tiles. For the mask, use CSS `border-radius: 22.37%` as an approximation and say so in the caption.
    - **01:** the same at home-screen size (60 px) in a 4-column mock home-screen row, on a light wallpaper, then on a dark one.
    - **02:** the reference tiles: a Safari-style tile (a compass disc with a needle) and a Settings-style tile (a grey gear ring), each drawn with the same glass recipe at medium. They are generic shapes in our own colours, not Apple's artwork, so the user can judge the recipe against a familiar look.
    - **03:** the chosen candidates at 1024, scaled down to fit, so the rim and shadow detail is visible.
  - Each panel has captions in plain words.
  - Write the PNGs to `docs/brand/previews/`.

- [ ] **Step 2: Run it and look at every PNG.**
  - Run: `npx tsx scripts/brand/glass-compare.ts`
  - Expected: four PNGs exist, nothing is cropped, and the scroll width equals 430.
  - Check each against the anti-goals. If any strength shows a half-moon gloss, glow or smudge, adjust `GLASS` (in `pure.ts`; the Task 2 tests must still pass) and re-run. Three rounds at most.

- [ ] **Step 3: Write the docs.**
  - `36-glass-home-icon.md`:
    - The research recipe, the six parts from the spec, with sources (HIG App icons, WWDC25 session 220, Icon Composer).
    - The strength table.
    - "Decision: pending."
  - Add a dated "Exception (2026-12-10)" addendum to `docs/brand/22-icon-depth-research.md`: "glass is baked into the iPhone home-screen icon only, because iOS shows web-shortcut icons flat; see 36."
  - Add the new top section to `README.md` with the four images, plus the line "Review the images yourself before choosing."

- [ ] **Step 4: Commit, then stop for the user's pick.**
  ```bash
  git add scripts/brand/glass-compare.ts docs/brand/36-glass-home-icon.md docs/brand/22-icon-depth-research.md docs/brand/previews
  git commit -m "docs(brand): glass home-screen icon comparison, three strengths"
  ```
  - **The orchestrator asks the user before pushing:** push `l5-glass-icon` so the sheet is viewable on GitHub from the phone? Then ask them to pick subtle, medium or strong (or tweaks).
  - **Do not start Task 4 until the user has picked.**

### Task 4: Ship the picked strength

**Files:**
- Modify:
  - `scripts/brand/pure.ts` (add `export const SHIPPED_GLASS: GlassStrength = '<pick>'`, and apply any tweaks the user asked for to `GLASS`)
  - `scripts/brand/generate.ts` (the apple-touch icon uses `glassIconHtml(brand, 1024, SHIPPED_GLASS)`; the 192/512/maskable icons and `.ico` stay `iconHtml`)
  - `docs/brand/36-glass-home-icon.md` (record the decision)
  - `DESIGN.md` (one bullet under Brand: "iPhone home-screen icon only: baked glass (strength X, see docs/brand/36); every other surface flat.")
- Test: `tests/web/appIcons.test.ts`

- [ ] **Step 1: Write the failing tests** in `appIcons.test.ts`:
  - `it('apple-touch-icon is glazed: tile top lighter than bottom')`:
    - Decode `public` + `assets.appleTouchIcon` with `pngjs`, added as a devDependency (`npm i -D pngjs @types/pngjs`). Nothing in the repo decodes PNGs today, and these unit tests must not launch a browser.
    - Average the luminance of rows 20–60 and 964–1004 across x 100–924, and expect `top > bottom + 3`.
  - `it('icon-512 stays flat')`: the same measure on `icon512`, expecting `|top − bottom| < 1`.
  - `it('root apple-touch-icon equals the hashed one')`: the byte arrays are equal.

- [ ] **Step 2: Run the tests and see them fail.**
  - Run: `npx vitest run tests/web/appIcons.test.ts`
  - Expected: FAIL on "glazed".

- [ ] **Step 3: Wire up the pick.**
  - Set `SHIPPED_GLASS`, switch the apple-touch render, run `npm run brand`, and update the docs above.

- [ ] **Step 4: Run everything.**
  - Run: `npm test && npm run typecheck`
  - Expected: all pass.

- [ ] **Step 5: Commit.**
  ```bash
  git add scripts src public tests docs/brand/36-glass-home-icon.md DESIGN.md package.json package-lock.json
  git commit -m "feat(brand): glass iPhone home-screen icon (strength <pick>)"
  ```

### Task 5: Final review and the iPhone check (orchestrator and user)

- [ ] **Step 1: Whole-branch review.**
  - Dispatch a fresh reviewer (`superpowers:requesting-code-review`) with the spec, this plan and `git diff main...l5-glass-icon -- . ':!docs/brand'`. The brand docs come from the exploration merge and were reviewed there.
  - Fix P0/P1 items.

- [ ] **Step 2: Verification.**
  - Run: `npm test && npm run typecheck`
  - Show the output.

- [ ] **Step 3: iPhone check (the user).** Serve the demo on the local network and confirm the phone can reach `http://<mac-ip>:8791`. Then the user:
  1. Removes any existing Inkling shortcut.
  2. Opens the site in Safari and adds it to the Home Screen.
  3. Checks it in the default, dark, clear and tinted appearances. The pass bar and fallback are in the spec.

- [ ] **Step 4: Finish.**
  - Apply the result: keep the pick, step down a strength, or set flat.
  - Then use `superpowers:finishing-a-development-branch` and let the user choose merge, PR or keep.
