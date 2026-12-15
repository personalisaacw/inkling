# Logo drop colour and sharper app icons (short design)

Date: 2026-12-07. Size: small change (modify, touches UI). Approved in chat.

## Intent
The teal drop in the Inkling mark looks noticeably darker in light mode than in dark mode, and the home-screen icon looks soft on newer iPhones. The user likes the bright dark-mode teal and wants the light-mode logo to read the same.

## Current state
- The mark's drop uses the UI token `--signal`: light `#0A8478` (OKLCH L 55%), dark `#2DD4BF` (L 78.5%). These really are two different colours, tuned for chart/live-state readability, not for the logo (`src/web/components/brand/Mark.tsx`, `src/web/styles.css:23,53`).
- App icons are written by `node docs/brand/mark/export.cjs --app` into `public/icons/`, with the light teal `#0A8478` (`A.acc`) and dark `#2DD4BF` (`A.dacc`, favicon only).
- `apple-touch-icon.png` is 180×180. iOS shows home-screen icons larger than that on newer devices and with the Large icon setting, so it gets upscaled.
- iOS web clips have no dark icon: the home-screen tile is always the light one.

## Goals
1. The logo gets its own drop colour, separate from `--signal`: `#2DD4BF` in both light and dark. Chosen by eye on 2026-12-07 from a comparison sheet (candidates `#22C3AE`, `#2DD4BF`, `#1BB5A1`); the user preferred the exact dark-mode value.
2. That colour is used everywhere the mark appears: the header mark, the favicon (light and dark), and every PNG app icon.
3. `apple-touch-icon.png` becomes 1024×1024, rendered natively at that size (no upscaling), so iOS only ever scales it down.

## Non-goals
- `--signal`, `--signal-text`, `--signal-soft` and every UI use of teal stay exactly as they are (charts, live dots, links, focus ring).
- Mark geometry, tile colour, inset, file names and URLs are unchanged.
- Link previews, versioned icon file names, root `/favicon.ico` and `/apple-touch-icon.png`, and a single logo source for `markPaths.ts` are on the later list.

## Approaches considered
- **Separate logo token (chosen).** Brand marks are exempt from text-contrast rules and the mark's shape is carried by the ink line (16:1); the drop is an accent. UI teal keeps its contrast.
- Lighten `--signal` in light mode: rejected, it would push chart and live-state teal to 1.7–2:1 on paper.
- A deeper light value (`#22C3AE`) to offset simultaneous contrast: shown on the comparison sheet; the user picked `#2DD4BF` exactly.

## Design
- New token `--mark-drop` in `src/web/styles.css`: `#2DD4BF`, declared once in `:root` (same in both modes). Documented in `DESIGN.md` as logo-only, with the brand-mark rationale.
- `Mark.tsx` fills the drop with `var(--mark-drop)`.
- `export.cjs --app`: drop colour becomes `#2DD4BF` in light and dark (favicon and PNG tiles); `apple-touch-icon.png` is rendered at 1024 px; other PNG sizes unchanged (192, 512, maskable 512), each rendered at its exact pixel size. Regenerate `public/icons/`.

## Verification
- Unit tests: token values, `Mark` uses `--mark-drop` not `--signal`, favicon colours, PNG pixel sizes read from the files.
- By eye: comparison sheet done before build (user picked `#2DD4BF`); after build, header screenshots in light and dark at desktop and mobile.
- On device: remove and re-add the home-screen icon after deploy.

## Left to the builder
How the PNG test reads dimensions (PNG IHDR bytes are fine); exact test file names.
