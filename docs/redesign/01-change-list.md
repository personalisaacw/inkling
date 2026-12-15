# Redesign: change list (confirmed 2026-12-04)

Source decisions:
- DESIGN.md (surface styles, bento, motion, components). This is the uncommitted rewrite from earlier.
- `docs/brand/08-name-decision.md`: name Inkling.
- `docs/brand/14-mark-system.html`: mark N13, "now" line, size tiers.
- `docs/brand/18-colour-directions.html`, direction B: ink and teal, for now. Colour will be revisited.

## Keep (each becomes a regression test that must stay green)
- All data, API calls, routes and URLs. Polling and refresh behaviour.
- Every accessible name and role the e2e suite relies on:
  - regions: "Views chart", "Stats", "Metrics compared", "Most similar post", "Top comments"
  - `role=group` "Time window" with `aria-pressed` stage buttons
  - "Analytical view" and "Last 15 posts" with `aria-pressed`
  - "Simulate new post", "Open post", "Refresh"
  - the `^Live` heading and "Demo data"
- The DOM nesting the e2e suite counts (`main ul > li`, `stats > div`, `grid > div > div`).
- No horizontal overflow at 390px. A stable header height when the chart stage changes.
- Honesty rules: "Estimated" labels, visible gaps, specific error copy.
- Dark mode follows the system setting. Reduced motion is respected.
- The `gd.post.*` storage keys. Renaming them would reset users' saved views; that's for later, not this change.

## Change
- **Name:** "Gram Dash" becomes "Inkling" in the header, `<title>`, Apple web-app title and the PWA manifest (`name`, `short_name`, description).
- **Icons:** the favicon, the 192, 512 and maskable icons and the apple-touch icon come from the N13 mark (`docs/brand/mark/`), recoloured ink and teal. Update `theme-color` and `background_color`.
- **Palette:** magenta tokens become direction B.
  - Light: paper `#F5F7FA`, surface `#FFFFFF`, ink `#131A2A`, ink-2 `#4A5468`, ink-3 `#636D82`, line `#E2E7EE`, signal `#0A8478`, signal-soft `#DDF3F0`, signal-text `#08675E`, follower series `#828DA2`.
  - Dark: paper `#0B101B`, surface `#141B29`, ink `#EEF2F8`, ink-2 `#AAB4C5`, ink-3 `#8390A5`, line `#253046`, signal `#2DD4BF`, signal-soft `#0E2F2E`, signal-text `#5EEAD4`, follower series `#6E7B94`.
  - "Healthy" uses ink-2, so it's quiet when fine. Warn `#B45309` / `#FBBF24`, bad `#B91C1C` / `#F87171`.
  - The token test is rewritten to pin the new values.
- **Type:** metrics weight 700, tracking −0.045em, tabular figures. A 16px radius for tiles.
- **Header:** the N13 mark plus the "Inkling" wordmark.
- **Home:** a bento layout.
  - The hero tile is the live or latest post. It shows the big views number, a "× your usual" signal chip and the first-hour mini chart: non-followers in teal, followers in slate, a dashed "your usual" line, and the "now" line with the drop.
  - Supporting tiles: non-follower share, capture health, followers with a sparkline, the audience split.
- **Post detail:** restyled on the new tokens and surfaces. The stats band becomes a surface tile instead of the black band; it keeps the "Stats" region and its nesting. Chart colours come from the new tokens.
- **Posts list:** restyled rows, and the ×-usual figure shown in teal when a post is above its usual.
- **DESIGN.md colour section:** rewritten for ink and teal. The brand section is added: the mark, tiers and lockup.

## Add
- **Surface styles** (DESIGN.md): soft depth (the default), frosted glass (an ambient backdrop from the latest post's thumbnail) and spotlight (shared proximity light, lerp 0.2). Stored in `localStorage gd-surface`. Reduced Transparency or Increased Contrast makes glass solid.
- **Style switcher:** long-press the background (450ms hold, cancelled by an 8px move). The page zooms out to a gallery of three live previews; tap one to apply it. A "Style…" menu item is the accessible route. A one-time hint.
- **Components:**
  - `SegmentedControl` with hold-and-slide, used for the time window and "Compare with". It keeps the `role=group` buttons with `aria-pressed`.
  - Tooltip, to replace the native `title` on metrics.
  - Skeleton loaders, to replace the "Loading…" text.
  - The live ring indicator.
  - 16px line icons beside metric labels.
- **Motion:**
  - rolling numbers
  - staggered entrance
  - chart draw-in (ECharts animation on, respecting reduced motion)
  - shared-element view transitions from a list or home thumbnail into post detail
  - press and hover feedback
  - easing tokens `--ease-out` and `--spring`
- **Tests:**
  - new tokens
  - surface persistence and the switcher (unit and e2e)
  - the segmented control's keyboard and pointer behaviour
  - reduced-motion and reduced-transparency fallbacks
  - an e2e check that the name and icons are Inkling

## Remove
- The magenta palette, the old warm-grey stale hexes and the orange bar-chart favicon. No code depends on them except the token test, which is rewritten.
- The dark stats band. Its `aria-label="Stats"` and nesting move to the new tile.
- The `live-pulse` keyframe, replaced by the live ring.

## Proposed build order (each phase ships green on its own)
1. **Foundation:** tokens, type, the name, icons, header mark, and DESIGN.md colour and brand. Rewrite the token test.
2. **Components:** SegmentedControl, Tooltip, Skeleton, live ring, icons.
3. **Home bento:** with the signal chip and the first-hour mini chart. Posts list restyle.
4. **Post detail restyle.**
5. **Surface styles and the switcher.**
6. **Motion:** rolling numbers, stagger, draw-in, view transitions, press feedback.

## Decisions on the open questions (confirmed 2026-12-04)
1. "× your usual" = this post's views divided by the average of the last 15 posts' views at the same minute after posting.
2. The shared-element transition into post detail runs from both home and the posts list.
