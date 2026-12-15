# Floating pill tab bar when content fills the screen: research findings

Researched 2026-12-05. Method: web search + fetch only. Fetch tool returns model-summarised text, so quotes below are as relayed by it; re-check key quotes on the source page before citing. Anything not confirmed is marked **UNVERIFIED**.

## 1. Apple HIG and WWDC25 rules

| Topic | What Apple says | Source |
|---|---|---|
| Floating | "A tab bar floats above content at the bottom of the screen. Its items rest on a Liquid Glass background that allows content beneath to peek through." | HIG Tab bars: https://developer.apple.com/design/human-interface-guidelines/tab-bars (text via https://developer.apple.com/tutorials/data/design/human-interface-guidelines/tab-bars.json) |
| Floating (SwiftUI session) | "the tab bar on iPhone floats above the content, and can be configured to minimize on scroll. This lets your app's content remain the star of the show." | WWDC25 323 https://developer.apple.com/videos/play/wwdc2025/323/ |
| Minimise | `.tabBarMinimizeBehavior(.onScrollDown)`: "the tab bar re-expands when scrolling in the opposite direction." Minimised = only the current tab remains. HIG: a person "can exit the minimized state by tapping a tab or scrolling to the top of the view." HIG frames it around bars with an accessory (Music MiniPlayer). | WWDC25 323; HIG; MacStories https://www.macstories.net/stories/ios-and-ipados-26-the-macstories-review/3 |
| Opt-in | Minimise is a per-app setting, not automatic. Default (automatic) does not minimise on iOS. | Apple docs via search summary of https://developer.apple.com/tutorials/data/documentation/swiftui/view/tabbarminimizebehavior(_:).md (secondhand, partly UNVERIFIED) |
| Search | "A tab bar can include a dedicated search tab at the trailing end." SwiftUI: `Tab(role: .search)` + `.searchable`; "a search field takes the place of the tab bar". Music keeps the search button visible apart from the bar. | HIG; WWDC25 323; MacStories |
| Accessory | `tabViewBottomAccessory`; moves inline when minimised. "Avoid placing screen-specific actions here." | WWDC25 323, 356 https://developer.apple.com/videos/play/wwdc2025/356/ |
| Phone shape and inset | "For phone layouts, use a capsule with extra margin to create space near the screen edge." Exact pt distance from screen edge: **UNVERIFIED** (Apple gives no number in anything I could read; measure from a device screenshot). | WWDC25 356 |
| Scroll edge effect | "an automatic scroll edge effect keeps controls legible. It is a subtle blur and fade effect applied to content under system toolbars." "Soft is the default and the one you'll use in most cases, especially on iOS." "Apply one scroll edge effect per view." "shouldn't be used where there aren't any floating UI elements." Remove any extra backgrounds or darkening behind bar items. Whether the scroll edge effect is documented specifically for the bottom tab bar: **UNVERIFIED**; sources discuss it for toolbars/pinned controls generally. | WWDC25 356, 323 |
| Legibility over busy content | "Elements using Liquid Glass require clear separation from content to maintain legibility." Glass flips light/dark based on the background; shadows get stronger over text; "In steady states ... avoid intersections between content and Liquid Glass. Instead, reposition or scale the content to maintain separation." | WWDC25 356, 219 https://developer.apple.com/videos/play/wwdc2025/219/ |
| Reduce Transparency | "Reduced Transparency, makes Liquid Glass frostier and obscures more of the content behind it." Applied automatically by the system material (a web build must do it by hand). | WWDC25 219 |
| Selection | "Elements can even lift up into Liquid Glass temporarily, such as when you interact with a component. ... resting state stays visually quiet, while it comes to life on touch." Long-press on a minimised bar and swipe moves between tabs; the highlight becomes a Liquid Glass "selection bubble" you slide across. | WWDC25 219; MacStories (long-press detail) |
| Labels | "Include tab labels ... Use single words whenever possible." "Prefer filled symbols." Icon-only is not what the HIG recommends. | HIG |
| Number of tabs | "Use the appropriate number of tabs ... generally easier to navigate among fewer tabs." "Avoid overflow tabs." No numeric maximum found for iPhone in the text I read ("five or fewer" appears only for user-customised lists). | HIG |
| Hiding | "Make sure the tab bar is visible when people navigate to different sections ... If you hide the tab bar, people can forget which area of the app they're in." Exception: modals. | HIG |
| Colour | "Avoid applying a similar color to tab labels and content layer backgrounds ... prefer a monochromatic appearance for tab bars" over colourful content. | HIG |
| Safe area | No iOS 26 tab-bar-specific wording retrieved. Native handling is automatic (content layout guides). **UNVERIFIED** for specifics. | n/a |

Not read: WWDC25 284 ("Build a SwiftUI app with the new design") transcript; only search snippets seen (https://developer.apple.com/videos/play/wwdc2025/284/).

## 2. Apps compared

| App | Floating vs full-width | Scroll behaviour | Labels | How content clears the bar | Source / status |
|---|---|---|---|---|---|
| Apple Music (iOS 26) | Floating pill, sized to items; search button separate | Minimises to current tab on scroll, MiniPlayer docks inline; long-press minimised bar to switch tab | Icon + label (full state) | Content scrolls under glass (system scroll edge effect); exact mechanism not documented | MacStories https://www.macstories.net/stories/ios-and-ipados-26-the-macstories-review/3 |
| Apple Photos (iOS 26) | Floating (per MacStories-adjacent coverage that bars are floating pills; Photos-specific float not stated in the 9to5Mac article) | Minimise in Photos: **UNVERIFIED** | Text labels "Library" and "Collections" plus separate Search icon: a **two-tab bar** | Not documented | 9to5Mac https://9to5mac.com/2025/06/09/ios-26s-photos-app-re-adds-the-tab-bar-a-major-design-reversal/ (early beta; may have changed) |
| Apple News, Podcasts (iOS 26) | Floating, shrinks while browsing | Shrinks/minimises | **UNVERIFIED** | **UNVERIFIED** | Search-result summary only; no page fetched (MacStories review index https://www.macstories.net/stories/ios-and-ipados-26-the-macstories-review/3) |
| Apple App Store (iOS 26) | **UNVERIFIED** | **UNVERIFIED** | **UNVERIFIED** | **UNVERIFIED** | none found |
| Apple TV app | Floating | `.onScrollDown` minimise (Apple's own sample) | n/a | n/a | WWDC25 323 |
| Instagram iOS (late 2025 to 2026) | Floating glass bar, rounded; tab set reorganised (Reels second, DMs third, Compose moved out). Rolled out server-side, staged. | Per press: shrinks on scroll, expands on scroll-up; users complain of accidental taps on posts. Slide between tabs by gesture (Mosseri: users can "slide between the tabs"). | **UNVERIFIED** (not stated in sources read) | **UNVERIFIED** | MacMagazine https://macmagazine.com.br/post/2025/10/14/instagram-testa-novo-design-e-gestos-para-sua-barra-de-abas-no-ios/ ; search summary of GB News https://www.gbnews.com/tech/instagram-ios-liquid-glass-update (page itself returned 402, not read) |
| Material 3 Expressive | Floating toolbar exists (contextual page actions, floats over body). A floating *navigation* bar not in M3E as of May 2025 (may have changed). Google says don't pair toolbar + bottom nav bar. | Compose docs: scroll behaviour can scroll the toolbar off-screen; Flexible Bottom App Bar optionally collapses | n/a | n/a | https://9to5google.com/2025/05/18/material-3-expressive-toolbars/ ; Compose ref https://developer.android.com/reference/kotlin/androidx/compose/material3/HorizontalFloatingToolbar.composable (secondhand) |
| Threads, X, YouTube, Airbnb, Arc Search, Linear mobile, Revolut | **UNVERIFIED** | **UNVERIFIED** | **UNVERIFIED** | **UNVERIFIED** | No sourced evidence found; I did not search them individually. Check on-device. |

## 3. When content fills the screen

Patterns and who is evidenced to use them:
- **Minimise on scroll** (Apple Music, TV, News/Podcasts per summaries, Instagram per press). Apple's own recommendation, opt-in.
- **Scroll edge soft blur/fade under the bar**: system default for floating UI (WWDC25 356).
- **Bottom padding / safe-area inset so the last card clears the bar**: standard practice; no source quoted from a leader describing it. For native it is automatic. For web you must add `padding-bottom` = bar height + gap + `env(safe-area-inset-bottom)` yourself.
- **Hide on scroll-down / show on scroll-up**: Material (Compose scroll behaviours) and Instagram's shrink; usability evidence says hiding navigation costs discoverability (below).
- **Always visible**: HIG default stance ("If you hide the tab bar, people can forget which area of the app they're in").

NN/g evidence (hamburger/hidden navigation, a study of 179 participants over 6 sites; it is about hidden menus, not scroll-hidden tab bars, so only indirect support): hidden navigation lowered discoverability by more than 20%; mobile used hidden nav 57% of the time vs 86% for combo nav; mobile tasks ~15% longer when hidden. https://www.nngroup.com/articles/hamburger-menus/ . Study methodology: https://www.nngroup.com/articles/hidden-navigation-methodology/ . Caveat: the study dates from 2015, and a minimised bar still shows the current tab, so it is partially visible rather than hidden.

Accessibility notes: Reduce Transparency makes glass frostier (Apple, automatic natively). Reduce Motion, 44pt target and contrast numbers: Apple's 44pt minimum is well known but I did not retrieve a source for it in this run, so **UNVERIFIED here**. HIG warns similar colours for labels and content hurt contrast over colourful content.

## 4. Two tabs only

- Apple's own Photos uses a two-tab bar in iOS 26 (Library, Collections), with text labels and a separate search icon (9to5Mac, beta-era). MacStories also notes third-party two-item floating bars (Sequel, Activas). So a two-tab floating pill is legitimate and, per 9to5Mac's phrasing, "a two-tab bar no longer looks out of place" (that phrase came via search snippet; **UNVERIFIED** at source).
- Text-only vs icon+text: HIG says include labels; "single words". Text-only labels satisfy that. Icons are optional for two clearly named tabs; Photos shows words work. Icon+label is the HIG default.
- Segmented control at top: no source found comparing the two. Design reasoning only: a segmented control is peer-view switching within one screen; a tab bar is app-level navigation. Home and Posts are app-level, but with two peers either works.

## 5. Web / PWA feasibility

Sourced:
- iOS 26 Safari (browser, not standalone) does not render `position: fixed`/`sticky` content below the bottom browser controls; content is clipped at the visible viewport edge, so fixed elements can't extend to the bottom. Unresolved thread. https://developer.apple.com/forums/thread/800798
- WebKit bugs (Jan 2026) report `viewport-fit=cover` not honoured in portrait on iOS, breaking bottom-fixed toolbars; reports that `env(safe-area-inset-top)` returns 0 in standalone after the update; Safari 26.1 notes a fix for a bottom gap with viewport-sized fixed containers. https://bugs.webkit.org/show_bug.cgi?id=301994 , https://habr.com/ru/articles/966804 (via search summary, not read in full). Treat as "test on device".
- Standard guidance: include `viewport-fit=cover` so `env(safe-area-inset-*)` work.
- `backdrop-filter` over fixed elements above scrolling content is the recurring jank cause in bug reports (mostly Firefox/Android; iOS reports sparse). No source confirmed `will-change` helps. https://bugzilla.mozilla.org/show_bug.cgi?id=1732817 . Keep blur radius modest, one blurred layer only.

Not sourced (engineering judgment, label as such): animate the bubble with `transform: translateX()` (compositor-only) rather than `left`/`width`; drag-to-switch via pointer events (`pointerdown`/`setPointerCapture`/`pointermove`, snap to nearest tab on `pointerup`, `touch-action: none` on the pill horizontally); reuse the existing segmented control's hold-and-slide logic; avoid `100vh`, prefer `dvh`/fixed insets. I did not find a source on the 100dvh or toolbar-resize pitfalls specific to standalone mode. In standalone PWA there is no Safari toolbar, so most resize problems apply to in-browser use only (reasoning, **UNVERIFIED**).

## 6. Learnings

1. Apple's iOS 26 default is a floating capsule with margin from the screen edge, glass material, content visible beneath. It is the new baseline, not a style choice.
2. Minimise-on-scroll is opt-in and framed around accessories; HIG's stronger stance is to keep the bar visible. For two tabs, collapsing saves almost nothing (the bar is already tiny).
3. Content clearance is solved by letting content run under the glass plus a soft blur/fade scroll edge, and by bottom padding on web. Glass needs separation from content to stay legible; Apple tells you to remove extra darkening behind bar items.
4. Real apps show the pill is "text labels, few items": Photos has exactly two labelled tabs, with search detached.
5. The sliding bubble is the interaction signature: Apple's is a Liquid Glass selection bubble you can long-press and slide; Instagram added slide-between-tabs. Your segmented control already has this feel.
6. Instagram's shrink-on-scroll drew complaints (accidental taps), a warning against dynamic bars in dense feeds.
7. On the web, iOS 26 has live safe-area and fixed-position bugs; verify on a real device in standalone mode.

## 7. Recommendation for the two-tab PWA

- Keep the bar **always visible, no minimise/hide-on-scroll.** Two tabs gain nothing from collapsing, the HIG warns hidden nav causes disorientation, and Instagram's version drew complaints.
- **Floating capsule**, centred, sized to content, side margin and bottom gap roughly 8-16px plus `env(safe-area-inset-bottom)` (the exact Apple inset is unverified; pick by eye against a device screenshot).
- **Text labels only** ("Home", "Posts") is defensible (Photos precedent, HIG "single words"), with a 44pt-high hit area per tab. Add icons only if you want recognisability; icon+label is the HIG default.
- **Content clearance:** `padding-bottom: calc(barHeight + gap + env(safe-area-inset-bottom))` on the scroll container so the last card clears the pill; plus a soft gradient fade (one only) at the bottom edge. Do not add a dark scrim behind the pill.
- **Bubble:** reuse the segmented control's transform-based slide and pointer-capture drag; snap on release.
- **Glass:** modest `backdrop-filter` blur on the pill only; opaque-ish fallback when `prefers-reduced-transparency` (or `@supports not (backdrop-filter)`) and disable the slide transition under `prefers-reduced-motion`. Check contrast of labels over busy charts, and use a monochrome label colour.
- Test in installed standalone mode on an actual iPhone for the safe-area and `viewport-fit=cover` bugs noted above.

Trade-offs: floating pill looks current and uses the bubble well, but costs ~60-80px of vertical space and needs bottom padding/fade engineering; full-width bar is safer on iOS 26 web bugs and has simpler contrast, but looks dated beside native iOS 26. A top segmented control frees the bottom entirely and reuses existing code but breaks thumb reach and the native-app feel. Minimise-on-scroll saves space only if the bar were large.
