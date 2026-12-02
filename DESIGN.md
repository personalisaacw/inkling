# Design system: Gram Dash

Direction: a quiet instrument panel. Rose-neutral paper (neutrals share the accent's hue at very low strength), near-black ink, **one accent (flat Instagram magenta)** used only for "live / look here" and the single primary action. Numbers are the heroes: large, tabular, tightly set. Hierarchy comes from size and weight, not boxes. No decoration without a job.

References (proposed, none supplied): Linear's restraint in lists, Apple Stocks / Health single-number summaries, Plausible Analytics' density.

## Colour (CSS custom properties; light | dark via prefers-color-scheme)
| Token | Light | Dark | Use |
|---|---|---|---|
| `--color-paper` | #fbf7f9 | #121111 | page background |
| `--color-surface` | #ffffff | #1b1819 | panels |
| `--color-ink` | #1c191a | #f4edf0 | primary text |
| `--color-ink-2` | #585254 | #b6acb0 | secondary text |
| `--color-ink-3` | #6c6266 | #91858a | labels (>= 4.5:1 on paper) |
| `--color-line` | #e9e0e4 | #2c282a | hairlines |
| `--color-accent` | #c13584 | #f06ba8 | the one accent, a single flat magenta (never a gradient): live, primary action, sparkline |
| `--color-accent-soft` | #fbeaf3 | #2a1420 | accent tint background |
| `--color-good` | #15803d | #4ade80 | healthy / complete |
| `--color-warn` | #a16207 | #facc15 | gaps / tracking |
| `--color-bad` | #b91c1c | #f87171 | error |

Status colours are reserved for status and always paired with a text label.

Rule: if the accent hue changes, the neutrals (paper, surface, ink, line, band) move with it, keeping the same lightness and strength.

## Type
System UI stack, no webfont (offline PWA, no layout shift). Numbers use `tabular-nums`.
Scale (rem): 0.75 label (uppercase, tracking .06em) / 0.875 small / 1 body / 1.25 title / 2 metric / 3.25 hero metric. Weights 400, 500, 650. Line-height 1.45 text, 1.05 metrics.

## Spacing and shape
4px base: 4, 8, 12, 16, 24, 32, 48. Gutter 16 mobile / 32 desktop. Max width 72rem. Radius 8 (controls, thumbnails), 12 (panels). No shadows; separation by hairline and surface tone. Touch targets >= 44px.

## Components
- `MetricCard`: label, value (compact; exact in title), optional hint. Used as groups divided by hairlines, never a grid of boxed tiles.
- `StatusBadge`: dot + text; quality (ok, baseline_missing, no_account_data, gap, overlap) and health (ok, error, demo).
- `EmptyState`: title + one explanatory sentence + optional action.
- `Sparkline`: inline SVG, 2px accent line, end-point marker, no axes.
- Stats band: the single permitted dark surface, used for the post metrics. Tokens `--color-band` (#1c191a | #252123), `--color-band-ink` (#f4edf0), `--color-band-ink-2` (#b6acb0), `--color-band-line` (#352f31 | #3b3638), `--color-band-good` (#4ade80), `--color-band-bad` (#f87171). The ink and good/bad values are the same in light and dark. No other dark surface in light mode.
- Stats band layout: one row per metric below `lg` (label left, percent vs your last 5 posts, then the number; the label truncates, the number never shrinks or overlaps the percent), one row of equal columns from `lg` (number, label, percent). Percents always carry an arrow and screen-reader text. One number size for the whole band.
- Metric grid (Analytical view): a single hairline-divided panel, 2 columns on phone and tablet, 4 from `lg`. Each cell: label, percent, number, "avg of last N", this post's trend line, then one bar per earlier post with this post last (accent) and a dashed average line. A cell with no earlier posts shows "No earlier posts to compare" and no bars.
- View toggle: one 44px icon button at the top right of the post header that switches Simple (band) and Analytical (grid); `aria-pressed`, remembered in local storage.
- Range switch: segmented control "Last 5 posts / Last 15 posts" above the grid; 44px targets, active segment is the ink fill. Remembered in local storage.
- Staged chart: one panel with a title, a legend row and the "Time window" switch (15m, 1h, 12h, 60h; stages not reached yet are disabled). Below `sm` the legend and the switch sit on two rows so the header height does not change between stages. "Show as table" sits directly under the time axis.

## Motion
One pulse on the live dot (off under prefers-reduced-motion). Nothing else.

## Never do
No gradient anywhere (the accent is one flat magenta). No gradient text. No emoji as icons. No row of identical stat cards. No centred hero. No second accent colour. No shadows for elevation. No colour-only status. No cards inside cards. No lorem ipsum.

## Charts (ECharts, canvas)
Colours come from CSS variables so dark mode follows `prefers-color-scheme`. Two series tokens, validated with the dataviz validator (CVD and normal-vision pass). Exception to the 3:1 rule: `--series-follower` is about 2.6:1 on white, because it is the secondary series and is always named in the legend; `--series-nonfollower` keeps 3:1:
| Token | Light | Dark | Use |
|---|---|---|---|
| `--series-follower` | #d98abb | #8e4a6e | estimated follower views (secondary series, deliberately lighter) |
| `--series-nonfollower` | #c13584 (= accent) | #f06ba8 (= accent) | estimated non-follower views (the "look here" series) |
The post chart never draws more than about 12 points (15 on the first stage), joined by straight lines (no smoothing) with a 5px dot on each point, 2px line, 28% (follower) and 20% (non-follower, all views) area fills, no vertical axis, time labels only at the stage ticks. The step between points grows with the window; a step still in progress is scaled to a full step and drawn dotted:
| Stage | Window | One point per | Shows |
|---|---|---|---|
| `15m` | first 15 min | 1 min | follower vs non-follower (est.) |
| `1h` | first hour | 5 min | follower vs non-follower (est.) |
| `12h` | first 12 h | 1 h | all views (main colour) |
| `60h` | first 60 h | 6 h | all views (main colour) |
Minutes flagged as lower quality are listed in the tooltip's "Data:" line and the Capture gaps list. Other charts (the Most similar post sparkline): hairline gridlines. A legend names every series and flag; every chart has a "Show as table" alternative where space allows.
