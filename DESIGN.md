# Design system: Gram Dash

Direction: a quiet instrument panel. Warm-neutral paper, near-black ink, **one accent (flat Instagram magenta)** used only for "live / look here" and the single primary action. Numbers are the heroes: large, tabular, tightly set. Hierarchy comes from size and weight, not boxes. No decoration without a job.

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
| `--color-accent` | #c13584 | #f06ba8 | the one accent, a single flat magenta (never a gradient): live, primary action, sparkline |
| `--color-accent-soft` | #fbeaf3 | #2a1420 | accent tint background |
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
- Stats band: the single permitted dark surface, used for the post metrics. Tokens `--color-band` (#1c1917 | #24221f), `--color-band-ink` (#f2efea), `--color-band-ink-2` (#b4aea6), `--color-band-line` (#34302c | #3a3733), `--color-band-good` (#4ade80), `--color-band-bad` (#f87171). The ink and good/bad values are the same in light and dark. No other dark surface in light mode.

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
Total views line uses `--ink`; single-series bars use `--ink-3`. Areas are 28% fills with a 2px line; bars max 24px with a 4px rounded top; hairline gridlines. Minutes flagged as lower quality are shaded: 45-degree hatch = missed capture, 135-degree hatch = another post went live, solid grey = no account data / no baseline. A legend names every series and flag; every chart has a "Show as table" alternative where space allows.
