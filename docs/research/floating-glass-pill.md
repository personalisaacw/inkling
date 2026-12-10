# Floating glass pill: reference

Research note, 2026-12-09. How Apple and other leading design systems build the floating, translucent "pill" for navigation and buttons, how it behaves over content, and why. It ends with what this means for Inkling's Home / Posts nav.

Apple publishes the behaviours and rules but no numbers (blur radius, tint %, timings). Values marked *(ours)* are our own web translation, not Apple's.

---

## 1. Summary

- **What it is:** a small control surface (tab bar, toolbar, button group) that floats *above* the content, detached from the screen edges, in a capsule shape. Apple's version is **Liquid Glass** (WWDC 2025, iOS 26). It bends light (lensing) rather than just blurring it.
- **Why:** to make one clear **functional layer** (navigation and controls) that floats over a **content layer**. The controls stay findable while giving content the most room and colour. "Floating above your content to bring structure and clarity, without ever stealing focus."
- **How it stays readable:** it isn't a fixed effect. Tint, shadow and light/dark mode **adapt continuously to what's behind**, and content fades out under it (scroll edge effects).
- **The catch:** "Anything placed on top of something else becomes harder to see" (NN/g). Apple spent a year raising opacity after launch: more frost in the betas, a transparency toggle in iOS 26.1, then in iOS 27 lower default transparency, darkened edges and a clear-to-tinted slider.
- **The lesson for us:** the pill is a sound pattern. The *transparency* is the risky part. Opacity has to be set by contrast measurements, never by taste.

---

## 2. Anatomy of the pill

| Layer | What it does | Why |
|---|---|---|
| **Capsule shape** | Radius = half the height. On phones, inset from the screen edges with extra margin. On larger windows, concentric with the window corner (radius = parent radius − padding). | Reads as an object resting on the page, not part of the page frame. Concentric radii make it feel nested in the device. |
| **Lens / blur** | Bends and concentrates the light behind it (Apple). On the web, approximated with a backdrop blur. | Keeps the colour and motion of the content visible but strips out detail, so labels sit on a calm field. |
| **Tint** | A translucent fill, light or dark. | This is what actually decides text contrast. With too little tint the background decides contrast instead. |
| **Specular highlight / rim** | A light edge that follows the shape and moves with interaction (and sometimes with device tilt). | Defines the silhouette over any background, which is why it reads as glass rather than a smudge. |
| **Shadow** | Soft, with adaptive opacity. | Separates the layers. It gets darker over text and lighter over a plain light background. |
| **Content on top** | Labels and glyphs, with no glass on top of the glass. Use fills or vibrancy instead. | Stacked glass muddles hierarchy and looks like an optical illusion. |

Apple has two variants:

- **Regular** (the default): fully adaptive, works at any size over any content.
- **Clear**: permanently more transparent and *not* adaptive. Use it only when all three hold: the content behind is media-rich, it can take a dimming layer, and the content on the glass is bold and bright. Clear "needs a dimming layer… without it, legibility gets noticeably worse." Never mix the two variants.

---

## 3. Why they design it this way

1. **Content first.** Photos, video and data get the full screen, and the chrome gets out of the way. Apple: glass should "remain visually clear, deferring to the content underneath."
2. **A distinct functional layer.** Old bars were part of the page edge, with a hairline border and an opaque fill. A floating capsule says plainly "this is a control, not content." Apple asks teams to remove custom bar backgrounds and borders, because the hierarchy now comes from the layer, not from decoration.
3. **Context is kept.** Seeing the content move under the control tells you where you are and that you're scrolling. Fluent uses acrylic on overlaying nav panes for this reason, "to help maintain the page's context."
4. **Less screen spent on chrome.** A short pill that can shrink beats a full-width bar plus the safe area. Google Photos' pill nav "saves a lot of screen real estate."
5. **One system across devices.** The same capsule and material on iPhone, iPad, Mac, Watch and Vision, with shapes concentric to each device.
6. **Feels physical and alive.** The control lights up and flexes when touched, and stays quiet at rest. That is feedback without permanent decoration.

---

## 4. How it behaves in front of content

This is the core of the pattern. The pill is a **reactive** surface, not a static one.

| Situation | Behaviour | Reason |
|---|---|---|
| Over plain light background | Shadow gets lighter; glass stays light. | There is nothing to separate it from, so a heavy shadow would look like dirt. |
| Text scrolls under it | Shadow gets **stronger**; tint and dynamic range shift so the labels stay readable "while letting as much of the content through as possible." | Busy content beneath is the worst case for legibility. |
| Dark content under it | Small elements (tab bars, toolbars) **flip to the dark style** on their own, with glyphs flipping too. Large elements (menus, sidebars) adapt but don't flip. | Contrast follows what's behind, not the app theme. Flipping a big surface would be jarring. |
| Colourful content nearby | Colour subtly spills onto large glass surfaces and into their shadow. | Makes the glass feel like it belongs in the scene. |
| Scroll edges | A **scroll edge effect** fades content out under the floating bar: soft (subtle blur) by default on iOS, hard (more opaque) for pinned headers or text-heavy areas. Use one per view, never stacked, and only where a floating element exists. | Replaces hard divider lines, and keeps labels off raw content without an opaque overlay. |
| At rest (first launch, nothing scrolled) | Avoid content and glass overlapping. Reposition or scale the content instead. | The resting state should be clean. Overlap is acceptable only while it moves. |
| Window loses focus (Mac/iPad) | Glass recedes visually. | Shows where attention is. |
| iOS 27 update | Diffuses complex content more, adds a darkened edge plus brighter highlights, and adds a uniform toolbar band at the top when content scrolls under floating bars. | A direct answer to legibility complaints (see §7). |

Microsoft, for comparison, goes solid instead of adapting. Acrylic falls back to a solid colour when transparency is off, on Battery Saver, on low-end hardware, and (background acrylic) when the window is inactive. Mica, the opaque base material, samples the wallpaper **once** for performance.

---

## 5. How it behaves when you interact

- **Press:** "instantly flexing and energizing with light." The glow spreads through the element and onto glass elements nearby.
- **Lift:** controls can lift up into glass on touch, so the resting state stays visually quiet. This is the iOS 26 tab bar selection bubble we already copied for `SegmentedControl` hold-and-slide.
- **Morph:** glass changes shape between states. A menu "pops open" out of its button, and an action sheet springs from the action that opened it. When it gets larger, it simulates thicker glass, with deeper shadows, more lensing and softer scattering.
- **Appear / disappear:** it materialises by ramping up the lensing, not by fading opacity.
- **Minimise on scroll (tab bar):** the iPhone tab bar can collapse while scrolling down (`tabBarMinimizeBehavior`, e.g. `.onScrollDown`) and expands again on scroll up. A bottom accessory (such as a mini player) can sit just above it in the freed space.
- **Reduce Motion:** turns down the effects and removes the elastic behaviour.

---

## 6. The rules leading systems agree on

1. **Glass is for the navigation and control layer only.** Never use it on content such as lists, tables or cards (Apple). Fluent: don't put acrylic on large background surfaces, and give vertical panes that section off content an opaque fill.
2. **No glass on glass.** Don't put adjacent acrylic panes side by side (seams), and don't layer them.
3. **Tint only the primary action.** "Avoid tinting all your elements." Colour belongs in the content layer.
4. **Nav bar ≠ floating toolbar (Google).** Material 3 Expressive's floating toolbar is for *contextual actions* on secondary pages. Primary destinations stay in the navigation bar, which Google shortened rather than turning into a pill. Google Photos' floating pill nav is a product choice that arguably departs from Material guidance.
5. **No accent-coloured text or links on glass** (Fluent).
6. **Always have a solid fallback** for Reduce Transparency, Increase Contrast, battery or low power, and weak hardware.

---

## 7. Criticism and Apple's course corrections

The pattern is sound, but its first version shipped too transparent.

- **NN/g (Oct 2025):** "Apple is prioritizing spectacle over usability." The pale floating search bar "tends to fade into the background, making it easy to miss." Their floating-button research says these controls "work best when they stand out clearly."
- **NN/g glassmorphism guidance:** heavier blur is better over busy backgrounds (at 30% opacity, 25px blur still shows edges, while 100px blends them together). Contrast must still pass. Add a low-opacity stroke over simple backgrounds. Let users control transparency. Use it sparingly.
- **Developers and accessibility reviewers:** some screens fell well below WCAG minimum contrast in the betas. Reduce Transparency only partly helps. There is no contrast check built into the tooling the way WCAG checks exist on the web.
- **Timeline:**
  - Jun 2025: announced.
  - Jul 2025: betas add more frost, and beta 4 reverses some beta 3 changes.
  - Oct 2025: iOS 26.1 adds a user transparency toggle.
  - Jun 2026: iOS 27 lowers default transparency, diffuses complex content more, adds darkened edges and brighter speculars, adds a clear-to-tinted slider, and adds a uniform top toolbar band over scrolling content.

**The takeaway:** even Apple, with real-time lensing and adaptive tint, ended up making it more opaque. On the web we have no adaptive tint, so we should start where Apple ended up, not where it started.

---

## 8. Building it on the web

| Piece | Recipe | Notes |
|---|---|---|
| Blur | `backdrop-filter: blur(…) saturate(…)` | Baseline since Sep 2024 (all current browsers). The older Safari prefix `-webkit-backdrop-filter` is still a cheap safety net. |
| Tint | Semi-opaque surface colour, e.g. `color-mix(in srgb, var(--surface) N%, transparent)` | Decides contrast. Measure N; don't guess it. |
| Rim / highlight | `inset 0 1px 0 rgb(255 255 255/.x)` plus a 1px ring | Defines the edge over plain backgrounds. |
| Shadow | One soft drop shadow | We can't adapt it to the background the way Apple does, so pick one that works over the worst case. |
| Refraction (optional) | SVG `feDisplacementMap` used as a `backdrop-filter: url(#…)` | **Chromium only.** Changing size or shape rebuilds the map, which is costly. Experimental. Skip it. |
| Fallback | `@media (prefers-reduced-transparency: reduce), (prefers-contrast: more)` → solid surface (plus a 1px line for more contrast) | Matches Apple and Fluent. |

**Gotcha, the backdrop root:** `backdrop-filter` only blurs up to the nearest ancestor that has `opacity < 1`, `filter`, `mask`, `clip-path`, `backdrop-filter`, `mix-blend-mode` or a matching `will-change`. A pill inside such a wrapper (a faded container, or a view-transition layer) blurs **nothing behind the wrapper**. Keep the pill a direct child of a plain fixed layer.

**What the web can't do cheaply:** adaptive tint and shadow, and automatic light/dark flipping by sampling what's behind the pill. The alternatives are to (a) pick fixed values that pass over the worst-case background, or (b) add a scroll edge fade under the pill (a gradient mask on the content edge, or a soft band) so the pill rarely sits on raw content.

---

## 9. What this means for Inkling (Home / Posts nav)

Today (`DESIGN.md:98`): below 640px, a full-width bottom tab bar with a solid surface fill, a hairline top border and a 2px teal bar on the active tab. From 640px, nav sits in the header. Glass applies only in the Frosted glass surface style (`DESIGN.md:54`).

A floating glass pill would mean:

1. **Detached capsule:** inset from the edges (about 16px side margin plus the safe area), radius 999, sized to its two items (Home, Posts) rather than full width. A sliding selection bubble could replace the teal top bar, reusing the `SegmentedControl` spring and hold-and-slide, which matches Apple's lift-on-touch.
2. **Always glass, on all three surface styles?** This is the main design decision. Apple makes the control layer glass regardless of content. Our DESIGN.md only allows glass in the glass style, and "no glass behind body text without the contrast check." Recommendation: make the *nav pill* the one control-layer exception, glass in every style, with its fill set by contrast measurements over the worst real content (charts, the hero number, bright thumbnails), as was done for the glass tiles (67% light, 72% dark).
3. **Start opaque-ish:** a heavy blur (about 24–40px *(ours)*), a tint high enough to pass 4.5:1 for 12px labels over the worst case, a rim and one soft shadow. Apple's iOS 27 direction (less transparent, darker edge) is the model, not iOS 26 beta 1.
4. **Scroll edge fade:** a soft fade of content near the bottom edge beneath the pill, so labels rarely sit on raw content. Only where the pill exists.
5. **At rest, no overlap:** keep the `body` bottom padding so the last content clears the pill when scrolled to the end.
6. **Optional:** minimise on scroll down, expand on scroll up. This is extra motion that needs its own row in DESIGN.md's Motion table.
7. **Fallbacks:** solid under reduced transparency or more contrast; no spring or lift under reduced motion.
8. **Desktop:** Apple floats the bar on iPad and Mac as well. We could float a centred top pill in the header, or keep the header nav. Open question.
9. **Avoid:** refraction via SVG (Chromium only, costly), glass on glass (no glass tiles inside or right under the pill in glass mode, so the pill and tile can't stack visually), teal text on the glass, and stacked scroll fades.

DESIGN.md would need narrow amendments: the Navigation component, the glass rule (the pill as the control-layer exception), possibly a Motion row for minimise, and the never-do list wording.

---

## Sources

- Apple, WWDC25 "Meet Liquid Glass": https://developer.apple.com/videos/play/wwdc2025/219/
- Apple, WWDC25 "Get to know the new design system": https://developer.apple.com/videos/play/wwdc2025/356/
- Apple, WWDC25 "Build a UIKit app with the new design" (tab bar minimise, bottom accessory): https://developer.apple.com/videos/play/wwdc2025/284/
- Apple Developer Forums, WWDC25 Design group lab summary: https://developer.apple.com/forums/thread/791070
- MacRumors, "Here's How Liquid Glass Is Changing in iOS 27" (2026-06-10): https://macrumors.com/2026/06/10/how-liquid-glass-is-changing-in-ios-27
- MacRumors, "iOS 26's Liquid Glass Design Draws Criticism From Users": https://www.macrumors.com/2025/09/17/ios-26-liquid-glass-critiques/
- Wikipedia, Liquid Glass: https://en.wikipedia.org/wiki/Liquid_Glass
- NN/g, Liquid Glass: https://www.nngroup.com/articles/liquid-glass/
- NN/g, Glassmorphism: https://www.nngroup.com/articles/glassmorphism/
- Infinum, "Apple's iOS 26 Liquid Glass: sleek, shiny and questionably accessible": https://infinum.com/blog/apples-ios-26-liquid-glass-sleek-shiny-and-questionably-accessible/
- Microsoft Fluent, Acrylic: https://learn.microsoft.com/en-us/windows/apps/design/style/acrylic
- Microsoft Fluent, Mica: https://learn.microsoft.com/en-us/windows/apps/design/style/mica
- 9to5Google, Material 3 Expressive toolbars: https://9to5google.com/2025/05/18/material-3-expressive-toolbars/
- Android Authority, Google Photos redesigned navigation bar: https://www.androidauthority.com/google-photos-redesigned-navigation-bar-good-3686008/
- kube.io, Liquid Glass with CSS and SVG: https://kube.io/blog/liquid-glass-css-svg/
- CSS-Tricks, "Getting Clarity on Apple's Liquid Glass": https://css-tricks.com/getting-clarity-on-apples-liquid-glass/
- MDN, backdrop-filter: https://developer.mozilla.org/en-US/docs/Web/CSS/backdrop-filter

**Not read:** the Material 3 toolbar guidelines (the page renders with JavaScript and the fetch returned only its title), so Google's position comes from 9to5Google and Android Authority. Apple's HIG Materials page was not read either; the behaviour above comes from the WWDC session transcripts.
