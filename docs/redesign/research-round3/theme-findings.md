# Light / dark mode: how leading products offer the choice, and where

Research for the Instagram analytics PWA (iPhone first, desktop second). Date: 2026-12-05.
Caveat: most product evidence comes from help pages and search snippets, summarised by tools. Menu labels drift between versions. "Taps away" is my count from the documented path, not measured on a device. Anything marked (unverified) was not confirmed from a primary source. Review before relying on it.

## 1. Product table

Taps away = taps from the main screen to flipping the setting on mobile (includes opening the menu).

| Product | Options | Default | Placement | Taps away (mobile) | Mobile vs desktop | Source |
|---|---|---|---|---|---|---|
| Apple (iOS/macOS) | Light / Dark / Auto, system-level | Auto-capable | System Settings; HIG advises apps follow it, and says an app-specific setting makes people adjust more than one place (via search summary of HIG) | n/a | Apps may override via `overrideUserInterfaceStyle` | https://developer.apple.com/design/human-interface-guidelines/dark-mode (direct fetch returned no body; HIG wording is from a search summary, partly unverified) ; https://developer.apple.com/help/app-store-connect/manage-app-accessibility/dark-interface-evaluation-criteria |
| GitHub | Single theme (light/dark/high-contrast/colourblind) or "Follow system settings" with a chosen day theme and night theme | Not stated | Avatar menu > Settings > Appearance; also command palette | ~4 | Same on both (web) | https://docs.github.com/en/account-and-profile/setting-up-and-managing-your-personal-account-on-github/managing-user-account-settings/managing-your-theme-settings |
| Slack | Light / Dark / Sync with OS | Sync on iOS 13+/Android 10+ | Mobile: profile > Preferences > Dark mode. Desktop: Preferences > Themes/Appearance, "Sync with OS" checkbox. Per device, not per account | ~3 | Per-device setting | https://slack.com/intl/en-ie/help/articles/360019434914-Use-dark-mode-in-Slack (via search summary) |
| Linear | Light / Dark / System, plus custom themes | Not verified | Settings > Account > Preferences > Theme | ~3-4 | Desktop-centred | https://linear.app/docs/account-preferences |
| Vercel | Light / System / Dark ("canonical" Geist control) | Not stated | Geist says one instance per app, "in the footer or settings"; dashboard Account Settings shows a Theme section (from captured pages, unverified) | footer: 0-1; settings: ~3 | Not stated | https://vercel.com/geist/theme-switcher |
| Notion | Use system setting / Light / Dark | Not stated | Settings & members > My settings > Appearance | ~3 | Desktop and mobile | https://www.notion.com/help/appearance-settings |
| YouTube | Use device theme / Dark / Light | Not stated | Profile picture > Appearance (web); Settings > General > Appearance (mobile, third-party) | 2-3 | Similar | https://support.google.com/youtube/answer/7385323 |
| Instagram | iOS: none in-app, follows system. Android: in-app Dark mode with system default. Desktop web: "Switch appearance" in More menu | System (iOS) | Android: profile > menu > Settings > Dark mode; web: More > Switch appearance. Sources are 2019-era | iOS 0 in-app; Android ~3 | Differs by platform | https://help.instagram.com/android-app/897760233943762 (current state unverified) |
| X / Twitter | White / Dim / Lights out, plus "Use device settings"; two separate toggles (mode and shade) | Not stated | Settings and privacy > Accessibility, display and languages > Display | ~4 | Both | Third-party how-tos only, e.g. https://beebom.com/how-turn-on-dark-mode-twitter-x ; Verou notes the two-toggle design at https://lea.verou.me/blog/2026/dark-mode-toggles/ (unverified against X's own docs) |
| Discord | Light / Ash / Dark / Onyx / Sync with computer (Automatic on mobile) | Not stated | Avatar > cogwheel > Appearance. Synced across clients by default, with a "Sync Across Clients" toggle | ~3 | Desktop and mobile share a page; newer mobile can pick which light and dark theme to use when device switches | https://support.discord.com/hc/articles/207260127 |
| Raycast | Follow system appearance (default) or manual; separate theme for light and dark | System | Settings > General > Appearance; also a "Switch Theme" command (command palette) | n/a (desktop) | Desktop only | https://manual.raycast.com/themes |
| PostHog | Light / Dark / System | Not verified | Account menu (from PostHog's own blog, not current docs) | ~2-3 | Web | https://posthog.com/blog/posthog-as-a-dev-tool (location unverified) |
| Plausible | System / Light / Dark | System | Account settings > Preferences > Dashboard appearance (from mirrored docs only) | ~3 | Web | https://plausible.io/docs (not directly verified; mirrors only) |
| Stripe Dashboard | Not found | Not found | Search returned only Connect embedded-component docs, nothing on the dashboard's own setting | n/a | n/a | https://docs.stripe.com/connect/embedded-appearance-support-dark-mode (unrelated to the dashboard itself). Dashboard setting: UNVERIFIED |
| Material Design (Google) | Not retrieved: the m3.material.io page 404'd. Verou lists Material's own site as using a two-state toggle | n/a | n/a | n/a | n/a | https://lea.verou.me/blog/2026/dark-mode-toggles/ (secondhand). Material guidance: UNVERIFIED |
| Gmail, Facebook, Bluesky | Settings panel, no persistent header toggle | n/a | Settings | ~3+ | n/a | https://lea.verou.me/blog/2026/dark-mode-toggles-2/ (secondhand) |

Pattern: nearly every product I could confirm offers three choices (System plus Light plus Dark, or equivalents) and puts them in an Appearance or Preferences page two to four taps deep. A persistent header icon is rare in consumer apps. Verou could not name a well-known consumer site with one; her view is that persistent toggles appear on developer-facing sites. Vercel's Geist and developer docs sites (Tailwind, Astro etc., per Verou) are the exceptions that sit in a footer or header.

## 2. What UX research and expert guidance say

- NN/g (https://www.nngroup.com/articles/dark-mode/): "strongly recommend" letting users switch to dark mode; do not make it the default for the general population; "people rarely change defaults, but they should be able to"; use the OS dark-mode API where available; the option "should ideally be pervasive throughout all the screens". It does not address where the toggle goes.
- Apple HIG (via search summary, wording unverified): follow the system; an app-specific setting is discouraged because people must adjust more than one place. App Store Connect criteria say an in-app setting should match system functionality or offer more granular customisation, which a surface-style gallery plus theme arguably does.
- Chrome developer guidance (https://developer.chrome.com/docs/modern-web-guidance/guides/ui-components/dark-mode-toggle): follow system by default; "Most sites do not need a persistent color scheme toggle in the site UI"; if an override is needed, put it in a settings page/panel/overlay; two states in tight spaces, three explicit states (Light, Dark, System) in settings; the UI must let users return to system.
- Lea Verou, two posts (opinion, not research): tri-state toggles expose the data model; a good compact toggle is two-state (system and its opposite) with three-state logic underneath, storing an override only when it differs from system; tri-state belongs in settings panels. Her follow-up retreats further: default to system, put overrides in settings. https://lea.verou.me/blog/2026/dark-mode-toggles/ and https://lea.verou.me/blog/2026/dark-mode-toggles-2/ . Bramus's counterpoint (tri-state is safer when the OS auto-switches) is reported only through her post.
- web.dev (https://web.dev/articles/prefers-color-scheme): start from the OS signal then let users override; some users keep a dark OS but want light web pages.
- Icon-only controls: a toggle-usability study found icon-only toggles high-risk and icon-plus-text more accurate (via DeepDyve listing, abstract only, unverified in detail: https://www.deepdyve.com/lp/sage/visual-signifiers-and-user-error-quantifying-miscalibration-and-RA60aVfkff). Baymard found icons applied inconsistently led users to overlook text-only items on account dashboards (https://baymard.com/research-articles/use-icons-in-the-account-dashboard); related but not about theme toggles.
- Gap: I found no NN/g or Baymard study that measures theme-toggle discoverability or placement. Treat placement conclusions as convention plus expert opinion, not evidence.

## 3. Interaction details

- Segmented / radio with previews: GitHub (theme picker with previews), Slack and Discord (preview tiles) use these inside settings pages. Vercel's Geist says use its three-option component, not a hand-built Switch or three loose icon buttons. In a header, products use one icon button; Docusaurus cycles three states with one icon (per Verou). Cycling three states with one icon was criticised by Verou as hiding the current state.
- Persistence: Slack is per device; Discord syncs across clients by default with an opt-out; Chrome guidance uses localStorage and syncs tabs via the `storage` event. For a single-owner app with no accounts, per-device localStorage is the natural fit (the owner may want phone and desktop to differ).
- Flash of wrong theme: apply the stored value in a blocking inline script in `<head>`, not `type=module` or `defer`, wrapped in try/catch (Chrome guide). Keep `:root { color-scheme: light dark }` as the CSS base so no-JS follows the system.
- Transition: Chrome's View Transitions docs include a circular-reveal demo starting at the click point, and advise a gentler alternative rather than nothing for reduced-motion users (https://developer.chrome.com/docs/web-platform/view-transitions/same-document). None of the products above were confirmed to use it for theme switching. It is optional polish.

## 4. Accessibility and PWA specifics

- Labelling: Chrome guide suggests an icon with visually hidden action text ("Switch to dark theme"), hiding the inactive icon so it leaves the accessibility tree. For a 3-way choice use a radiogroup (or segmented control with `role="radiogroup"` and `aria-checked`/native radios); `aria-pressed` fits a single two-state button. The ARIA attribute advice is standard practice, not drawn from the fetched sources (the Chrome guide did not cover ARIA).
- System mode: use `matchMedia('(prefers-color-scheme: dark)')` with a change listener so a sunset OS switch applies live; evaluate overrides only at user action (Verou/Chrome).
- `color-scheme`: author CSS `color-scheme` beats the meta tag, so drive it from CSS/data attribute; it makes form controls and scrollbars follow the theme (web.dev).
- `theme-color`: Chromium 93+ and Safari 15+ support `media` on `<meta name="theme-color">`, first match wins, not yet settable from the manifest (web.dev). For an in-app override that disagrees with the OS, media-query tags are not enough: update the meta tag content from JS on change.
- iOS home-screen PWAs (risk): Apple Developer Forums and WebKit bug reports say `prefers-color-scheme` may not update live in a launched home-screen web app (it can stay at the launch value until relaunch), and that changing `apple-mobile-web-app-status-bar-style` at runtime does not update an installed PWA. A Safari 26 `theme-color` regression claim is unverified. Links: https://developer.apple.com/forums/thread/739154 , https://bugs.webkit.org/show_bug.cgi?id=260508 (as surfaced by search; I did not open them). Test on a real iPhone before promising live sunset switching or a status bar that tracks the in-app choice.

## 5. Grouping theme with other appearance options

- Slack, Discord, Linear, Notion, YouTube, GitHub, Raycast all place theme under an Appearance or Preferences page, alongside other display options (GitHub: theme mode, day/night themes, high contrast variants; Discord: base themes plus sync toggle; Raycast: separate themes for light and dark). Theme is not a lone control; it sits with sibling appearance settings.
- Combining a mode choice with a visual style is already normal: GitHub and Raycast pair mode (system/light/dark) with a theme selection per mode; Discord offers Light/Ash/Dark/Onyx and lets users choose which light and dark base is used when the device switches.
- No source was found on a "display options sheet" in a header specifically; that is closest to Raycast's Switch Theme command plus Settings, and GitHub's command-palette shortcut.

## 6. Learnings

1. Three-way (System / Light / Dark) in a settings surface is the dominant, confirmed pattern. Two-way toggles appear in compact UIs, and need three-state logic underneath so "System" stays reachable.
2. Default to System; products and NN/g agree defaults rarely change, so the default must be right. NN/g: do not default to dark.
3. Most consumer products bury it 2-4 taps deep; the mobile precedent (Slack, Discord, YouTube) is avatar/profile menu > settings > appearance. A persistent header toggle is rare and mostly developer-facing. No hard research exists on discoverability.
4. Preference storage is per device for most single-user web apps (localStorage); only Discord syncs by default, and offers an opt-out.
5. Flash prevention requires a blocking inline head script; CSS must work without JS via `color-scheme: light dark`.
6. On iOS home-screen PWAs, live OS-switch handling and status bar colour are unreliable; a manual in-app choice partly works around this, but the status bar and `theme-color` need real-device testing.

## 7. Recommendation for this app

Put a three-option "Theme" control (System / Light / Dark) as a segmented control inside the existing "Display options" menu, directly above or beside "Style...". Do not add a separate header icon.

- Why: it matches the confirmed Appearance-grouping pattern (theme with sibling display settings), it keeps the header uncluttered, it is already one menu away (about 2 taps on iPhone), and the segmented control shows the current state with visible text labels, avoiding the icon-only risk.
- Defaults and behaviour: default System; store in localStorage only when the user picks Light or Dark (selecting System clears the key); blocking head script to avoid flash; `color-scheme` set on `:root`; listen for `prefers-color-scheme` changes while in System; update `theme-color` meta from JS.
- Optional second step: if the owner wants one-tap access, surface the current theme as a sub-row or icon in the menu itself, not a permanent header control. Consider a View Transitions circular reveal later, guarded for reduced motion.
- Interaction between Theme and Style: the three surface styles (soft depth, frosted glass, spotlight) must each be verified in both modes; GitHub/Raycast precedent suggests theme and style are independent axes. Show the gallery in the active theme so previews are honest.

Trade-offs:
- Not a header toggle: slightly less discoverable and one extra tap. Given NN/g's "pervasive" language, the menu being in the header on every screen covers this.
- Segmented control over a two-state icon: uses more menu space, but avoids the "System unreachable" trap Verou describes and fits a settings-style surface.
- Per-device storage: phone and desktop can differ; no sync (acceptable for a single-owner app).
- iOS PWA limits: a manual choice that differs from the OS may not recolour the status bar until relaunch (unverified, needs a device test), and system-mode live switching may need an app relaunch on iOS.

## Unverified / not found
- Apple HIG exact wording (fetch returned only a title; used a search summary).
- Material Design guidance (page 404).
- Stripe Dashboard's own theme setting (nothing found).
- Instagram current in-app path (2019-era sources).
- X exact current labels (third-party only).
- PostHog and Plausible paths (secondhand or mirrored).
- Linear/Vercel/Notion defaults.
- Any NN/g or Baymard study on theme-toggle placement or discoverability (none found).
- Safari 26 `theme-color` regression.
