# Design system: Gram Dash

Direction: a quiet instrument panel. Warm-neutral paper, near-black ink, **one accent (signal orange)** used only for "live / look here" and the single primary action. Numbers are the heroes: large, tabular, tightly set. Hierarchy comes from size and weight, not boxes. No decoration without a job.

References (proposed, none supplied): Linear's restraint in lists, Apple Stocks / Health single-number summaries, Plausible Analytics' density.

## Colour (CSS custom properties; light | dark via prefers-color-scheme)
| Token | Light | Dark | Use |
|---|---|---|---|
| `--color-paper` | #faf8f5 | #121110 | page background |
| `--color-surface` | #ffffff | #1a1917 | panels |
| `--color-ink` | #1c1917 | #f2efea | primary text |
| `--color-ink-2` | #57534e | #b4aea6 | secondary text |
| `--color-ink-3` | #6b645d | #8f887f | labels (>= 4.5:1 on paper) |
| `--color-line` | #e7e2da | #2b2926 | hairlines |
| `--color-accent` | #c2410c | #fb923c | the one accent: live, primary action, sparkline |
| `--color-accent-soft` | #fdeee3 | #2a1a10 | accent tint background |
| `--color-good` | #15803d | #4ade80 | healthy / complete |
| `--color-warn` | #a16207 | #facc15 | gaps / tracking |
| `--color-bad` | #b91c1c | #f87171 | error |

Status colours are reserved for status and always paired with a text label.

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

## Motion
One pulse on the live dot (off under prefers-reduced-motion). Nothing else.

## Never do
No gradient text. No emoji as icons. No row of identical stat cards. No centred hero. No second accent colour. No shadows for elevation. No colour-only status. No cards inside cards. No lorem ipsum.

## Charts (ECharts, canvas)
Colours come from CSS variables so dark mode follows `prefers-color-scheme`. Two series tokens, validated with the dataviz validator (CVD and normal-vision pass, 3:1 on the panel surface):
| Token | Light | Dark | Use |
|---|---|---|---|
| `--series-follower` | #2a78d6 | #3987e5 | estimated follower views |
| `--series-nonfollower` | #c2410c (= accent) | #d95926 | estimated non-follower views (the "look here" series) |
Total views line uses `--ink`; single-series bars use `--ink-3`. Areas are 28% fills with a 2px line; bars max 24px with a 4px rounded top; hairline gridlines. Minutes flagged as lower quality are shaded: 45-degree hatch = missed capture, 135-degree hatch = another post went live, solid grey = no account data / no baseline. A legend names every series and flag; every chart has a "Show as table" alternative where space allows.
