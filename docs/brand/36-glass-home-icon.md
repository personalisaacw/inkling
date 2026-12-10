# 36. Glass home-screen icon

iOS shows a web shortcut's icon flat, so Safari and Settings look glossier than ours. This note sets out the look we would paint into the apple-touch icon, and three strengths to choose from. Images: [previews README](previews/README.md#glass-home-screen-icon-three-strengths) (`l5-glass-00` to `03`). **Review the images yourself before choosing.**

## The recipe (six parts)
1. **Tile lit from above:** a soft light-to-dark vertical gradient.
2. **Crisp rim light:** a thin, bright edge on the drop, strongest on the upper-left and fading by the middle, with a faint echo along the bottom. The main cue. (soft strengths; crisp differs, see Decision)
3. **Glass body:** each shape a little lighter at the top than at the bottom.
4. **Soft contact shadow:** small, close and chromatic (deep teal), never a large drop shadow.
5. **Tile-edge light:** a faint white band at the top of the tile. No stroke at the edge, because the iOS mask would clip it. (soft strengths; crisp differs, see Decision)
6. **Live tilt:** not possible for a web shortcut, so we bake one still at the default light angle.

Sources: [Apple HIG, App icons](https://developer.apple.com/design/human-interface-guidelines/app-icons), [WWDC25 session 220](https://developer.apple.com/videos/play/wwdc2025/220/), [Icon Composer](https://developer.apple.com/icon-composer/).

## Strengths (values are on the 64-unit grid)
| | Subtle | Medium | Strong |
|---|---|---|---|
| Tile top to bottom | #FBFCFD to #EBEFF4 | #FFFFFF to #E4E9F0 | #FFFFFF to #DCE2EB |
| Top band opacity | 0.35 | 0.50 | 0.65 |
| Drop top / bottom | #5EE6D3 / #1FBFA9 | #7BEBDC / #17B29D | #9AF0E4 / #11A38F |
| Rim width / opacity | 0.9 / 0.55 | 1.1 / 0.75 | 1.3 / 0.90 |
| Shadow down / blur / opacity | 1.2 / 1.0 / 0.18 | 1.5 / 1.4 / 0.26 | 1.8 / 1.8 / 0.34 |

The numbers live in `GLASS` in `scripts/brand/pure.ts`. The sheet is produced by `npx tsx scripts/brand/glass-compare.ts`. The mark stays at 66% of the tile.

## What to look for
- Does the drop or the line read worse than the flat icon at 60 pt?
- Is the rim a crisp edge, with no gloss half-moon, glow or bevel?
- Does it sit comfortably beside the compass and gear style references?

## Decision
The user picked **medium**, with one change: the light should look like iOS 27's. In iOS 27 icons the light is a thin, bright, sharp line hugging the edge of each shape, brightest on the top and bottom edges and fading out on the sides, not a soft glow. Shadows are tight and barely blurred, and some shapes carry a thin darker edge line (iOS 27 fixed the highlight, centred it on tops and bottoms, made speculars brighter and darkened the glass edge).

This is the new `crisp` entry in `GLASS` (panel `l5-glass-04`): same tile, band and gradients as medium; a 0.55-unit white hairline on the drop's top and bottom edges with no blur; a 0.35-unit deep-teal edge under it; a hairline on the line's top (0.55) and bottom (0.3) edges; shadows at dy 0.6 / blur 0.35; and a white hairline inset 0.9 unit from the tile edge, so the iOS corner mask cannot clip it. The subtle, medium and strong entries are unchanged for the record.

Decision (2026-12-10): crisp — the user picked medium, then asked for iOS 27-style thin, bright top-and-bottom edge light; approved crisp.
