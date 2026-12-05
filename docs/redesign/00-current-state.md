# Redesign: current-state note

Date: 2026-12-04. The app as it is on `main` (c72f67f), before the Inkling redesign. The "before" screenshots are in `docs/redesign/before/`: home (normal and live), posts and post detail, at desktop 1440 and mobile 390, light and dark.

## What exists today
- **Stack:** Vite, React 19, TanStack Router and Query, ECharts, Tailwind v4 (`@tailwindcss/vite`), and a PWA through vite-plugin-pwa.
- **Styling:** Tailwind utilities on tokens.
  - Raw CSS variables are in `src/web/styles.css:4-27`, with a dark override at `:29-47`.
  - `@theme` maps them at `:49-74`.
  - Dark mode follows the system setting only.
  - No hex values are hard-coded in components. Stale hexes remain in `index.html:6-7`, `vite.config.ts:21-22` and `public/icons/favicon.svg`.
- **Palette:** magenta accent `#c13584` / `#f06ba8`, warm-pink neutrals, follower series `#d98abb`, a dark "band" for the post stats.
- **Name:**
  - "Gram Dash" appears in `root.tsx:11` (a text-only wordmark), `index.html:10,13` and `vite.config.ts:15-16`.
  - The icons are a bar-chart glyph in orange (`public/icons/*`).
  - Local-storage keys use a `gd.` prefix (`postView.ts:73-74`).
- **Screens:**
  - **Shell** (`root.tsx`): the wordmark and top navigation (Home, Posts) with an accent underline.
  - **Home** (`routes/index.tsx`):
    - a health strip
    - Refresh
    - one Live or Latest-post panel: a hero Views number, a two-up row of metrics, a gaps line and "Open post →"
    - an account side column: followers with a sparkline, and the audience split bar
    - a 3fr/2fr grid, not a bento
  - **Posts** (`posts.tsx`): a list of rows (thumbnail, caption, views, reach, status, gaps).
  - **Post detail** (`PostPage.tsx`):
    - the header, with a single "Analytical view" icon toggle
    - the dark stats band, or a metric grid with "Compare with"
    - the staged views chart (15m, 1h, 12h, 60h) and the Traction panel
    - most similar post and top comments
    - capture gaps
- **Components:** Button, MetricCard (weight 600), StatusBadge, Sparkline, EmptyState, QueryError, RefreshButton, Thumb, and the post/* and charts/* sets. Chart colours come from CSS variables (`charts/theme.ts:15-28`).
- **Motion:** only a `live-pulse` keyframe. There are no transitions, ECharts animation is off, and loading shows plain text ("Loading…").

## What's wrong or missing (against the approved design work)
- The name, logo and icons aren't Inkling.
- The palette is magenta, not ink and teal.
- None of DESIGN.md's new rules are built yet:
  - surface styles (soft depth, glass, spotlight) and the long-press switcher
  - the bento home
  - 700-weight tight numerals and the 16px radius
  - icons, tooltip, skeleton, live ring, the sliding segmented control
  - the whole motion table
- Home doesn't show the core comparison ("× your usual") or a chart. The answer to "is it taking off?" is a bare number.

## What depends on it
- `tests/web/tokens.test.ts` asserts every current hex value in `styles.css` exactly, so any palette change breaks it.
- `tests/e2e/demo.spec.ts` depends on:
  - copy: "Demo data", "Simulate new post", the `^Live` heading, "Open post", "Refresh"
  - regions: "Views chart", "Stats", "Metrics compared", "Most similar post", "Top comments"
  - controls: `role=group` "Time window" with `aria-pressed` stage buttons, "Analytical view" and "Last 15 posts" with `aria-pressed`
  - DOM nesting: `main ul > li`, `stats > div`, `grid > div > div`
  - layout: no horizontal overflow; the header height stays stable across stage changes
- `tests/web/postView.test.ts` asserts the `gd.post.*` storage keys.
- The ECharts theme reads the raw variable names (`--surface`, `--series-*` and so on).

## Current test coverage
- Unit tests cover logic: postView, chartStages, quality, refresh, apiResponse and the shared metrics.
- The token test pins the palette.
- The e2e suite covers the screens' content and roles, but not visuals.
- Nothing covers surfaces, motion or the logo. The plan must add those.
