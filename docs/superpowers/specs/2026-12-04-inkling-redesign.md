# Spec: Inkling redesign

Date: 2026-12-04. Type: modify an existing feature, UI, architectural. Status: draft for approval.

This spec is binding for the build. It combines:
- `docs/redesign/00-current-state.md` (what exists)
- `docs/redesign/01-change-list.md` (Keep / Change / Add / Remove, confirmed)
- `DESIGN.md` (the visual rules and recipes, rewritten earlier in this work)
- the brand artefacts in `docs/brand/`

Where this spec and DESIGN.md disagree on colour, this spec wins and DESIGN.md is updated to match (task 1).

## 1. Intent
Make the app look and feel like a finished, modern instrument, and make Home answer "is this post taking off?" in under three seconds. That means renaming the app to **Inkling** with its new mark, moving to the **ink and teal** palette, and building the surface styles, bento layout, components and motion already agreed in DESIGN.md.

## 2. Goals
1. The name, mark and icons are Inkling everywhere the user sees them.
2. The colour system is direction B, ink and teal, delivered as tokens.
3. The Home bento shows the latest or live post with a **"× your usual"** signal and a **first-hour chart**.
4. Three surface styles (soft depth, the default; frosted glass; spotlight), switched with a long-press gallery and also from a "Style…" menu.
5. A component set: SegmentedControl (hold-and-slide), Tooltip, Skeleton, LiveRing, Icon.
6. The motion set from DESIGN.md, all respecting reduced motion.
7. Every Keep item still passes its test.

## 3. Non-goals
- No new data collection, and no changes to the collector, schedule or authentication.
- No change to the `gd.post.*` storage keys.
- No final colour decision. Teal is "for now" and gets revisited, so colours must live only in tokens and be easy to swap.
- No marketing pages, and no light/dark toggle (the system setting still decides).

## 4. Anti-goals (a failure even if it "works")
- A colour hard-coded outside the token file, which would defeat the later colour iteration.
- Breaking any accessible name, role or DOM nesting listed under Keep.
- Motion that runs under `prefers-reduced-motion: reduce`, or glass that stays translucent under reduced transparency or increased contrast.
- Layout shift or horizontal overflow at 390px.
- Gradient text, emoji icons, or a row of identical stat cards (DESIGN.md's never-do list).

## 5. Decisions

### 5.1 Name and mark
- **Name:** "Inkling" appears in the header, `<title>`, `apple-mobile-web-app-title`, and the manifest `name` and `short_name`. The description becomes: "Know in the first hour whether a post is taking off."
- **Mark:** N13, a sharp data line swelling into a round drop with a dashed vertical "now" line through the drop.
  - The geometry comes from `docs/brand/mark/mark.js`.
  - It's ported into `src/web/components/brand/Mark.tsx`, which renders inline SVG with the size tiers: full at 48px and up, small at 24–40px, favicon at 16–20px.
  - The line and the "now" dashes use `currentColor`; the drop uses `var(--signal)`.
- **Header lockup:** the mark at 24px, then the "Inkling" wordmark in the system stack at weight 650, tracking −0.025em.
- **Icon files:** regenerate favicon.svg, icon-192, icon-512, icon-maskable-512 and apple-touch-icon from `mark.js` with the new colours. The tile is paper `#F5F7FA`, the line ink `#131A2A`, the drop signal `#0A8478`. Extend `docs/brand/mark/export.cjs` with an `--app` mode that writes into `public/icons/`. The favicon follows the system colour scheme.
- Update `theme-color` and `background_color` to the new paper colours (light `#F5F7FA`, dark `#0B101B`).

### 5.2 Colour tokens (direction B)
The raw variables live in `src/web/styles.css` and are mapped in `@theme`. The names change from the accent-centred set to roles:

| Token | Light | Dark | Use |
|---|---|---|---|
| `--paper` | #F5F7FA | #0B101B | page background |
| `--surface` | #FFFFFF | #141B29 | tiles and panels |
| `--ink` | #131A2A | #EEF2F8 | text, the mark's line |
| `--ink-2` | #4A5468 | #AAB4C5 | secondary text; "healthy" status |
| `--ink-3` | #636D82 | #8390A5 | labels, "your usual" line |
| `--line` | #E2E7EE | #253046 | hairlines |
| `--signal` | #0A8478 | #2DD4BF | taking off, now, live, non-follower series, the drop |
| `--signal-soft` | #DDF3F0 | #0E2F2E | signal tint background |
| `--signal-text` | #08675E | #5EEAD4 | text on signal-soft |
| `--series-follower` | #828DA2 | #6E7B94 | follower series |
| `--series-nonfollower` | var(--signal) | var(--signal) | non-follower series |
| `--good` | var(--ink-2) | var(--ink-2) | healthy is quiet |
| `--warn` | #B45309 | #FBBF24 | gaps, tracking |
| `--bad` | #B91C1C | #F87171 | errors |
| `--action` | var(--ink) | var(--ink) | primary button fill |
| `--action-ink` | var(--paper) | var(--paper) | primary button text |

- `--accent` and `--accent-soft` are removed. Every use moves to `--signal` or `--action`, by meaning:
  - links, live state and charts → signal
  - buttons → action
  - the focus ring → signal
- The dark stats band tokens (`--band*`) are removed with the band.
- Contrast:
  - every text pair is ≥ 4.5:1
  - every UI part and chart line is ≥ 3:1
  - the computed values are in `docs/brand/18-colour-directions.html`
- `tests/web/tokens.test.ts` is rewritten to pin this table, and to assert that no hex appears in `src/web/**/*.{ts,tsx}`.

### 5.3 Type, shape and elevation
- **Metrics:** weight 700, `letter-spacing: -0.045em`, `tabular-nums`, line-height 1.02. Units and suffixes go back to normal tracking at about 0.45× the size, in ink-3.
- **Radius tokens:**
  - `--radius-control` 10px
  - `--radius-tile` 16px
  - `--radius-pill` 999px
- **Surfaces:** elevation and fills come only from the surface-style recipes (5.6).

### 5.4 Home (bento)
- **Desktop (≥1024px):** a 12-column bento.
  - The **hero tile** spans 8 columns and 2 rows.
  - The **supporting tiles** span 4 columns each: non-follower share, capture health, followers with a sparkline, and the audience split. They have unequal heights, so it isn't a row of identical cards.
- **Mobile:** a single column with the hero first, then two half-width tiles (non-followers, capture), then followers and audience at full width.
- **Hero tile contents:**
  - the live ring and "Live · N min" when the post is under 60 minutes old, otherwise "Latest post · posted …"
  - the caption, kept as the `^Live` heading when live
  - the views number at hero size (a rolling number)
  - a **signal chip**: "↑ 2.3× your usual" in signal-text on signal-soft when the ratio is ≥ 1.0, or "0.8× your usual" in ink-2 on a line-coloured pill when below 1.0. It's hidden when there's no usual (fewer than 3 previous posts).
  - the **first-hour chart**
  - "Open post", keeping that link name
- **"× your usual":**
  - The views at age A are divided by the mean of the `previous[].values.views` from `PostDetail`. That data already exists: the previous posts at the same age, last 15.
  - Home fetches `usePost(newest.id)` for this.
  - The ratio is computed in `src/shared/usual.ts`: `usualRatio(views, previousViews): number | null`, returning null when there are fewer than 3 valid previous values.
- **First-hour chart** (a small SVG, not ECharts, for speed):
  - x runs 0–60 minutes
  - the non-follower cumulative line is signal at 2.6px with a light area fill
  - the follower line is series-follower at 2.2px
  - "your usual" is a dashed ink-3 line
  - a dashed "now" vertical line sits at the current minute, with a signal dot and the live ring
  - when the post is under 60 minutes old, the line ends at "now"; for older posts, the full hour is shown
  - each series falls back to total views when the follower split isn't available, with a label saying so
- **Your-usual curve:** this needs one new **additive** field, `PostDetail.usualCurve: number[] | null`. It holds the mean cumulative views at minutes 0..60 across the previous posts. The worker computes it from the `PREV_FIRST_HOUR_SQL` rows it already loads, using the existing `viewsCurve`. Null when there are fewer than 3 posts. The worker test covers it.
- **The other parts move into the bento:** the health strip and Refresh go to a slim row above the bento. "Demo data" and "Simulate new post" are unchanged.

### 5.5 Other screens
- **Shell:**
  - The header is the lockup plus navigation (Home, Posts), with a signal-coloured active indicator.
  - On mobile (<640px) the navigation becomes a bottom tab bar with 16px icons and labels.
  - The "Style…" item lives in a small header menu.
- **Posts list:**
  - Rows sit on a surface tile with hairline separators, and keep `main ul > li`.
  - Each row adds a "× usual" figure: signal-text when ≥ 1.0, ink-2 otherwise. This needs the per-post views compared with the 15-post mean at the same age, which the list doesn't have. **Decision:** the list shows "× usual" only for posts where the summary can compute it from the list itself. Each row's latest views is compared against the mean of the next 15 rows' latest views, clamped to posts at least 48 hours old. That is "vs usual (final)". The label is "vs usual" with a Tooltip explaining it.
- **Post detail:**
  - The stats band becomes a surface tile with ink text. It keeps `aria-label="Stats"` and the `> div` children.
  - Deltas use signal-text for up and bad for down.
  - The staged chart takes the theme from the tokens and is animated on stage change (draw-in, under the reduced-motion gate).
  - The "Time window" and "Compare with" controls become SegmentedControl, still `role=group` with `aria-pressed` buttons.
  - The "Analytical view" toggle is unchanged in behaviour and restyled.

### 5.6 Surface styles (from DESIGN.md "Surface styles")
- **Three styles** set by `data-surface` on `<html>`: `depth` (the default), `glass` or `spotlight`. Stored in `localStorage['gd-surface']`. An inline script in `index.html` applies it before the first paint, so there's no flash.
- **Recipes:** exactly as written in DESIGN.md (the shadow stacks, the glass blur and saturate values, the spotlight edge and fill). They're implemented as CSS on a `.tile` class that every panel uses.
- **Glass backdrop:**
  - The latest post's thumbnail, rendered as a fixed full-viewport layer: `blur(60px) saturate(140%)`, scaled 1.2, at 70% brightness in dark mode, with an overlay of paper at 55% in light and 35% in dark.
  - It falls back to a static ink-to-teal blend when there's no thumbnail.
  - `@media (prefers-reduced-transparency: reduce), (prefers-contrast: more)` makes tiles solid surface.
- **Spotlight:**
  - One pointer listener per grid, with per-tile `--lx`, `--ly`, `--edge` and `--fill`.
  - The position lerps at 0.2 per frame; the strength rises at 0.2 and falls at 0.07 per frame.
  - The edge falls off as `max(0, 1 − d/110)^1.4`.
  - The rAF loop stops when settled.
  - Touch devices and reduced motion get a static edge.
  - Implemented as `src/web/surface/spotlight.ts` with pure maths functions that are unit-tested.
- **Switcher:**
  - A long-press on the page background or a tile (not on interactive elements): 450ms hold, cancelled by an 8px move, the page scales to 0.965 while holding.
  - The page then zooms to 0.66 and shows three live previews side by side (or stacked on mobile). Tap one to apply it; Esc or a tap outside cancels.
  - "Style…" in the header menu opens the same gallery.
  - A one-time hint appears on the first visit after release, stored as `gd-surface-hint`.
  - The gallery is a `role="dialog"` with `aria-label="Surface style"`; the previews are `role="radio"` in a `radiogroup`, with focus trapped and returned.
- **Spotlight in the brand colour:** the edge is `--signal` in light mode and `--signal-text` in dark mode.

### 5.7 Components
| Component | Contract |
|---|---|
| `SegmentedControl` | Props `{ label, options: {value,label,disabled?}[], value, onChange }`. Renders `role="group" aria-label={label}` with `<button aria-pressed>` children, which keeps the e2e contract. A sliding pill under the active option: hold 180ms or move 6px to start dragging, the pill scales 1.14 and follows the pointer 1:1, then springs to the nearest enabled option on release. Pointer capture. Arrow keys move and select. Disabled options are skipped. Reduced motion: no slide, instant switch. |
| `Tooltip` | Shown on hover after 400ms, or on focus at once; Esc dismisses. `role="tooltip"` wired with `aria-describedby`. Replaces the native `title` on metric values. |
| `Skeleton` | Shimmer blocks shaped like the final layout (hero, tiles, rows). A static tint under reduced motion. Replaces every "Loading…" text, keeping an `sr-only` "Loading" status. |
| `LiveRing` | A signal dot with an expanding ring (1.6s); static under reduced motion. Replaces `live-pulse`. |
| `Icon` | 16px, 1.75 stroke, line icons drawn inline (no dependency). Set: views, reach, interactions, followers, clock, health, home, posts, style, external. Only beside metric labels and controls. |
| `Mark` | See 5.1. |
| `RollingNumber` | Digits roll on change (300ms `--ease-out`), with tabular figures so there's no width jump. The final value is in the DOM text for tests and screen readers. Instant under reduced motion. |

### 5.8 Motion (DESIGN.md "Motion")
- **Tokens:**
  - `--ease-out: cubic-bezier(.22,1,.36,1)`
  - `--spring`: the `linear()` curve from DESIGN.md
  - durations 120ms (press), 200ms (hover), 300ms (numbers), 420ms (view transitions), 600ms (chart draw-in)
- **The motions:**
  - **Staggered entrance:** tiles fade and rise 8px, 40ms apart, on the first load of a screen only.
  - **Press:** scale to 0.97 on `:active` for buttons and tiles that are links.
  - **Hover:** the tile lifts one shadow step in depth mode.
  - **Chart draw-in:** ECharts `animation: true`, duration 600ms, only on the first render and on stage change. The Home SVG chart uses a stroke-dashoffset draw.
  - **View transitions:** the same-document View Transitions API, with `view-transition-name` on the thumbnail (`th-<id>`), title (`tt-<id>`) and views (`vv-<id>`), going from the Home hero or a posts-list row into post detail and back. It's feature-detected, and skipped without support or under reduced motion.
- **Reduced motion:** `@media (prefers-reduced-motion: reduce)` turns off all of the above. Only colour and opacity changes of 150ms or less remain.

### 5.9 Accessibility
- All existing names and roles are kept.
- New interactive parts are keyboard operable, with focus rings in signal at 2px with a 2px offset.
- Touch targets are ≥ 44px.
- The tab bar is a `nav` with `aria-label="Primary"`.
- The gallery is a dialog (5.6).
- Text contrast is ≥ 4.5:1 on every surface style, glass included (enforced by the overlay values).

## 6. Approaches considered
- **CSS approach.**
  - A: keep Tailwind with role tokens and add a small `surfaces.css` for the recipes. **Chosen:** it matches the existing code, keeps the colours swappable, and keeps the recipes readable.
  - B: CSS-in-JS. Rejected, as a new dependency and against how the codebase works.
- **Home chart.**
  - A: a small hand-rolled SVG. **Chosen:** it's tiny, renders instantly on a phone, and is easy to animate.
  - B: ECharts. Rejected for Home as too heavy for a glance view; it stays in post detail.
- **"Your usual" curve.**
  - A: compute in the worker, as an additive field. **Chosen:** the data is already loaded there, and it's one query's worth of work.
  - B: a new endpoint. Rejected as unnecessary.

## 7. Tests (the definition of done for each part)
- **Token test** rewritten to the table in 5.2, plus a check for no hex in `src/web`.
- **Unit tests:**
  - `usualRatio`, and the usual-curve maths in the worker
  - spotlight maths (falloff, lerp, settle)
  - SegmentedControl's nearest-option and skip-disabled logic
  - surface persistence (read, write, default, invalid value)
  - RollingNumber's final text
- **Worker test:** `PostDetail.usualCurve` is correct and null when there are fewer than 3 posts.
- **E2E (`tests/e2e/demo.spec.ts`):**
  - all existing tests pass unchanged; any changes are limited to the configured port, see 9
  - new tests:
    - the title and header say Inkling
    - Home shows the "your usual" chip and the first-hour chart after Simulate
    - the long-press opens the Surface style dialog; picking Glass sets `data-surface="glass"`, which survives a reload
    - "Style…" opens the dialog from the keyboard
    - the segmented control works with the arrow keys
    - under reduced motion, no element has a running animation
    - no horizontal overflow at 390px on every screen
- **Visual verify loop** (UI-WORKFLOW) for every UI task: desktop 1440 and mobile 390, light and dark, each surface style, and the empty, loading, live and error states. No console errors.

## 8. Build phases (the plan breaks these into tasks)
1. **Foundation:** tokens, type and radius, the Mark component, the header lockup, the name, the icons, and the DESIGN.md colour and brand sections. The token test is rewritten.
2. **Components:** SegmentedControl, Tooltip, Skeleton, LiveRing, Icon, RollingNumber.
3. **Home bento:** `usualRatio`, `usualCurve` (worker), the hero tile, the first-hour chart and the supporting tiles. Then the Posts list.
4. **Post detail** restyle, with SegmentedControl adopted.
5. **Surfaces:** the three recipes, the glass backdrop, the spotlight engine, the switcher and the "Style…" menu.
6. **Motion:** stagger, press and hover, chart draw-in, view transitions, and the reduced-motion audit.

## 9. Environment notes for the builders
- Port 8787 on this machine is used by another project, so the e2e config's `baseURL` and the `webServer` port become configurable through `E2E_PORT` (default 8787). Use `E2E_PORT=8790`.
- Commits are authored as `Isaac Wang <personalisaacw@gmail.com>`, with no Claude attribution of any kind.

## 10. Left to the builder
- Exact pixel spacing within tiles: use DESIGN.md's spacing scale.
- Icon path drawings.
- The internal component file layout, as long as it stays under `src/web/components/`.
