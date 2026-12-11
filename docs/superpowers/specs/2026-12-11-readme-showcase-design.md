# Inkling README showcase and profile card: design

Status: approved in chat, 2026-12-11. Size: small change (short design).

## Intent
Get Inkling onto Isaac's GitHub profile (`personalisaacw/personalisaacw`) as a featured project, and turn the Inkling README into a landing page that **shows** the product: real screens, annotated so a visitor understands each feature in seconds. It should look professional, like a product launch page. Later the repo becomes public and cloneable, so the same README also has to lead a creator into running it themselves.

Audience: people visiting the profile (recruiters, developers), then creators who want to self-host.

## Goals
- A profile card cover that matches the existing card template (1200×630 cover, title, one-line pitch, links row, `<sub>` stat line).
- A README that leads with visuals: cover hero, then one annotated screen per feature, then "Run it yourself", then the technical detail.
- Light and dark image variants so images match the visitor's GitHub theme (`<picture>` + `prefers-color-scheme`, as the profile banner already does).
- Images regenerate from a script, so new features can be re-shot instead of hand-edited.
- Rename "Gram Dash" to "Inkling" in `README.md` and `PRODUCT.md`.

## Non-goals
- The animated demo clip (approach B). It comes later and is not part of this round.
- Making the repo public. Rewriting `docs/SETUP.md` (that's on the `beginner-setup-guide` branch).
- Any change to app behaviour or UI.

## Anti-goals
- Fake or mocked-up UI. Every screen is the real app in demo mode.
- Anything showing Isaac's real account data.
- Generic SaaS marketing look: no gradient text, no emoji icons, no stock illustration. The ink and teal brand from `DESIGN.md` carries the look, with the Inkling mark (`src/web/components/brand/markPaths.ts`) drawn as generated, never redrawn.
- Pushing the profile change before Isaac says so (the private repo would 404 for visitors).

## Approaches
- **A. Annotated product shots (picked).** Real screens in device frames with ink and teal callouts, static PNGs. Sharp, professional, cheap to keep updated.
- B. A plus an animated "simulate new post" clip. Shows "live" best, but GIFs are heavy and blurry. Deferred to a later round.
- C. Plain screenshots. Rejected: reads as a dev project, not a polished product.

## Decided
- **Profile cover = mockup A "Launch shot"** (mockup source: `.superpowers/brainstorm/*/content/cover-directions.html`): dark `#0B101B` field with a soft teal glow top-right, the mark and "Inkling" wordmark top-left, the headline "Know in the first hour whether a post is taking off.", a one-line sub, two quiet chips ("Cloudflare free tier", "Installable on iPhone"), a browser-framed desktop Home screen on the right, a phone-framed mobile Home overlapping its lower-left, and three teal callout pills with leader lines and target dots ("0.9× vs your usual post", "Weekly posting goal", "Live views, by the minute"). The cover stays dark in both themes, like the other profile covers.
- **README feature tour = mockup B's "annotated phone" treatment**: one framed screen with 2–3 callout pills pointing at parts of it, per feature:
  1. Live first hour: views by the minute vs your usual (phone, Home mid-first-hour)
  2. Who's watching: follower vs non-follower split (phone, live chart split)
  3. Why it worked: per-post stats and drivers (laptop frame, post detail)
  4. Growth: followers gained after each post (phone, Growth)
  5. Weekly goal and streak (phone, Home goal tile or /goal)
- **README order:** hero cover + title + pitch + "Set it up yourself" link → "What it does" tour → "Run it yourself" (demo in two commands, link to `docs/SETUP.md`) → "How it works" (short architecture) → existing scripts table.
- **Live first-hour demo state:** add a demo seed scenario with a post partway through its first hour, so the live chart with follower/non-follower lines can be captured. Demo-only, no effect on the real app.
- **Profile card:** replaces the **Reel Intelligence** card in the 2×2 table. Links to `https://github.com/personalisaacw/inkling`. Pitch line and `<sub>` stat line drawn from real behaviour (for example: every minute of the first hour captured; runs on Cloudflare's free tier).
- **Rename** Gram Dash → Inkling in `README.md` and `PRODUCT.md`.

## Constraints
- GitHub README rendering: no custom CSS or JS. Images must be self-contained files in the repo, referenced by relative path. Layout via plain Markdown plus the small HTML subset GitHub allows (`<picture>`, `<table>`, `<img width>`, `<sub>`).
- Images at 2× pixel density, compressed so the README stays light (aim under roughly 400 KB per image).
- Callout text must stay readable when the cover shows at about 430 px wide on the profile (pill text at least about 20 px at 1200 wide).
- Demo server port 8787 is often in use by other worktrees; scripts must accept a port (e.g. `E2E_PORT`).

## Left to the builder (my calls, flagged)
- Where the generator lives (suggest `scripts/showcase/`) and image output path (suggest `docs/showcase/`).
- Composition method: HTML templates rendered to PNG by Playwright is the expected route.
- Exact callout wording beyond the three cover pills, kept short and plain.
- How the live first-hour scenario is selected (e.g. a seed flag), as long as the default demo is unchanged.
- How the profile repo change is staged (a branch in `personalisaacw/personalisaacw`, not pushed to its default branch without Isaac's go-ahead).
