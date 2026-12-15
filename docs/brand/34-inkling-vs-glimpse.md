# Inkling vs Glimpse across the app

Owner's pick (2026-12-08): **Glimpse with SL4 Narrow glance** (round 4, sheet `33`). Compared with **Inkling's N13** (ships today) across real screens and brand surfaces. Sheet: `35-inkling-vs-glimpse.html`, previews: `previews/compare-*.png`, real screenshots: `previews/app/`.

## How it was made

- **In-app screens** are real screenshots of the demo app (`npm run demo:ci`) at 390 px, plus one desktop at 1440 px. For Glimpse, the header mark and name were swapped in the page before the screenshot; nothing in `src/` changed.
- **Brand surfaces** (home screen, tab, link preview, launch screen, sign-in, lockups) are drawn the way `scripts/brand/pure.ts` draws them: a paper tile at 66% inset for the icon, and the dark 1200×630 preview card.
- **Colour held constant:** Glimpse's cone uses the current logo teal, so only the name and the shape differ. Glimpse's own colours are a later round.
- Glimpse geometry: `mark/glimpse-sl4.js`, the same grid and size tiers as `mark/mark.js`.

## What it shows

1. **Shape in a square.** SL4 is long and flat, about 4:1, so on the app icon and the launch screen it fills the width but leaves the top and bottom empty. N13 fills the square more evenly. If Glimpse goes ahead, the next round should try a taller SL4 (wider cone angle, or a bigger eye point) for square uses.
2. **Small sizes.** At 16 px (the browser tab) SL4 reads as a dot and a wedge, a little like an arrow. N13 at 16 px reads as a small rising line. Both survive; neither is very distinctive at that size.
3. **Fit with the app.** The home screen already uses an eye icon for Views, and the product is about looking at early numbers, so "Glimpse" and a sightline sit naturally next to that UI. Inkling's line-and-drop echoes the chart instead.
4. **In the header** both lockups read cleanly. Glimpse's wedge points into the name, which leads the eye to the word.
5. **Name in a sentence.** "Check Glimpse" describes the action (a quick look). "Check Inkling" describes the feeling (a hunch). The tagline works with both.

## Still open

- Glimpse clash check: meetglimpse.com (a trend tool) is flagged in `26`. It needs a proper trademark and app-store search before committing.
- Glimpse colour round.
- The iPhone home-screen test in all four appearances (from `22`), for whichever mark wins.
