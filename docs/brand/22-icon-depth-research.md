# Brand step 9c: The "floating" look on top app icons (research)

Date: 2026-12-07. Question **[from you]**: YouTube, Safari, Instagram, Discord, WeChat, Teams and Settings look subtly lifted (a soft shadow or a rounded 3D surface). What is it called, how do leaders do it, and what's the standard? Sources are platform docs and WWDC sessions unless marked; **[unverified]** = I couldn't confirm it from a primary source. Check before relying on it.

## What it's called
- **Official (Apple, iOS 26+):** *Liquid Glass*: layers, specular highlights, refraction, translucency, "dimensionality"; default / dark / clear / tinted appearances; made in *Icon Composer* ([HIG](https://developer.apple.com/design/human-interface-guidelines/app-icons), [WWDC25](https://developer.apple.com/videos/play/wwdc2025/220/)).
- **Official (Google):** *adaptive icons* (foreground/background layers, parallax), *themed/monochrome* icons, *maskable* icons on the web; historically Material's *finish*, *tinted edge*, *shaded edge* and *cast shadow* ([Android](https://developer.android.com/develop/ui/views/launch/icon_design_adaptive), [Material 1](https://m1.material.io/style/icons.html)).
- **Official (Microsoft):** subtle *gradients*, *inner shadow*, *drop shadows within icons* ([Windows](https://learn.microsoft.com/en-us/windows/apps/design/iconography/app-icon-design)).
- **Informal:** semi-flat, soft 3D, "skeuomorphism lite", neumorphism, glassmorphism. In plain words it's **depth (or dimensionality): a soft gradient, a highlight and a shadow.**

## The main finding
**On iPhone today, most of that floating look is added by iOS, not drawn by the app.** Apple's HIG: the system applies the effects, "so there's no need to include specular highlights, drop shadows between layers, beveled edges, blurs, glows… custom effects are static, whereas the system supplies dynamic ones." Apple removed the baked shadows and bevels from its own icons (WWDC25). Discord's lift is most likely iOS glass on a simple rounded shape (my inference; Discord documents no shadow). Instagram's depth is a gradient "lit from within", not a shadow ([Meta](https://www.meta.com/design-at-meta/blog/behind-instagrams-brand-evolution-movement-inclusivity-and-a-new-purpose/)). iOS 27 makes the highlights sharper and less translucent ([WWDC26](https://developer.apple.com/videos/play/wwdc2026/8012/)).

## Does it apply to Inkling (a web app)?
- **iPhone:** a web app can't supply a layered Icon Composer icon. One developer reports iOS 26 glazes flat web-app icons anyway, with a lens band at the bottom edge that greys dark ink, and no opt-out ([write-up](https://github.com/clickconstruction/pipetooling.github.io/pull/4001), **one report, not from Apple**). Dark / clear / tinted versions are generated automatically and often poorly; there's no way to supply your own ([forum 1](https://developer.apple.com/forums/thread/787919), [forum 2](https://developer.apple.com/forums/thread/836502)).
- **Android:** maskable icons become adaptive icons, but without the two layers, so no parallax; no system shadow; themed icons not supported for web apps as of 2023 ([web.dev](https://web.dev/articles/maskable-icon)).

## The standard in practice
- **Light comes from the top** (Apple, Microsoft, Material all agree).
- **Depth from one soft gradient**: Apple "softer light-to-dark gradients"; Microsoft "subtle, one or two steps"; Material's finish was 10%→0% white.
- **No outer drop shadow** in the file (Apple, Google Play, Android all say so: the system masks or adds its own).
- **No baked highlights, bevels or glows** (Apple: they double up with the system's and look static).
- **Big, simple, rounded shapes** catch the light; thin lines and text don't get the glass (HIG).
- Material's old numbers, for reference only: shadow 20% opacity, 4dp blur, 4dp down; edge tint and shade 1dp at 20%.

## What this means for Inkling's icon
- Draw it **flat, with at most a gentle top-to-bottom gradient on the tile**, and let iOS add the glass. A baked shadow or bevel would double up and look dated.
- Keep the mark **about 60–66% of the tile and off the bottom edge** (iOS lens band, Android safe zone). The current inset is 66%: keep it, don't grow it.
- **The ink line is the risk:** a thin dark line is what iOS greys out and won't glaze. The rounded drop is what catches the light. That favours bolder, rounder shapes in round 7.
- Test on a real iPhone in all four appearances after deploy.

## Decision (2026-12-07)
**[from you]** Agreed. These rules apply to every sketch from round 7 on: flat mark, at most a gentle top-light gradient on the tile, no baked shadow, bevel or glow, mark at about 66% of the tile and clear of the bottom edge, bolder and rounder shapes. The chosen icon is **tested on a real iPhone, in all four appearances, before implementation**.

## Exception (2026-12-10)
Glass is baked into the iPhone home-screen icon only, because iOS shows web-shortcut icons flat; see [36](36-glass-home-icon.md). Everything above still applies to every other icon and to the in-app mark.
