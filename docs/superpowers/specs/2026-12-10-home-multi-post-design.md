# Home: one card per tracked post (short design)

Approved in chat 2026-12-10.

## Intent
The user often posts more than once in a day or within the same 48 h. Home only shows the newest post, so the others
are invisible until they open the Posts list. Home should show every post still being tracked, one after another,
each recognisable at a glance.

## Current state
- `src/web/routes/index.tsx` renders `posts.data[0]` only: `HeroTile` + `NonFollowerTile`, `CaptureTile`,
  `FollowersTile`, `AudienceTile` in a 12-col bento grid.
- "Tracking" = `status !== 'complete'` (post under 48 h, `src/web/charts/quality.ts` `postStatus`).
- `PostSummary.thumbnailUrl` already exists; `src/web/components/Thumb.tsx` renders it with a type-label fallback.
- Parallel work: branch `weekly-goal` adds `<GoalTile />` (support column, `lg:col-span-4`) to the same grid and
  replaces the hero's `lg:row-span-4` with a `.home-hero` class in `styles.css`.

## Change list
| Keep | Change | Add | Remove |
|---|---|---|---|
| Hero card content: views metric, vs-usual chip, compact views graph **including its gap shading**, caption, posted time, Open post link; Followers tile; Audience tile; weekly-goal's Goal tile | One hero card becomes one card per tracked post, newest first | Post thumbnail beside each card's caption | Non-followers % tile and Capture/gaps tile from Home (both remain on the post page) |

## Design
- **Which posts:** every post with `status !== 'complete'`, newest first. If none, fall back to the newest post
  (today's behaviour). Empty account → existing empty state.
- **Layout, desktop (lg):** two columns. Left (8 col): the post cards stacked vertically. Right (4 col): support
  tiles (Goal when it lands, Followers, Audience), `position: sticky` so they stay visible while scrolling the cards.
- **Layout, phone:** single column: post cards, then Followers, then Audience (Goal placement follows the
  weekly-goal branch's own rule, "first on phone").
- **Card:** existing `HeroTile` plus a `Thumb` (about 56 px) next to the caption. Each card fetches its own
  detail via `usePost(id)`. Heading ids must be unique per card (currently a fixed `latest-heading`).
- **Heading text:** the first/newest card keeps today's heading logic; other cards use the same `heroModel` heading.

## Approaches
1. **New `home/TrackingPosts.tsx` list component, minimal `index.tsx` edit (chosen).** Keeps the collision surface
   with `weekly-goal` to the hero slot of `index.tsx`.
2. Rewrite `index.tsx` grid inline. Rejected: bigger textual overlap with `weekly-goal`.
3. Horizontal swipe carousel. Rejected: the user asked to scroll one after another.

## Collision handling
Build on `main` in the `multi-post` worktree. Touch only the hero slot and the removed tiles in `index.tsx`.
Before finishing, rebase onto `weekly-goal` if it has merged to `main` and put `GoalTile` at the top of the right
column; if it hasn't merged, note the expected two-line conflict in the PR.

## Left to the builder
Thumbnail exact size within the type/spacing scale in `DESIGN.md`; sticky offset relative to the floating nav.
