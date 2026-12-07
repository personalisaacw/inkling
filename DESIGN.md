# Design system: Inkling

Direction: a quiet instrument panel, ink and teal (direction B, "for now"). Cool ink neutrals on paper, near-black ink, and **one signal colour (teal)** used only for "taking off / now / live / non-followers". The primary action is ink (`--action`), not the signal colour. Numbers are the heroes: large, tabular, tightly set. Hierarchy comes from size and weight. No decoration without a job. The user picks one of three **surface styles** (Soft depth by default, Frosted glass, Spotlight); everything else stays the same across them. Motion is allowed only where it explains a change of state (see Motion).

References: Linear's restraint in lists (and its 2026 "structure should be felt, not seen" refresh), Apple Stocks / Health single-number summaries, Apple bento tiles, Plausible Analytics' density. Surfaces: Vercel / Stripe (soft depth), Apple Liquid Glass and Apple Music's artwork-coloured backgrounds (glass), Microsoft Fluent "Reveal" (spotlight). Gestures: the iOS Lock Screen gallery (style switcher) and the iOS 26 tab bar selection bubble (hold-and-slide).

Research and working demos behind these decisions (2026-12-04): two throwaway reference pages built during the look-and-feel research. They were not committed; the decisions are captured here.

## Colour (CSS custom properties; light | dark via prefers-color-scheme)
Ink and teal, as roles. The values live in `src/web/styles.css`, mapped in `@theme` as `--color-<name>`. Teal (`--signal`) is **for now**: it is the single swap point if the signal colour changes.

| Token | Light | Dark | Use |
|---|---|---|---|
| `--color-paper` | #F5F7FA | #0B101B | page background |
| `--color-surface` | #FFFFFF | #141B29 | tiles and panels |
| `--color-ink` | #131A2A | #EEF2F8 | text, the mark's line |
| `--color-ink-2` | #4A5468 | #AAB4C5 | secondary text; "healthy" status |
| `--color-ink-3` | #636D82 | #8390A5 | labels, "your usual" line |
| `--color-line` | #E2E7EE | #253046 | hairlines |
| `--color-signal` | #0A8478 | #2DD4BF | taking off, now, live, non-follower series, focus ring (UI parts only, never body text or links) |
| `--color-signal-soft` | #DDF3F0 | #0E2F2E | signal tint background |
| `--color-signal-text` | #08675E | #5EEAD4 | text on signal-soft; links |
| `--color-mark-drop` | #2DD4BF | #2DD4BF | the mark's drop only (header mark, favicon, app icons) |
| `--color-series-follower` | #828DA2 | #6E7B94 | follower series |
| `--color-series-nonfollower` | var(--signal) | var(--signal) | non-follower series |
| `--color-good` | var(--ink-2) | var(--ink-2) | healthy is quiet |
| `--color-warn` | #B45309 | #FBBF24 | gaps, tracking |
| `--color-bad` | #B91C1C | #F87171 | errors |
| `--color-action` | var(--ink) | var(--ink) | primary button fill |
| `--color-action-ink` | var(--paper) | var(--paper) | primary button text |

Roles: signal for live state and charts; `--signal-text` for links and text on signal-soft (text needs 4.5:1, and `--signal` #0A8478 on paper is below that); action for buttons. The logo is a brand mark with its own drop colour, `#2DD4BF` in both modes (picked by eye), lighter than `--signal` in light mode; its shape is carried by the ink line (16:1), so the drop is exempt from the 3:1 UI rule and must never be used for UI. The earlier single-colour tokens and the dark stats-surface tokens are gone. Status colours are reserved for status and always paired with a text label.

## Type
System UI stack, no webfont (offline PWA, no layout shift). Numbers use `tabular-nums`.
Scale (rem): 0.75 label (uppercase, tracking .06em) / 0.875 small / 1 body / 1.25 title / 2 metric / 3.25 hero metric. Weights 400, 500, 650, 700. Line-height 1.45 text, 1.05 metrics.
**Metrics (tight display):** every metric and hero number is weight 700, `letter-spacing: -0.045em`, `tabular-nums`, line-height 1.02. Units and suffixes next to a number ("/min", "%" labels) go back to normal tracking and about 0.45em of the number's size, in ink-3.

## Spacing and shape
4px base: 4, 8, 12, 16, 24, 32, 48. Gutter 16 mobile / 32 desktop. Max width 72rem. Radius 8 (controls, thumbnails), 12 (panels), 16 (bento tiles), 999 (segmented control and its pill). Touch targets >= 44px. Elevation comes only from the surface style recipes below; no other shadows.

## Surface styles (user setting)
Three styles change how panels and tiles separate from the page. Layout, type, colour tokens and motion are the same in all three. The choice is stored per device in local storage (`gd-surface`: `depth` | `glass` | `spotlight`, applied as `data-surface` on `<html>`); the default is `depth`.

| Style | Light | Dark |
|---|---|---|
| **Soft depth** (default) | `var(--surface)`; `box-shadow: 0 0 0 1px color-mix(in srgb, var(--ink) 7%, transparent), 0 1px 2px color-mix(in srgb, var(--ink) 5%, transparent), 0 10px 24px -10px color-mix(in srgb, var(--ink) 14%, transparent)` (7% ring + two low, wide shadows) | `var(--surface)`; `inset 0 0 0 1px rgb(255 255 255/.07), inset 0 1px 0 rgb(255 255 255/.07), 0 10px 24px -12px rgb(0 0 0/.6)` (inner light edge + top highlight) |
| **Frosted glass** | fill `color-mix(in srgb, var(--surface) 67%, transparent)`; `backdrop-filter: blur(24px) saturate(170%)`; ring `0 0 0 1px color-mix(in srgb, var(--ink) 6%, transparent)`; top highlight `inset 0 1px 0 rgb(255 255 255/.75)`; `0 8px 24px -12px color-mix(in srgb, var(--ink) 20%, transparent)` | fill `color-mix(in srgb, var(--surface) 72%, transparent)` (a dark tint, never white); ring `inset 0 0 0 1px rgb(255 255 255/.1)`; top highlight `inset 0 1px 0 rgb(255 255 255/.12)` |
| **Spotlight** | `var(--surface)`, resting ring 8% ink; edge glow `--spot` (light `var(--signal)`), inner wash `color-mix(in srgb, var(--spot) 9%, transparent)` | `var(--surface)`, resting ring `inset 0 0 0 1px rgb(255 255 255/.07)`; edge glow `--spot` (dark `var(--signal-text)`), wash `color-mix(in srgb, var(--spot) 16%, transparent)` |

**Glass backdrop (ambient colour from the latest post).** Glass only works with something behind it. The page background in the glass style is the latest post's thumbnail as a fixed full-viewport layer: `blur(60px) saturate(140%)`, scaled 1.2, brightness 70% in dark mode, with a paper overlay at 55% in both light and dark. When there is no thumbnail, or it fails to load, it falls back to a static ink-to-teal blend: light `color-mix(ink 18%, paper)` to `color-mix(signal 30%, paper)`; dark `var(--paper)` to `color-mix(signal 40%, paper)` (not `var(--ink)`, which is near-white in dark and would put light text on a light field). Under reduced transparency or more contrast it becomes the solid surface. The thumbnail is the only place colours from outside the token table may appear, because they are content colours, not UI colours. They never touch text, numbers, buttons, status or charts.
**Glass fill and veil are set by contrast, not taste.** The first-pass values (50% fill, 35% dark veil) measured as low as 3.1:1 over a saturated orange/yellow/blue thumbnail. The tile fill (67% light, 72% dark) and the dark veil (55%) are the smallest values that keep every text node, including `--ink-3` labels and the off-tile status row, at 4.5:1 or better on that worst case. Re-measure if they change.
**Pre-paint script.** The inline script in `index.html` that sets `data-surface` needs a CSP hash or nonce if a Content-Security-Policy is ever added.
**Glass rules.** The tab bar and header are always the glass "controls layer", with content scrolling beneath them (Apple's rule). Text on glass must still pass 4.5:1. Under `prefers-reduced-transparency: reduce` (and a manual "Reduce transparency" option if added), glass becomes the solid soft-depth surface. Under `prefers-contrast: more`, add a solid 1px `--color-line` outline. Glass is never stacked on glass.

**Spotlight behaviour (proximity light, after Fluent "Reveal").** One shared light per grid, not one per tile:
- One `pointermove` listener on the grid container updates every tile. For each tile the cursor position is converted to tile-local coordinates (from `getBoundingClientRect`), even when the cursor is outside that tile, and written to `--lx` / `--ly`.
- Edge strength `--edge` = `max(0, 1 − d/110px) ^ 1.4`, where `d` is the cursor's distance to the tile's rectangle (0 inside). So nearby edges brighten before the cursor reaches them. Only the tile under the cursor gets the inner wash (`--fill` 0 → 1).
- Edge: a `::before` 1.5px ring (`mask-composite: exclude`) painted with `radial-gradient(190px circle at var(--lx) var(--ly), var(--spot), transparent 65%)` at `opacity: var(--edge)`. Wash: an `::after` with `radial-gradient(220px circle …, var(--spot-wash), transparent 75%)`, where `--spot-wash` is `color-mix(in srgb, var(--spot) 9%, transparent)` in light and 16% in dark at `opacity: var(--fill)`.
- Smoothing, in one `requestAnimationFrame` loop that stops when settled: position lerps 20% of the remaining distance per frame (settles in about 150ms); strength lerps at 0.2/frame rising (about 100ms) and 0.07/frame falling (about 400ms), so fading out is slower than fading in. When a tile's strength is near 0, its position snaps to the cursor so the light never sweeps in from a stale spot.
- Leaving the grid sets every target to 0 (they fade out). Touch devices and reduced motion get a static edge (no following, no lerp).

**Switching styles (iOS Lock Screen pattern).** Long-press the page background or a tile (not an interactive element) for 450ms. While holding, the page scales to .965 and dims slightly; moving more than 8px cancels, so scrolling never triggers it. The page then zooms out (scale .66, fade) into a gallery of three static mini Home tiles, one per style, side by side from 640px and stacked below (not a horizontal scroll-snap gallery), with the current one outlined. Tap or use the arrow keys to apply, and it zooms back in (500ms ease-out). Escape closes. Because the gesture is hidden, it is never the only way in: a **Style…** item in the menu opens the same gallery, and a one-time hint ("Tip: press and hold the background to change the style.") shows on first visit and auto-hides after 8s, pausing while it is hovered or focused.

## Components
- Home layout (bento): one hero tile ("is this post taking off?": live state, minutes, views, delta vs last 5) spanning two rows, plus smaller tiles of unequal sizes (velocity, non-follower share, follower split as a wide tile). Tiles use the active surface style. On phone: hero full width, then a 2-up row, then wide tiles. The tiles must never be equal-sized repeats.
- `MetricCard`: label, value (compact; exact in title), optional hint. Inside a panel, groups are divided by hairlines; on Home they sit in bento tiles. Never a row of identical boxed tiles.
- Icons: 16px line icons (Lucide style, 1.75px stroke, round caps), `--color-ink-2`, only beside metric labels (likes, shares, saves, views…) and inside icon buttons. No icon chips (tinted squares), no duotone, no filled or bold sets, and the signal colour is never spent on an icon.
- Tooltip: replaces native `title` tooltips on numbers (e.g. exact value "7,214 views"). Ink background, 12px text, radius 7; shown on hover after 400ms, or on focus at once; Esc dismisses; `role="tooltip"` wired with `aria-describedby`. Fades in (opacity) and rises 4px from scale .97 (200ms ease-out).
- Skeleton: while loading, grey blocks in the shape of the real content (hero, tiles, rows, so nothing jumps when data arrives) with a slow shimmer (1.3s linear), a static tint under reduced motion, and an `sr-only` "Loading" status. Spinners only inside buttons.
- `RollingNumber`: digits roll on change (300ms `--ease-out`) with tabular figures, so there is no width jump. The final value is in the DOM text for tests and screen readers. Instant under reduced motion.
- Live indicator: a signal dot plus an expanding ring (`LiveRing`: scale 1 → 3, fading out, 1.6s ease-out, infinite). It replaces the old pulse and is static under reduced motion.
- `StatusBadge`: dot + text; quality (ok, baseline_missing, gap, overlap) and health (ok, error, demo).
- `EmptyState`: title + one explanatory sentence + optional action.
- `Sparkline`: inline SVG, 2px signal line, end-point marker, no axes.
- Stats: a surface tile (the active surface style) with ink text, used for the post metrics. It keeps `aria-label="Stats"` and its `> div` children. Deltas use `--signal-text` for up and `--bad` for down. No dark surface.
- Stats tile layout: one row per metric below `lg` (label left, percent vs your last 5 posts, then the number; the label truncates, the number never shrinks or overlaps the percent), one row of equal columns from `lg` (number, label, percent). Percents always carry an arrow and screen-reader text. One number size for the whole tile.
- Metric grid (Analytical view): a single hairline-divided panel, 2 columns on phone and tablet, 4 from `lg`. Each cell: label, percent, number, "avg of last N", this post's trend line, then one bar per earlier post with this post last (signal) and a dashed average line. A cell with no earlier posts shows "No earlier posts to compare" and no bars.
- View toggle: one 44px icon button at the top right of the post header that switches Simple (stats tile) and Analytical (grid); `aria-pressed`, remembered in local storage.
- Range switch: segmented control "Last 5 posts / Last 15 posts" above the grid; 44px targets, active segment is the ink fill. Remembered in local storage. Built on `SegmentedControl` below.
- `SegmentedControl` (used by the Range switch and the chart's Time window and Compare-with switches; the tab bar is not one, it is the Primary `nav`): one pill marks the active option and slides between options (transform, spring). **Hold-and-slide**, after the iOS 26 tab bar: a tap selects as usual. Press and hold for 180ms, or move more than 6px while pressed, and the pill lifts (scale 1.14, deeper shadow), follows the finger 1:1 without snapping, and the label under it lights up. On release it springs to the nearest option and selects it. Ending the drag where it started changes nothing, and `pointercancel` returns to the previous selection. `touch-action: none` on the control, pointer capture during the drag. Arrow keys move and select. It renders `role="group"` with `aria-label` and `<button aria-pressed>` children (the e2e contract). Disabled options (stages not reached yet) are skipped. Every option keeps a 44px target.
- Split-source badge: a small pill beside the source line of the hover box and in the Split column of "Show as table", one per source. **Measured**: `--signal-soft` fill, `--signal-text` text. **Projected** and **No split yet**: `--ink` 8% fill, `--ink-2` text. **Split unavailable**: `--warn` 14% fill, `--warn` text (always paired with the label). Radius 999, 11px text, weight 600; side padding is 7px in both hover boxes and 8px (`px-2`) in the table. A 5-minute point that mixes sources reads differently by place. In the post chart tooltip it shows one pill per source, each followed by its minute count. In the table it shows plain `--ink-2` text such as "Measured 3 min · Projected 2 min", with no pill. Split numbers of a step with any projected minute carry a `~`. Copy is fixed by the split spec; split numbers are never called exact (only the post's views are), and projected numbers carry a `~`.
- Home chart hover box (`FirstHourChart`): the same box as the post chart's tooltip (`--surface` fill, 1px `--line` border, radius 8, 12px text, padding 8x12, about 250px wide), one minute at a time, plus a `Total so far` row in `--ink-2`. Opened by `pointermove`/`pointerdown` on the plot (a 1px `--ink-3` vertical guide marks the minute) or Left/Right on the focused plot; Esc, a tap or click outside the chart, or `pointerleave` (mouse only; touch has no reliable pointerleave) closes it. From 640px it overlays the plot; below 640px it renders in flow below the plot so it never covers the line. Projected rows key their series line dashed. Fade is the existing 200ms tooltip fade; no new motion.
- Account views by audience tile: footnote "Today (Pacific day) · as of h:mm PM", and the empty state "Waiting for today's first follower update".
- Staged chart: one panel with a title, a legend row and the "Time window" switch (15m, 1h, 12h, 60h; stages not reached yet are disabled). Below `sm` the legend and the switch sit on two rows so the header height does not change between stages. "Show as table" sits directly under the time axis.

## Brand
Name: **Inkling**, a hunch you get early. It appears in the header lockup, the page title, the manifest and the link preview. Brand values live in `src/brand/brand.ts` and the logo geometry in `docs/brand/mark/mark.js`; change them and run `npm run brand`. Run `npm run brand` on one machine (macOS): the preview card uses the system font and PNG bytes (hence the hashed names) can differ across OSes. See `docs/brand/08-name-decision.md` and `docs/brand/14-mark-system.html`.
- **Mark (N13 "now"):** a sharp data line that swells into a round drop, with a dashed vertical "now" line through the drop. The line and dashes are `currentColor` (ink); the drop is `var(--mark-drop)`. Geometry is ported from `docs/brand/mark/mark.js` into `src/web/components/brand/Mark.tsx` (path data in `markPaths.ts`); never redraw it by hand.
- **Size tiers** (chosen by `size`): full at 48px and up (line 5.5, 5 dashes), small at 24-47px (heavier line 6.5, bigger drop, 2 dashes), favicon at 16-23px (line 7.5, no dashes). Use the header size of 24px as the smallest in-app size.
- **Lockup:** the mark at 24px, an 8px gap, then "Inkling" in the system stack at weight 650, tracking -0.025em, in ink. It links to Home and has a 44px target.
- **Clear space:** at least one drop radius (about a quarter of the mark's width) on every side. Never place the mark on teal or on a busy image, never recolour the line, never stretch or rotate it, never add a tile around it in the UI.
- **Navigation:** one `<nav aria-label="Primary">`. From 640px it sits in the header (Home, Posts) with a 2px signal underline under the active item. Below 640px it becomes a fixed bottom tab bar (surface fill, hairline top border, 56px plus the safe-area inset), each tab a 16px icon over a 12px label, 44px or taller, with a 2px signal bar on top of the active tab. `body` reserves the bar's height so it never covers content.

## Motion
Motion explains a change: a number updated, a view opened, a control moved. It is never decoration. Only the list below is allowed; anything else needs adding here first.

Shared rules: durations are 120ms (press), 200ms (hover), 300ms (numbers), 420ms (view transitions), 600ms (chart draw-in); the style switcher's zoom is the one 500ms exception. Curves: `--ease-out: cubic-bezier(.22,1,.36,1)` for most things; `--spring` (a damped `linear()` spring, zeta 0.7, about 4.5% overshoot: `linear(0, 0.062, 0.204, 0.376, 0.548, 0.699, 0.821, 0.913, 0.976, 1.016, 1.037, 1.045, 1.045, 1.04, 1.032, 1.024, 1.017, 1.011, 1.006, 1.002, 1, 0.999, 0.998, 0.998, 0.998, 0.998, 1)`) for things that move into place, such as the pill, digits and the chart end dot. Never linear easing, except shimmer, progress, and the style switcher's hold shrink (it reads as progress). Animate only `transform`, `opacity` and `filter`. Everything listed turns off (or becomes an instant change or crossfade) under `prefers-reduced-motion: reduce`.

| Motion | Spec |
|---|---|
| Rolling numbers | On data refresh, only digits that changed roll vertically like an odometer (each digit is a 0–9 column translated by −n em), 300ms `--ease-out`, top and bottom edges masked. NumberFlow-style. Not on first render. |
| Staggered entrance | On first load of a screen only (the container gets `data-staggered` once the entrance has played, so rows that arrive by polling never animate): blocks fade and rise 8px from `blur(4px)` to sharp, 40ms apart. Never on refresh. |
| Segmented control | Pill slides on a spring; hold 180ms or move 6px to lift it (scale 1.14) and drag it 1:1, then it springs to the nearest enabled option. See Components. |
| Chart draw-in | On the first render of a chart and on stage change (not on data refresh): line draws left to right (600ms ease-out), end dot pops as the line arrives (about 0.56s, elastic ease), then the area fades in over 300ms from 0.62s. The area waits for the draw because any ECharts update during the line's clip animation disturbs it. ECharts `animation: true`, 600ms. The Home first-hour SVG chart uses a stroke-dashoffset draw. |
| Shared-element view transition | Home hero or a posts-list row → Post detail (and back) via the View Transitions API (`document.startViewTransition`, the router's view-transition option). Morph only 3 elements that exist on both screens: thumbnail (`view-transition-name: th-<id>`), title (`tt-<id>`), views number (`vv-<id>`, into the Stats tile). The rest crossfades (60% of duration) and detail content rises 10px, staggered 80ms. 420ms ease-out. Back reverses. Names must be unique on the page. Reduced motion: crossfade only. Without browser support: no animation. |
| Press and hover feedback | Buttons, and links that are whole rows or tiles (posts-list rows), scale to .97 on `:active` (120ms ease-out). Hover lift (one shadow step in depth mode) applies only to tiles that are entirely a link; there are none today, so it is not built. Under reduced motion the press scale is off. |
| Spotlight | As specified in Surface styles (lerp 0.2/frame, fade 0.2 in / 0.07 out). |
| Style switcher | Hold shrink .965 (450ms linear, the one linear exception: it reads as progress; off under reduced motion, only the instant dim remains), zoom-out to gallery and back (500ms ease-out). Hint: 300ms fade and rise, auto-hides after 8s (pauses on hover or focus). Gallery: static mini Home tiles in each style. |
| Tooltip | Hover delay 400ms, then a 200ms fade and 4px rise from scale .97. |
| Home chart hover box | Uses the Tooltip's 200ms fade only; no rise, no slide, and it follows the pointer by position, not by animation. |
| Skeleton shimmer | 1.3s linear loop while loading. |
| Live ring | Expanding ring, 1.6s ease-out loop (replaces the old pulse). |

## Never do
No gradient on text, numbers, buttons, status, charts or panels. The only allowed gradients are the glass style's ink-to-teal fallback backdrop and the spotlight glow, as specified in Surface styles. No emoji as icons. No row of identical stat cards. No centred hero. No second signal colour in the UI (the glass thumbnail backdrop is content, not UI; the logo's `--mark-drop` is a brand mark, not UI). No shadows except the surface-style recipes. No glass on glass, and no glass behind body text without the contrast check. No colour-only status. No cards inside cards. No icon chips or duotone icons. No motion outside the Motion table. No hover-only information (the spotlight is decoration; nothing depends on it). No lorem ipsum.

## Charts (ECharts, canvas)
Colours come from CSS variables so dark mode follows `prefers-color-scheme`. Two series tokens, validated with the dataviz validator (CVD and normal-vision pass). Exception to the 3:1 rule: `--series-follower` is about 2.6:1 on white, because it is the secondary series and is always named in the legend; `--series-nonfollower` keeps 3:1:
| Token | Light | Dark | Use |
|---|---|---|---|
| `--series-follower` | #828DA2 | #6E7B94 | estimated follower views (secondary series, deliberately quieter) |
| `--series-nonfollower` | `var(--signal)` (#0A8478) | `var(--signal)` (#2DD4BF) | estimated non-follower views (the "look here" series) |
The post chart never draws more than about 12 points (15 on the first stage), joined by straight lines (no smoothing) with a 5px dot on each point, 2px line, 28% (follower) and 20% (non-follower, all views) area fills, no vertical axis, time labels only at the stage ticks. The step between points grows with the window; a step still in progress is scaled to a full step and drawn dotted:
| Stage | Window | One point per | Shows |
|---|---|---|---|
| `15m` | first 15 min | 1 min | follower vs non-follower (est.) |
| `1h` | first hour | 5 min | follower vs non-follower (est.) |
| `12h` | first 12 h | 1 h | all views (main colour) |
| `60h` | first 60 h | 6 h | all views (main colour) |
**Measured vs projected split marks** (stages `15m` and `1h`, post chart and Home hero chart). Tokens only, no new colours:
- Projected band (ECharts `markArea` on the post chart; an SVG rect on Home): `--ink` 6% fill from the last Meta update's minute to the newest minute, with a 1px dashed `--ink-3` left edge and an 11px `--ink-3` "Projected" label at its top left. Inside the band the Home follower boundary line is dashed.
- Hollow projected dots (post chart only): projected and mixed-source points use a `--surface` fill with a 1.8px stroke in the series colour; measured points keep the filled dot. The dotted in-progress step is unchanged. Home has no per-point dots: it draws the follower boundary as a dashed segment (5 4) inside the band and a single end dot.
- Meta update ticks: 2px `--ink-3` ticks just under the time axis at each update time inside the window.
- All views line (post chart only): a step with no split (only none or unavailable minutes) draws a neutral `--ink-3` "All views" line with no area. On Home, with no split, the main line and its "All views" legend swatch stay `--signal` (the `--ink-3` dashed line there is "Your usual"). The legend items "All views" and "Projected" (and "Meta update" on Home) appear only when that mark is on screen.
- Home footnote (`--ink-3`, 12px): "Split is measured from Meta's account counts up to h:mm PM; after that it is projected until Meta reports again." It shows only when at least one projected minute exists; measured-only posts have no footnote. Without a split the line reads "All views · waiting for Meta's first follower update" or "All views · Meta hasn't sent follower counts since h:mm PM".
Minutes flagged as lower quality are listed in the tooltip's "Data:" line and the Capture gaps list. Other charts (the Most similar post sparkline): hairline gridlines. A legend names every series and flag; every chart has a "Show as table" alternative where space allows.
