# Floating glass pill nav (Home / Posts): design

Status: **approved** (2026-12-09)
Classification: Modify, touches UI, bounded (one component plus its CSS and neighbours; no API or data changes).
References: `docs/research/floating-glass-pill.md` (research), `docs/research/floating-pill-demo/index.html` (approved demo), before screenshots in `assets/2026-12-09-floating-pill-nav/before/`.

---

## 0. Current state

**What exists today**
- `src/web/routes/root.tsx:44-56`: one `<nav aria-label="Primary">` with two router `<Link>`s (Home `/`, exact match; Posts `/posts`, also active on `/posts/$id`). The active state is the router's `data-status="active"`.
- `src/web/routes/root.tsx:16-18` (`navClass`):
  - Below 640px: a fixed full-width bottom bar (`bg-surface`, a 1px `border-line` top, `pb-[env(safe-area-inset-bottom)]`, z-40). Each tab is a 16px icon over a 12px label, 56px tall (`--tabbar-h: 3.5rem`, `styles.css:8`). The active tab has a 2px `border-signal` top edge.
  - From 640px: inline links in the header, with the icons hidden and a 2px `border-signal` underline on the active link.
- `src/web/routes/root.tsx:35`: the header (`controls-header`) has the lockup on the left, then the nav and `HeaderMenu` on the right, with a `border-b border-line` hairline.
- `src/web/surface/surfaces.css:55-88`: in the **glass style only**, the header becomes sticky with a full-bleed glass band (`::before`, blur 24px saturate 170%, `--glass-fill`). On phones the bar gets the same glass fill. Reduced transparency or more contrast makes both solid.
- `src/web/styles.css:104-108`: on phones, `body` bottom padding = `--tabbar-h + 1px + safe area`, so the bar never covers content.

**What's wrong or missing (vs. what you asked for)**
- The nav is a full-width bar fixed to the screen edge, not a detached floating capsule.
- It's glass only in the glass style; in Soft depth and Spotlight it's solid.
- The active tab is a thin teal line, not a bubble that slides. There's no hold-and-slide, no shrink-on-scroll, and no scroll-edge fade.

**What depends on it**
- `src/web/surface/switcher.css:179`: the style hint toast sits `--tabbar-h + 1px + safe area + 0.5rem` above the bottom on phones.
- `body` padding (above), and `tests/web/liveRing.test.ts:23-25`, which asserts that exact `calc(var(--tabbar-h) + 1px + env(safe-area-inset-bottom))` string.
- `src/web/surface/surfaces.css` header glass band (desktop glass style). The pill will float over that band, which would be glass on glass (see Change).
- The long-press style gallery (`useLongPress`): it ignores interactive elements (`longPress.ts:15`), so presses on the nav links never open it. That must stay true.
- `src/web/components/segmented.ts`: pure helpers (`nearestEnabled`, `startsDrag`, `HOLD_MS` 180, `DRAG_PX` 6, `tryCapture`) that the pill can reuse for hold-and-slide.
- The view transitions (`motion.ts`) and the `page-root[data-pressing] main` hold shrink both target `main`, not the nav, so the nav is unaffected.

**Current test coverage**
- `tests/e2e/redesign-layout.spec.ts:27-37`: at 390, the last Posts row ends above the nav.
- `tests/e2e/redesign-layout.spec.ts:39-52`: the nav is at the bottom on mobile (bottom edge at 844, top > 700) and inside the header box on desktop.
- `tests/e2e/redesign-transitions.spec.ts:68`: clicks the "Posts" link by name.
- `tests/web/liveRing.test.ts:23-25`: the shared tab-bar height variable.
- Nothing tests the active indicator, glass, or the hint's position over the bar.

---

## 1. Change list

| Keep | Change | Add | Remove |
|---|---|---|---|
| One `<nav aria-label="Primary">` with two links named "Home" and "Posts" (e2e contract) | Phone: full-width bottom bar → **floating capsule**, centred, 16px above the safe area, sized to its two tabs; icon (20px) over label (12px) | **Sliding selection bubble** marking the active tab (spring, 420ms) | 2px teal top bar / underline active marker (no callers outside `navClass`) |
| Home active only on `/`; Posts active on `/posts` and `/posts/$id` | Desktop: inline header links → **the same capsule, floating at the top centre** over the header row; icon (16px) beside the label (14px) | **Hold-and-slide**: hold 180ms or move 6px, the bubble lifts (scale 1.14) and follows the pointer, and release navigates to the nearest tab (reuse `segmented.ts`) | Glass header band on desktop in the glass style (it would be glass under the glass pill) and the header hairline on desktop; the top scroll-edge fade replaces both |
| Router links: real `href`, Tab / Enter, middle-click and Cmd-click still open a new tab | **Glass in every surface style**: fill `color-mix(surface 45%, transparent)`, `backdrop-filter: blur(7px) saturate(180%)`, top highlight, inner rim, edge ring (darkened edge in dark mode), soft shadow | **Scroll-edge fade**: a soft blur-and-fade band under the pill (bottom on phones, top on desktop), only where the pill is | |
| 44px or taller touch targets | Desktop header: sticky in **all** styles (it was sticky only in glass), with a transparent background so the lockup and menu stay put while content passes under the top fade | **Shrink on scroll (phones)**: scrolling down past 80px hides the labels and shrinks the pill. It comes back on scroll up, near the top, or when focus enters the pill | |
| Lockup on the left, `HeaderMenu` on the right | `body` bottom padding and the hint's bottom offset → derived from the new pill height token (e.g. `--pill-h` + 16px + safe area) | Motion-table rows in `DESIGN.md` for the bubble, lift and shrink | |
| The nav never covers the last content at 390 | `liveRing.test.ts` assertion updated to the new token | Regression and new e2e tests (see §3) | |
| Long-press gallery never starts from the nav | | `DESIGN.md`: Navigation rewritten, glass rule exception, never-do wording | |
| Solid under `prefers-reduced-transparency` / `prefers-contrast: more` (plus a 1px outline for more contrast) | | | |
| Reduced motion: no spring, no lift, and shrink is an instant change | | | |
| The hint toast sits above the nav on phones | | | |

**Rulings (yours to overturn):**
1. **Contrast exception.** At 45% / 7px the labels measure as low as 1.6:1 over bright thumbnails. You chose this knowingly. `DESIGN.md` records it as the one exception to "text on glass must pass 4.5:1". The solid fallbacks above are the accessibility escape hatch.
2. **No arrow keys** between Home and Posts. They're links in a `nav`, and ARIA reserves arrow keys for tabs and radio groups. Tab and Enter work as usual (the demo had arrow keys; the app won't).
3. **Glass on glass is avoided** by removing the desktop header band; the pill is the only glass in the top layer. On phones the header keeps its current behaviour, since the pill is at the bottom.
4. **No light-bending (refraction).** Plain blur only; refraction is Chromium-only and costly (see the research).

**Later list (out of scope):** a user transparency slider (iOS 27-style); a mini-player style "bottom accessory"; a desktop shrink-on-scroll.

---

## 2. Design

- **Shape:** capsule `border-radius: 999px`, 4px inner padding. Phone tabs 52px tall, at least 92px wide (shrunk: 44px tall, 64px wide, icon only). Desktop tabs 40px tall, row layout.
- **Layers, light:** `inset 0 1px 0 rgb(255 255 255/.85)`, `inset 0 0 0 1px rgb(255 255 255/.45)`, `0 0 0 1px ink 9%`, `0 2px 6px -2px ink 14%`, `0 14px 34px -12px ink 32%`.
- **Layers, dark:** `inset 0 1px 0 rgb(255 255 255/.16)`, `inset 0 0 0 1px rgb(255 255 255/.10)`, `0 0 0 1px rgb(0 0 0/.55)`, `0 14px 34px -12px rgb(0 0 0/.7)`.
- **Bubble:** `ink` 9% fill (dark: white 12%). Lifted: surface 70% plus highlight and shadow. Active label `--ink`, inactive `--ink-2`. Focus ring: the standard 2px signal outline.
- **Scroll-edge fade:**
  - Phone: bottom 110px plus the safe area, `backdrop-filter: blur(6px)`, a paper 70% → 0 gradient, masked so it fades.
  - Desktop: top 72px, paper 90% at 30% → 0.
  - The glass style keeps the blur but drops the paper tint. No paper tint under reduced transparency.
- **Placement:** the pill is `position: fixed` and must not sit inside an ancestor with `opacity`, `filter`, `transform`, `mask` or `backdrop-filter`. Each of these either breaks `fixed` or limits the blur (it becomes the "backdrop root"). Render it as a sibling of `.page-root`, not inside the header.

## 3. Tests (each Keep is a regression test; each Add has its own)

- Regression (must pass before and after):
  - the nav is named Primary with links named Home and Posts
  - Posts is active on `/posts/$id`
  - the last row clears the pill at 390
  - the long-press gallery doesn't open from a hold on the pill
  - the hint sits above the pill at 390
- Changed: "bottom on mobile" becomes floating, with a gap of 16px or more from the bottom and the sides inset; "in the header on desktop" becomes centred in the header row.
- New:
  - the bubble sits under the active tab after navigation
  - hold-and-slide from Home to Posts navigates
  - `pointercancel` keeps the route
  - shrink on scroll down and restore on scroll up (phone only)
  - the pill is solid under reduced transparency (computed `backdrop-filter: none`)
  - the edge fade exists only at the pill's edge
  - console clean
- `[UI]` verify loop: before/after at 1440×900 and 390×844; light/dark; all three surface styles; hover, focus, lifted and shrunk states; screenshots of Home, Posts and a post page (shared shell).
