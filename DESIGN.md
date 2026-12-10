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
| `--color-signal-soft` | #DDF3F0 | #0E2F2E | signal tint background (also the "Met" status pill, always shown with its word) |
| `--color-signal-text` | #08675E | #5EEAD4 | text on signal-soft; links |
| `--color-mark-drop` | #2DD4BF | #2DD4BF | the mark's drop only (header mark, favicon, app icons) |
| `--color-series-follower` | #6D83D9 | #A5B4FC | follower series |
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
**Glass rules.** On phones the header band is the glass "controls layer"; from 640px the header has no glass and the floating nav pill is the controls layer, with content scrolling beneath (Apple's rule). Text on glass must still pass 4.5:1. Under `prefers-reduced-transparency: reduce` (and a manual "Reduce transparency" option if added), glass becomes the solid soft-depth surface. Under `prefers-contrast: more`, add a solid 1px `--color-line` outline. Glass is never stacked on glass. Exception: the floating nav pill uses 45% fill / 7px blur by the owner's choice (2026-12-09); its labels can fall below 4.5:1 over busy content. The reduced-transparency and more-contrast fallbacks make it solid.

**Spotlight behaviour (proximity light, after Fluent "Reveal").** One shared light per grid, not one per tile:
- One `pointermove` listener on the grid container updates every tile. For each tile the cursor position is converted to tile-local coordinates (from `getBoundingClientRect`), even when the cursor is outside that tile, and written to `--lx` / `--ly`.
- Edge strength `--edge` = `max(0, 1 − d/110px) ^ 1.4`, where `d` is the cursor's distance to the tile's rectangle (0 inside). So nearby edges brighten before the cursor reaches them. Only the tile under the cursor gets the inner wash (`--fill` 0 → 1).
- Edge: a `::before` 1.5px ring (`mask-composite: exclude`) painted with `radial-gradient(190px circle at var(--lx) var(--ly), var(--spot), transparent 65%)` at `opacity: var(--edge)`. Wash: an `::after` with `radial-gradient(220px circle …, var(--spot-wash), transparent 75%)`, where `--spot-wash` is `color-mix(in srgb, var(--spot) 9%, transparent)` in light and 16% in dark at `opacity: var(--fill)`.
- Smoothing, in one `requestAnimationFrame` loop that stops when settled: position lerps 20% of the remaining distance per frame (settles in about 150ms); strength lerps at 0.2/frame rising (about 100ms) and 0.07/frame falling (about 400ms), so fading out is slower than fading in. When a tile's strength is near 0, its position snaps to the cursor so the light never sweeps in from a stale spot.
- Leaving the grid sets every target to 0 (they fade out). Touch devices and reduced motion get a static edge (no following, no lerp).

**Switching styles (iOS Lock Screen pattern).** Long-press the page background or a tile (not an interactive element) for 450ms. While holding, the page scales to .965 and dims slightly; moving more than 8px cancels, so scrolling never triggers it. The page then zooms out (scale .66, fade) into a gallery of three static mini Home tiles, one per style, side by side from 640px and stacked below (not a horizontal scroll-snap gallery), with the current one outlined. Tap or use the arrow keys to apply, and it zooms back in (500ms ease-out). Escape closes. Because the gesture is hidden, it is never the only way in: a **Style…** item in the menu opens the same gallery, and a one-time hint ("Tip: press and hold the background to change the style.") shows on first visit and auto-hides after 8s, pausing while it is hovered or focused.

## Components
- Home layout (bento): one hero tile ("is this post taking off?": live state, minutes, views, and the "× your usual" chip, with the compact `ViewsChart` as its chart) spanning two rows, plus smaller tiles of unequal sizes (non-follower share, follower split as a wide tile). Tiles use the active surface style. On phone: hero full width, then a 2-up row, then wide tiles. The tiles must never be equal-sized repeats. The weekly goal tile sits first in the right column beside the hero from 1024px (the hero spans five rows) and is pinned first, above the hero, below 1024px.
- Goal tile (Home): a `tile` with `data-goal-tile`. Header: label "Posts this week" (or "Weekly posting goal" with no goal) and an "Edit goal" secondary button (44px). Then the count (`.metric`, with "of T" as `.metric-unit`) beside "K weeks met in a row" in `--ink-2`; a pending change reads "N from Mon 14 Dec" in `--ink-3`. Goal segments: one per post in the goal, 8px high, radius 999, filled `--ink`, empty `--ink` at 10%, 4px gap up to 7, 2px gap up to 14, a single bar above 14. Day strip under a hairline: M T W T F S S, one 8px `--ink` dot per post (up to 3; above that 2 dots plus "+n"), future days a dashed 6px outline dot, today's letter `--ink`, weight 650 and underlined. The title link is stretched over the tile (opens the calendar) and "Edit goal" sits above it. No goal: "Set a target to see each week's count." and a primary "Set goal" button. Loading is a skeleton in the tile; an error is one line plus Retry inside the tile.
- `MetricCard`: label, value (compact; exact in title), optional hint. Inside a panel, groups are divided by hairlines; on Home they sit in bento tiles. Never a row of identical boxed tiles.
- Icons: 16px line icons (Lucide style, 1.75px stroke, round caps), `--color-ink-2`, only beside metric labels (likes, shares, saves, views…) and inside icon buttons. No icon chips (tinted squares), no duotone, no filled or bold sets, and the signal colour is never spent on an icon.
- Tooltip: replaces native `title` tooltips on numbers (e.g. exact value "7,214 views"). Ink background, 12px text, radius 7; shown on hover after 400ms, or on focus at once; Esc dismisses; `role="tooltip"` wired with `aria-describedby`. Fades in (opacity) and rises 4px from scale .97 (200ms ease-out).
- Skeleton: while loading, grey blocks in the shape of the real content (hero, tiles, rows, so nothing jumps when data arrives) with a slow shimmer (1.3s linear), a static tint under reduced motion, and an `sr-only` "Loading" status. Spinners only inside buttons.
- `RollingNumber`: digits roll on change (300ms `--ease-out`) with tabular figures, so there is no width jump. The final value is in the DOM text for tests and screen readers. Instant under reduced motion.
- Live indicator: a signal dot plus an expanding ring (`LiveRing`: scale 1 → 3, fading out, 1.6s ease-out, infinite). It replaces the old pulse and is static under reduced motion.
- `StatusBadge`: dot + text; quality (ok, baseline_missing, gap, overlap) and health (ok, error, demo).
- `EmptyState`: title + one explanatory sentence + optional action.
- `Sparkline`: inline SVG, 2px signal line with round caps and joins, straight segments (about 30 resampled real points), end-point marker only, no axes.
- Stats: a surface tile (the active surface style) with ink text, used for the post metrics. It keeps `aria-label="Stats"` and its `> div` children. Deltas use `--signal-text` for up and `--bad` for down. No dark surface.
- Stats tile layout: one row per metric below `lg` (label left, percent vs your last 5 posts, then the number; the label truncates, the number never shrinks or overlaps the percent), one row of equal columns from `lg` (number, label, percent). Percents always carry an arrow and screen-reader text. One number size for the whole tile.
- Metric grid (Analytical view): a single hairline-divided panel, 2 columns on phone and tablet, 4 from `lg`. Each cell: label, percent, number, "avg of last N", this post's trend line, then one bar per earlier post with this post last (signal) and a dashed average line. A cell with no earlier posts shows "No earlier posts to compare" and no bars.
- View toggle: one 44px icon button at the top right of the post header that switches Simple (stats tile) and Analytical (grid); `aria-pressed`, remembered in local storage.
- Range switch: segmented control "Last 5 posts / Last 15 posts" above the grid; 44px targets, active segment is the ink fill. Remembered in local storage. Built on `SegmentedControl` below.
- `SegmentedControl` (used by the Range switch and the chart's Time window and Compare-with switches; the nav pill is not one, it is the Primary `nav`): one pill marks the active option and slides between options (transform, spring). **Hold-and-slide**, after the iOS 26 tab bar: a tap selects as usual. Press and hold for 180ms, or move more than 6px while pressed, and the pill lifts (scale 1.14, deeper shadow), follows the finger 1:1 without snapping, and the label under it lights up. On release it springs to the nearest option and selects it. Ending the drag where it started changes nothing, and `pointercancel` returns to the previous selection. `touch-action: none` on the control, pointer capture during the drag. Arrow keys move and select. It renders `role="group"` with `aria-label` and `<button aria-pressed>` children (the e2e contract). Disabled options (stages not reached yet) are skipped. Every option keeps a 44px target.
- `ViewsChart` (post page "Views over time" and Home): see Charts. Tile order: title with an (i) button, two chips, the time-window switch, the readout slot, the chart, the legend. Chips: pill buttons "All" and "Follower vs Non-follower", `aria-pressed`; selected is `--ink` 12% fill, the other is outlined. The time-window switch is the `SegmentedControl` (15m, 1h, 6h, 12h, 48h; windows not reached yet are disabled).
- Readout slot: fixed height (92px full, 64px compact) so the chart never jumps. Idle: views at the latest age plus a pill "↑ 1.5× your usual" (`--signal-soft` fill, `--signal-text`; neutral `--ink` 8% fill, `--ink-2` with ↓ when the rounded ratio is below 1.0), and an `--ink-3` line "Drag the chart for followers vs non-followers". While dragging: age and clock time, exact views, `Non-followers ~n`, `Followers ~n` and `Usual n`. Estimates are whole numbers with `~`; between 0 and 1 they read `<1`.
- `BottomSheet`: a native `<dialog>` (focus trap and Esc come from `showModal()`), pinned to the bottom with 20px top corners, `--surface` fill, 1px `--line` border, max height 80vh, 50% black backdrop, a 17px title, 14px `--ink-2` body and a full-width 44px `--action` "Done" button. From 768px it is centred, 480px wide with 20px corners. Opened by the (i) buttons on the chart and on "Drivers". It is a modal surface, not a panel, so the surface-style recipes do not apply.
- Gap band and hint: a gap is a stretch with no captures (more than 1.5 × the expected interval). The band is diagonal `--ink` 10% stripes on an 8px tile from the last capture before the gap to the next capture (or to now while live), with "No data yet" (11px `--ink-3`) at its top while live. While live the line ends in a single 7px dot; after the gap the two real captures either side are joined by a 2px dotted line (`2 4`) in the series colour. Dragging inside a gap reads "No captures here" with the dotted-line sentence. The one-time hint under the chart (post page only, never Home) is a 14px-radius `--line` bordered box with "Why the line stops:" in bold, 13px `--ink-2` text and a **Got it** pill button (44px, `--ink` 10% fill). Once dismissed it never returns for that account (stored server-side, see the spec), and it does not show until the flag has loaded.
- Tabs (post page): underline tabs `Overview | Audience`, `role="tablist"`, each tab 44px or taller, active tab `--ink` text, weight 600 and a 2px `--ink` underline, inactive `--ink-3`. Arrow keys, Home and End move between them. Audience carries a "Soon" pill (`--ink` 10% fill, `--ink-2`, 11px).
- Driving rows ("Drivers"): a surface tile with a 17px title, an (i) button, no subtitle, and one `dl` row per metric (Pace, Breakout minute, Non-follower share, Shares + saves per 100 views, Reach / views, Follows per 1k non-follower views): name left, bold 17px value right, and a 13px verdict word under the value. Verdicts: Faster / Slower for pace, Higher / Lower for the rest, only where a same-age baseline from 3+ earlier posts exists. Higher and Faster use `--signal-text`; Lower and Slower use `--ink-2`, never red, because lower is not always worse. Help text lives in the (i) sheet, not inline.
- Audience placeholder (`AudienceSoon`): a surface tile with the label "Audience" and a neutral "Coming soon" pill, the title "Where your viewers are from", one explanatory sentence, and a neutral `--ink-2` progress bar with "57 of 100 followers" (live count). At 100 the copy changes to "You've reached 100 followers. Audience details are coming soon." It makes no API calls.
- Home chart: the post page's `ViewsChart` in compact mode (the All view at a glance: "This post" plus "Your usual", window picked from the post's age, no chips, no window buttons, no split lines, no gap hint). Same readout slot, fixed at 64px; the gap readout shows two ellipsised lines there. Replaces the old hand-built SVG first-hour chart.
- Account views by audience tile: footnote "Today (Pacific day) · as of h:mm PM", and the empty state "Waiting for today's first follower update".

## Brand
Name: **Inkling**, a hunch you get early. It appears in the header lockup, the page title, the manifest and the link preview. Brand values live in `src/brand/brand.ts` and the logo geometry in `docs/brand/mark/mark.js`; change them and run `npm run brand`. Run `npm run brand` on one machine (macOS): the preview card uses the system font and PNG bytes (hence the hashed names) can differ across OSes. See `docs/brand/08-name-decision.md` and `docs/brand/14-mark-system.html`.
- **Mark (N13 "now"):** a sharp data line that swells into a round drop, with a dashed vertical "now" line through the drop. The line and dashes are `currentColor` (ink); the drop is `var(--mark-drop)`. Geometry is ported from `docs/brand/mark/mark.js` into `src/web/components/brand/Mark.tsx` (path data in `markPaths.ts`); never redraw it by hand.
- **Size tiers** (chosen by `size`): full at 48px and up (line 5.5, 5 dashes), small at 24-47px (heavier line 6.5, bigger drop, 2 dashes), favicon at 16-23px (line 7.5, no dashes). Use the header size of 24px as the smallest in-app size.
- **Lockup:** the mark at 24px, an 8px gap, then "Inkling" in the system stack at weight 650, tracking -0.025em, in ink. It links to Home and has a 44px target.
- **Clear space:** at least one drop radius (about a quarter of the mark's width) on every side. Never place the mark on teal or on a busy image, never recolour the line, never stretch or rotate it, never add a tile around it in the UI.
- **Navigation:** one `<nav aria-label="Primary">`, a floating glass capsule (Home, Posts): fixed at the bottom centre on phones, at the top centre from 640px. Each tab is an icon with a label (icon beside the label on desktop), 44px or taller (desktop tabs are 44px, so the pill is 52px, to meet the 44px target rule). A selection bubble slides under the active tab on the spring. The capsule uses a 45% surface fill with a 7px blur in every surface style, and goes solid under reduced transparency or more contrast. `body` reserves its height on phones so it never covers content. A static scroll-edge fade (6px blur plus a paper gradient, 110px at the bottom on phones; from 640px, 96px at the top: near-opaque paper through the 64px header row, then fading out, and in the glass style it keeps the paper tint there because blur alone does not make the lockup and menu legible, z-index 35, never takes clicks) softens content under the capsule; it goes solid under reduced transparency or more contrast. From 640px the header is sticky (z-index 38) and borderless in every surface style, with no glass band; on phones it keeps its hairline and, in the glass style, its glass band.

## Motion
Motion explains a change: a number updated, a view opened, a control moved. It is never decoration. Only the list below is allowed; anything else needs adding here first.

Shared rules: durations are 120ms (press), 200ms (hover), 300ms (numbers), 420ms (view transitions), 600ms (chart draw-in); the style switcher's zoom is the one 500ms exception. Curves: `--ease-out: cubic-bezier(.22,1,.36,1)` for most things; `--spring` (a damped `linear()` spring, zeta 0.7, about 4.5% overshoot: `linear(0, 0.062, 0.204, 0.376, 0.548, 0.699, 0.821, 0.913, 0.976, 1.016, 1.037, 1.045, 1.045, 1.04, 1.032, 1.024, 1.017, 1.011, 1.006, 1.002, 1, 0.999, 0.998, 0.998, 0.998, 0.998, 1)`) for things that move into place, such as the pill, digits and the chart end dot. Never linear easing, except shimmer, progress, and the style switcher's hold shrink (it reads as progress). Animate only `transform`, `opacity` and `filter`. Everything listed turns off (or becomes an instant change or crossfade) under `prefers-reduced-motion: reduce`.

| Motion | Spec |
|---|---|
| Rolling numbers | On data refresh, only digits that changed roll vertically like an odometer (each digit is a 0–9 column translated by −n em), 300ms `--ease-out`, top and bottom edges masked. NumberFlow-style. Not on first render. |
| Staggered entrance | On first load of a screen only (the container gets `data-staggered` once the entrance has played, so rows that arrive by polling never animate): blocks fade and rise 8px from `blur(4px)` to sharp, 40ms apart. Never on refresh. |
| Segmented control | Pill slides on a spring; hold 180ms or move 6px to lift it (scale 1.14) and drag it 1:1, then it springs to the nearest enabled option. See Components. |
| Nav pill | Bubble slides on `--spring` 420ms; hold 180ms or move 6px lifts it (scale 1.14) and it follows the pointer; release navigates to the nearest tab; press scale .98 (120ms). Exception: the bubble's width also eases, because scaling would distort its rounded ends. The lifted fill and shadow fade in by opacity (200ms `--ease-out`). Instant under reduced motion (no scale). |
| Nav pill shrink (phones) | Scrolling down past 80px hides the labels and shrinks the pill: the tabs go to 44px tall and 64px wide, and the pill drops 6px (320ms ease-out). There is no scale, so touch targets stay 44px or taller. The tab height, min-width and padding change is the allowed exception to the transform/opacity-only rule. It returns on scroll up, near the top, or on focus. Reduced motion: an instant change. |
| Chart draw-in | On the first render of a chart and on window or view change (not on data refresh): the line draws left to right (600ms ease-out; ECharts `animation: true`, 600ms, `cubicOut`), and nothing else animates: no end dot pop, no area fade (the post chart has no area). Gap bands and dotted bridges appear with the draw. Updates take 0ms. |
| Shared-element view transition | Home hero or a posts-list row → Post detail (and back) via the View Transitions API (`document.startViewTransition`, the router's view-transition option). Morph only 3 elements that exist on both screens: thumbnail (`view-transition-name: th-<id>`), title (`tt-<id>`), views number (`vv-<id>`, into the Stats tile). The rest crossfades (60% of duration) and detail content rises 10px, staggered 80ms. 420ms ease-out. Back reverses. Names must be unique on the page. Reduced motion: crossfade only. Without browser support: no animation. |
| Nav pill and view transitions | `pill-nav` (on `.pill-glass`) names the nav chrome only to keep it out of the root crossfade; it has no morph (old hidden, new and group not animated), and the uniqueness and count tests exclude it. It must stay on `.pill-glass`: on an ancestor it would break the backdrop blur. During the transition the pill has no live backdrop, which is accepted. |
| Press and hover feedback | Buttons, and links that are whole rows or tiles (posts-list rows), scale to .97 on `:active` (120ms ease-out). Hover lift (one shadow step in depth mode) applies only to tiles that are entirely a link; there are none today, so it is not built. Under reduced motion the press scale is off. |
| Spotlight | As specified in Surface styles (lerp 0.2/frame, fade 0.2 in / 0.07 out). |
| Style switcher | Hold shrink .965 (450ms linear, the one linear exception: it reads as progress; off under reduced motion, only the instant dim remains), zoom-out to gallery and back (500ms ease-out). Hint: 300ms fade and rise, auto-hides after 8s (pauses on hover or focus). Gallery: static mini Home tiles in each style. |
| Bottom sheet | The `BottomSheet` rises 16px while fading in, 300ms `--ease-out`. Under reduced motion it is a 120ms opacity fade only. |
| Gap hint | Appears with the existing 200ms fade; it does not slide. |
| Tooltip | Hover delay 400ms, then a 200ms fade and 4px rise from scale .97. |
| Home chart hover box | Uses the Tooltip's 200ms fade only; no rise, no slide, and it follows the pointer by position, not by animation. |
| Skeleton shimmer | 1.3s linear loop while loading. |
| Live ring | Expanding ring, 1.6s ease-out loop (replaces the old pulse). |

## Never do
No gradient on text, numbers, buttons, status, charts or panels. The only allowed gradients are the glass style's ink-to-teal fallback backdrop and the spotlight glow, as specified in Surface styles. No emoji as icons. No row of identical stat cards. No centred hero. No second signal colour in the UI (the glass thumbnail backdrop is content, not UI; the logo's `--mark-drop` is a brand mark, not UI). No shadows except the surface-style recipes. No glass on glass (the desktop header has no glass band, so the nav pill never stacks on it), and no glass behind body text without the contrast check. No colour-only status. No cards inside cards. No icon chips or duotone icons. No motion outside the Motion table. No hover-only information (the spotlight is decoration; nothing depends on it). No lorem ipsum.

## Charts (ECharts, canvas)
Approved look: `docs/superpowers/specs/assets/2026-12-09-views-over-time/` (screenshots and `demo-v3.html`; see its README for where the built design differs from the demo). Spec: `docs/superpowers/specs/2026-12-09-views-over-time-pace-gaps-design.md`.

Colours come from CSS variables so dark mode follows `prefers-color-scheme`. Series colours: signal teal (this post, and the non-follower series), `--series-follower` periwinkle, and `--ink-3` for the "Your usual" reference line. Validated with the dataviz validator (`validate_palette.js`, surface `#FFFFFF` light and `#141B29` dark, `--pairs all`). The output is pasted as it came; the failures are not hidden:
| Token | Light | Dark | Use |
|---|---|---|---|
| `--series-follower` | #6D83D9 | #A5B4FC | estimated follower views (secondary series, deliberately quieter) |
| `--series-nonfollower` | `var(--signal)` (#0A8478) | `var(--signal)` (#2DD4BF) | this post, and estimated non-follower views (the "look here" series) |
| `--ink-3` | #636D82 | #8390A5 | "Your usual" line (dashed), guide line, axis labels |

Validator, light (`#0A8478,#6D83D9,#636D82`, `--mode light --surface "#FFFFFF" --pairs all`):
```
[PASS] Lightness band         all 3 inside L 0.43–0.78
[FAIL] Chroma floor           below floor (reads gray): [["#0A8478",0.096],["#636D82",0.035]]
[FAIL] CVD separation         worst all-pairs #636D82↔#0A8478 ΔE 2.9 (deutan) · tritan 7.2
[FAIL] Normal-vision floor    worst all-pairs #636D82↔#0A8478 ΔE 9.9 (normal) — below 15, hard to tell apart even with full color vision
[PASS] Contrast vs surface    all 3 >= 3:1
```
Validator, dark (`#2DD4BF,#A5B4FC,#8390A5`, `--mode dark --surface "#141B29" --pairs all`):
```
[FAIL] Lightness band         outside band: [["#2DD4BF",0.785],["#A5B4FC",0.785]]
[FAIL] Chroma floor           below floor (reads gray): [["#8390A5",0.035]]
[PASS] CVD separation         worst all-pairs #A5B4FC↔#2DD4BF ΔE 9.2 (deutan) · tritan 9.0
[PASS] Normal-vision floor    worst all-pairs #8390A5↔#A5B4FC ΔE 15.3 (normal)
[PASS] Contrast vs surface    all 3 >= 3:1
```
The two data series on their own (the Follower vs Non-follower view, where the usual line is not drawn): light `#0A8478,#6D83D9` passes CVD (ΔE 14.2 deutan), normal vision (ΔE 17.9) and contrast, and fails only the chroma floor (`#0A8478` C 0.096, just under 0.10). Dark `#2DD4BF,#A5B4FC` passes CVD (ΔE 9.2), normal vision (ΔE 17.3), chroma and contrast, and fails only the lightness band (both L 0.785, just above 0.70).

How to read the failures: the three-colour run is never one chart's legend, because "Your usual" (`--ink-3`) appears only on the All view, where it is the only other line. The weak pair is light-mode teal vs `--ink-3` (CVD ΔE 2.9, normal ΔE 9.9). It is allowed to stand only because it has secondary encoding: the usual line is dashed (`6 5`) and 2px against a solid 3px line, and both lines are named in the legend. `--ink-3` is a neutral on purpose, so its chroma fail is expected. Open item: a darker usual grey in light mode (see the plan's "Later" list).

**Post chart, "Views over time"** (`src/web/charts/viewsOption.ts`, `src/web/components/charts/ViewsChart.tsx`). Two views, chosen by chips: **All** (default) and **Follower vs Non-follower**. No area fills, no dots (a dot only where a run has a single capture, 6px), and no smoothing: straight segments, every plotted point is a real captured value.
- Lines: "This post" is 3px `--signal` with round caps and joins. "Your usual" is 2px `--ink-3`, dashed `6 5`, covering the whole window and drawn only with 3+ earlier posts. The Follower vs Non-follower view draws non-followers 3px `--signal` and followers 3px `--series-follower`, with no usual line. Stretches that end on a projected capture are dashed `6 4` in that view.
- Axes: Y has hairline `--line` gridlines at 0, a middle value and the top, with compact 12px `--ink-3` labels (the top label is blank); no Y axis line. Y max is 1.12 × the largest value on screen, including the usual line. X labels (12px `--ink-3`) sit at the window's ticks. Fixed plot margins: left 40, right 12, top 10, bottom 26 (compact: 34, 10, 8, 24), shared with the drag overlay.
- Windows and resampling (one point per step, on the capture grid; the newest capture is always added, and so are the real captures either side of a gap):

| Window | Unlocks at | One point per | Points |
|---|---|---|---|
| `15m` | 0 | 1 min | 15 |
| `1h` | 15 min | 3 min | 20 |
| `6h` | 1 h | 15 min | 24 |
| `12h` | 6 h | 30 min | 24 |
| `48h` | 12 h | 2 h | 24 |

  The default is the smallest window that holds the post's age. Follower vs Non-follower is available for 15m and 1h only (a longer window falls back to 1h). Capture stops at 48 h, so nothing is charted past it.
- Drag: press and drag anywhere on the plot (pointer capture, `touch-action: pan-y` so the page still scrolls); it snaps to the nearest plotted capture with a 1px `--ink-3` guide line and a knob on each line (follower knob `--series-follower`, all-views knob `--ink-3`, this-post knob `--signal`). Arrow keys on the focused plot step through points, Esc clears. Lifting the finger clears the readout on touch, leaving clears it with a mouse. The readout slot is in Components.
- Gaps: see "Gap band and hint" in Components. The band is an ECharts `markArea` with a canvas stripe pattern; the dotted bridge is a 2px `2 4` series in the series colour.
- Legend (13px `--ink-2`, under the chart): "This post", "Your usual" (dashed swatch, only when the curve exists), and on the split view "Non-followers", "Followers" and, only when a projected stretch is on screen, "Projected" (dashed `--ink-3` swatch). The (i) sheet has the definitions and a "Show as table" disclosure (age, views, ~followers, ~non-followers); there is no visible "Show as table" link.
- Estimates: every follower or non-follower number is `~` plus a whole number, `<1` between 0 and 1, `0` at exactly 0. Views are exact and never carry `~`.
- Pace and the usual curve are computed on the server: the usual curve is the median cumulative views of the last 10 earlier posts at each age up to 48 h; pace is views in the latest stretch (15 min under 1 h old, 1 h up to 12 h, 6 h after) over the median of earlier posts for the same stretch.

**Home chart:** the same component in compact mode (200px high, All view only, window picked from the post's age, 64px readout slot, no chips or switch). Gap band and bridge show, the hint does not.

**Other charts:** the "Most similar post" and Home follower sparklines use the same line style: straight segments, 2px, round joins, about 30 resampled real points, an end dot only where one exists today. Every chart keeps an `aria-label` summary, and the post chart's table lives in the (i) sheet.

**Removed with this feature:** the 12-point stage chart with 5px dots and 28% / 20% area fills, the measured vs projected split marks (projected band, hollow dots, Meta update ticks, split-source badges and the Home footnote; projected stretches are now only dashed lines), and the first-hour SVG chart on Home. Minutes flagged as lower quality are still listed in the Capture gaps list.
