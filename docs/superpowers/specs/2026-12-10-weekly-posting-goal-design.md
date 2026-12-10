# Weekly posting goal: design

Date: 2026-12-10 · Status: draft for approval · Branch: `weekly-goal` (from `main` at 385000c)

## Intent

Help the owner post consistently by setting a weekly target and seeing, at a glance, how this week is going and how past weeks went. The tone is **purely statistical**: counts, met or missed, and a streak as a plain number. It exists to support consistency, not to push more posting. No praise, no nudges, no celebration, no growth-hack language. This matches PRODUCT.md ("Quiet, precise… No celebration, no growth-hack energy").

The app has one user, the account owner, so "creators" in the original brief means this one owner.

## Goals

- **Weekly target.** The owner sets a target of 1–21 posts a week. Edits take effect from the following Monday, so past and current results never change after the fact.
- **Home card (card B).** Shows "N of T" for this week, one segment per post in the goal, a seven-day dot strip (one dot per post), "K weeks met in a row", and an "Edit goal" button. Tapping the card opens the calendar.
  - Desktop (from 1024px): first tile in the right column, beside the latest-post hero.
  - Phone (below 1024px): pinned first on Home, above the latest post.
- **Mini capsule (phones only, below 640px).** Once the card has scrolled fully off the top, a small floating glass capsule appears at the top centre showing "2/3", the goal segments and "this week". It uses the nav pill's system: the same glass, motion timing and fallbacks. Tapping it opens the calendar.
- **Calendar screen (calendar A).** A month grid running Monday to Sunday, with each day's post count and a week result column ("Met 3 of 3", "Missed 1 of 3", "In progress 2 of 3", "Not tracked"). A summary row shows weeks met in a row, posts this month, and weeks met this month. It also has month navigation, "Goal T a week · Edit", a legend, and "Show as table".
- **Correct counting.** Uses the `media.posted_at` publish timestamps already stored, bucketed into days and weeks in the account's time zone. Multiple posts on one day each count toward the target. A week that is still in progress can never break the streak.

## Non-goals

- Backfilling posts from before tracking began (the owner chose "Not tracked", option B).
- Notifications, reminders, nudges, recommended posting times, or anything that schedules posts.
- Per-content-type goals (Reels vs posts), multiple goals, or goals by month.
- Removing a goal entirely. The goal can only be changed, within 1–21.
- A mini view on desktop.

## Anti-goals (a failure even if it works)

- Celebratory or motivational copy, emoji, confetti, flames, colour bursts, "Keep it up!", "Don't break your streak!".
- Colour-only meaning. Every state carries a text label or number.
- A past week's result changing because of a later goal edit.
- The current week showing "Missed" before Sunday ends, or the streak dropping mid-week.

## Constraints

- **Stack:** Cloudflare Worker with Hono, D1 (SQLite), React with TanStack Router and Query, Tailwind with DESIGN.md tokens, Vitest, and Playwright e2e.
- **DESIGN.md is the source of truth.** Use only its tokens and its never-do list: no gradients on panels, no cards inside cards, no colour-only status, and motion only from the Motion table. New motion and component rules must be added to DESIGN.md in the same piece of work (see "DESIGN.md changes").
- **Privacy:** private and behind Access. `/api/goal*` sits under the existing `/api/*` Access middleware.
- **Time zone:** Instagram doesn't expose the account's time zone, so it becomes a stored setting (see Data).

## Approaches considered

1. **The server computes (chosen).** A pure, unit-tested function in `src/shared/goal.ts` turns publish times, goal history, time zone and tracking start into per-day counts, per-week statuses and the streak. The worker serves the results and the web app only displays them. This matches the existing split (the worker computes, the web side renders) and keeps the phone light.
2. **The browser computes.** The server sends raw timestamps and goal history, and the browser derives everything. Rejected: it ships every post timestamp to the phone and duplicates logic in the UI layer.

Both store the goal as a **history of changes**, so each week is judged against the target that applied to it.

## Decided by the owner

| Decision | Choice |
|---|---|
| Weeks before tracking | Shown as **Not tracked**. No backfill. |
| Time zone | A stored setting that defaults to the device's zone. Weeks start on **Monday**. |
| Tone | Purely statistical. No growth-hack or celebration energy. |
| How it's built | Approach 1: the server computes. |
| Rules | The first-ever goal applies to the current week. Later edits apply from next Monday. Streak rule as below. Not-tracked rule as below. Changing the time zone regroups all history. The goal range is 1–21. |
| Home card | **Card B** (number, goal segments, day-dot strip). |
| Placement | Desktop: top of the right column. Phone: pinned first on Home. |
| Phone mini view | **Floating glass capsule** at the top centre, using the nav pill's system. |
| Calendar | **Calendar A** (month grid with a week result column). |

Approved mockups (injected into the live demo on `main`):
- Home on desktop: `assets/2026-12-10-weekly-posting-goal/home-desktop.png`
- Home on phone, at the top: `home-phone-top.png`
- Home on phone, scrolled, showing the capsule: `home-phone-capsule.png`
- Calendar on desktop: `calendar-december-desktop.png` and `calendar-november-desktop.png`
- Calendar on phone: `calendar-november-phone.png`

## Rules (binding)

- **Week:** Monday 00:00 to the next Monday 00:00 in the account's time zone. Use wall-clock dates, so 23- and 25-hour days at a DST change are handled. Weeks and days are identified by local ISO dates (`YYYY-MM-DD`; a week by its Monday).
- **Count:** each `media` row of the account whose `posted_at` falls inside the day or week counts as 1, whatever its type (posts, Reels, carousels). Two posts on one day count as 2.
- **Goal history:** rows of `(effective_week, target)`. The target for week W is the row with the greatest `effective_week ≤ W`. If there is none, the week has **no goal**.
  - The first-ever save has `effective_week` = the current week.
  - Every later save has `effective_week` = next week's Monday. Saving again in the same week replaces that pending row.
  - Saving the same target as the current one, while a different target is pending, deletes the pending row, which cancels the change.
- **Tracking start:** `account.created_at`. The **first tracked week** is the first Monday on or after the local date of tracking start. If tracking began exactly at Monday 00:00, that week counts.
- **Week status:**
  - `not_tracked`: the week is before the first tracked week. Posts still show, greyed, and don't count.
  - `future`: the week starts after today.
  - `no_goal`: the week is tracked, but no goal applied to it.
  - `in_progress`: the current week, if not yet met.
  - `met`: the week is finished, or is the current week, and its count is at or above its target. The current week turns `met` as soon as the count reaches the target.
  - `missed`: the week is finished and its count is below its target.
- **Streak:** walk back from the most recent finished week and count consecutive `met` weeks, stopping at the first week that isn't `met`. Then add 1 if the current week is already `met`. An `in_progress` current week adds nothing and never breaks the streak. A `no_goal` or `missed` week ends the streak, and `not_tracked` weeks are never reached past the first tracked week.
- **Month of a week (my call, builder check):** a week that spans two months belongs to the month holding its **Thursday** (the ISO 8601 rule, so it's the month with most of its days). The week of Mon 30 Nov to Sun 6 Dec is a December week. The grid still shows it in both months. In November it has a "Week" cell showing its status, but it doesn't count toward November's summary.
- **Before any goal is saved (my call, builder check):** the server buckets days in the saved zone if one exists. Otherwise it uses the `tz` query parameter, which the web app always sends with its device zone, and falls back to UTC if that is missing or invalid. The first save stores the zone, so nothing moves unless the owner picks a different one.
- **Current week not yet tracked (my call, builder check):** this only happens on a fresh install or a demo reset, because tracking began in November. If the first goal is saved in a week that isn't tracked, it takes effect from the first tracked week, and the helper line reads "Applies from Mon 14 Dec." The card shows the count with the line "Counting starts Mon 14 Dec" and no segments, and the capsule does not appear.
- **Time zone change:** all history is regrouped into the new zone's days and weeks on the next read. Goal `effective_week` values stay as stored. The edit sheet says: "Changing the time zone regroups all past posts into that zone's days and weeks."

## Data

Migration `0008_weekly_goal.sql`:

```sql
ALTER TABLE account ADD COLUMN time_zone TEXT; -- IANA name, e.g. 'America/Toronto'; NULL until the first goal save
CREATE TABLE weekly_goal (
  account_id     INTEGER NOT NULL,
  effective_week TEXT    NOT NULL, -- local Monday, 'YYYY-MM-DD'
  target         INTEGER NOT NULL CHECK (target BETWEEN 1 AND 21),
  set_at         INTEGER NOT NULL, -- epoch ms
  PRIMARY KEY (account_id, effective_week)
);
```

The existing index `media_posted ON media(posted_at)` covers the range reads.

## Computation (`src/shared/goal.ts`, pure, no I/O)

The inputs are: post timestamps (epoch ms), goal rows, an IANA time zone, tracking start (epoch ms), `now` (epoch ms), and the requested range. Suggested exports, where the builder picks the final names:

- `localDate(t, tz)`
- `weekStart(date)`
- `addDays(date, n)`
- `weekStatus(...)`
- `summariseWeek(...)`
- `summariseMonth(...)`
- `streak(...)`

Use `Intl.DateTimeFormat` with `timeZone`, the same technique as `src/shared/schedule.ts` uses for Pacific time, generalised to any zone. Never use fixed 24-hour arithmetic across a DST boundary.

The worker loads the account's posts with a single query, `SELECT posted_at FROM media WHERE account_id = ?`. This is one owner's history (hundreds of rows), so loading it all for the streak is fine. Revisit if it passes about 5,000 rows.

## API (in `src/worker/api.ts`; types in `src/shared/api-types.ts`)

- Both GETs accept an optional `tz` (the device zone), used only while no zone is saved (see Rules).
- `GET /api/goal` serves the Home card and the capsule:
  `{ timeZone: string | null, target: number | null, pending: { target: number, from: string } | null, week: { start: string, days: { date: string, count: number, future: boolean, today: boolean }[], total: number, target: number | null, status: WeekStatus }, streak: number }`.
  - `target` is the current week's target.
  - When no goal has ever been set, `target` and `week.target` are `null` and `week.status` is `'no_goal'`.
- `GET /api/goal/month?m=YYYY-MM` serves the calendar. It returns:
  - `{ month, weeks, summary, streak, trackingStart, prev, next }`
  - `weeks` is a list of `{ start, days: { date, count, inMonth, future, today, tracked }[], total, target, status }`, covering every Monday-start week that overlaps the month.
  - `summary` is `{ posts, weeksMet, weeksCounted }`. `posts` counts in-month days only. A week is counted in the month that holds its **Thursday**, and `weeksCounted` covers only finished, tracked weeks that had a goal.
  - `prev` and `next` are month strings or `null`. `next` is `null` for the current month, and `prev` is `null` for the month of the first post or of tracking start, whichever is earlier.
  - It returns 400 for a malformed `m`.
- `PUT /api/goal` with the body `{ target: number, timeZone: string }`:
  - It checks that `target` is an integer from 1 to 21 and that `timeZone` is accepted by `Intl.DateTimeFormat`. Otherwise it returns 400 `{ error: 'bad_target' | 'bad_time_zone' }`.
  - It writes `account.time_zone` and inserts or replaces the goal row following the Rules, then returns the new `GET /api/goal` body.
- Demo mode works the same way (my call, builder check).
  - `scripts/seed-demo.ts` moves `account.created_at` back to about 5 weeks ago. It seeds a goal of 3 from the first tracked week, a time zone of `America/Toronto`, and enough posts that:
    - the tracked weeks include met, missed, multi-post days and a run of at least 3 met weeks;
    - one or two weeks before `created_at` show as Not tracked.
  - The new posts are full demo posts (`media` plus snapshots, through the existing generator).
  - The demo e2e assertions that depend on the post count or baselines (`demo.spec.ts`, `views-over-time.spec.ts`) are updated in the same task. Those changes are expected, not a regression.

## UI

### Home card (`src/web/home/GoalTile.tsx`)
Follow `home-desktop.png` and `home-phone-top.png`.
- **Content:**
  - The label "Posts this week".
  - The metric "N" with "of T" as a unit, using the tight display numerals.
  - "K weeks met in a row" in `--ink-2`, or "No weeks met yet" when K is 0.
  - T goal segments (8px, radius 999, filled `--ink`, empty `--ink` at 10%). Above 7, the segments get thinner, so use a gap of 2px. Above 14, show a single bar filled to N/T instead.
  - The day strip, Monday to Sunday: one 8px `--ink` dot per post, stacked. Above 3 posts on a day, show 2 dots plus a small "+n". Future days show a dashed outline dot. Today's label is `--ink`, weight 650, and underlined.
- **Pending change:** when one exists, a line "3 from Mon 15 Dec" in `--ink-3`.
- **Interaction:**
  - The whole tile links to `/goal`. Use a stretched link on the title, not a wrapping `<a>`, so it never nests a button.
  - "Edit goal" is a separate button above the stretched link, and it opens the edit sheet.
  - The tile has press feedback (scale .97) per DESIGN.md.
- **States:**
  - Loading: a skeleton tile.
  - Error: a compact inline error with Retry, in the tile.
  - No goal ever set: the label "Weekly posting goal", the line "Set a target to see each week's count.", and a primary "Set goal" button that opens the edit sheet. No capsule appears in this state.
- **Placement:**
  - From 1024px: the first child after the hero in the grid, with the hero spanning one more row (`row-span-5`).
  - Below 1024px: first on Home (`order: -1`), before the hero.
  - Make sure any new Tailwind classes are actually generated. The mockup showed `lg:row-span-5` was not in the build.
- **Accessible name:** "Posts this week: 2 of 3. 3 weeks met in a row. Open calendar". Each day reads as "Tuesday, 2 posts".

### Mini capsule (`src/web/home/GoalCapsule.tsx`, phones only)
Follow `home-phone-capsule.png`.
- **Content:** "2" plus a small "/3", the goal segments (40px wide, 5px tall), and "this week".
- **Shape:** height 40px. A 44px hit area, padded with transparent margin.
- **Glass:** reuse the nav pill's glass recipe (`.pill-glass` values: 45% fill, 7px blur, saturate 180%, ring and highlight). It inherits the owner's contrast exception. It goes solid under `prefers-reduced-transparency` and gets an outline under `prefers-contrast: more`, exactly like the pill.
- **Position:** fixed at the top centre, at `env(safe-area-inset-top) + 10px`. Centre it with auto margins and `width: max-content`, not a percentage translate (see the pill's Safari note). z-index 40.
- **Behaviour:**
  - It shows when the Home card has fully left the viewport through the top. Use an IntersectionObserver on the card, with `!isIntersecting && boundingClientRect.top < 0`.
  - It hides when the card re-enters. It stays visible while scrolling in both directions (no "shy" mode).
  - It shows only on `/` and below 640px. Landscape phones at or above 640px have the desktop header, so there's no capsule.
- **Motion:** opacity 0→1 and translateY(-8px)→0, 320ms `--ease-out`, the same timing as the pill shrink. Under reduced motion it changes instantly. While hidden it is `inert` and `aria-hidden`.
- **Link:** it is a link to `/goal` with the accessible name "Posts this week: 2 of 3. Open calendar".

### Calendar screen (route `/goal`, search param `m=YYYY-MM`, default the current month; `src/web/routes/goal.tsx`)
Follow `calendar-december-desktop.png`, `calendar-november-desktop.png` and `calendar-november-phone.png`.
- **Header:**
  - A "← Home" link.
  - Previous and next month buttons, disabled at the limits from the API.
  - The title "December 2026", at 1.25rem weight 650.
  - The button "Goal 3 a week · Edit", which opens the edit sheet. When a change is pending it reads "Goal 3 a week · 4 from Mon 15 Dec · Edit".
- **Summary row (metrics):** "Weeks met in a row" K. "Posts this month" N. "Weeks met this month" X, with the unit "of Y finished" (Y = `weeksCounted`). There is no "tracked" variant. The November mockup's "2 of 3 tracked" is wrong under these rules: November would read "2 of 2 finished", because the 30 Nov week belongs to December.
- **Grid:** a `<table>` with columns Mon–Sun plus "Week". Each day cell shows the date at top left and the count at bottom right (bold, tabular, hidden when 0).
- **Cell fills (ink tints only, no signal colour):**
  - 0 posts: `--ink` at 4%.
  - 1 post: `--ink` at 14%.
  - 2 or more posts: `--ink` at 28%.
- **Other cell states:**
  - Today: a 2px `--ink` inset ring.
  - Future: transparent with a 1px `--line` inset ring.
  - Not tracked: transparent with a 1px dashed `--ink-3` outline at 50%. Its count is shown in `--ink-3`. Use **no hatch**, because hatching is a gradient and DESIGN.md bans those.
  - Out-of-month days: transparent with a muted date, but their counts still show, so the week totals visibly add up.
- **Week result column:** a status pill plus "N of T".
  - Met: `--signal-soft` with `--signal-text`.
  - Missed: `--ink` at 8% with `--ink-2`.
  - In progress: a 1px `--ink-3` ring.
  - Not tracked: a 1px `--line` ring with `--ink-3`.
  - No goal: plain text "No goal" in `--ink-3`.
  - Future: empty.
  - Below 640px, the pill stacks above "N/T", and "Not tracked" becomes plain small text (`calendar-november-phone.png`).
- **Legend:** "No posts", "1 post", "2 or more", plus "Not tracked: before the first full week of capture" when it appears in the month, and a "Show as table" toggle.
- **Table view:** a plain list of weeks, one per row: week dates, the posts on each day, total, target and status in words. It is the accessible alternative that DESIGN.md requires for charts.
- **Keyboard and screen reader:** each day cell has a name like "Tuesday 8 December, 2 posts". Each week result has a name like "Week of 7 December: in progress, 2 of 3".
- **States:**
  - Loading: a skeleton grid.
  - Error: `QueryError` with Retry.
  - No goal ever set: the grid still shows counts, the week column shows "No goal", and the header shows "Set goal".
- **Navigation:** the nav pill keeps Home selected. This is a Home sub-screen, so no new tab.

### Edit sheet (reuse `src/web/components/BottomSheet.tsx`)
- **Title:** "Weekly posting goal".
- **Target:** a stepper (−/+ buttons, 44px targets) with a number field, 1–21.
- **Time zone:** a select of `Intl.supportedValuesOf('timeZone')`. It defaults to the saved zone, or to the device's zone if none is saved. The note under it reads: "Changing the time zone regroups all past posts into that zone's days and weeks."
- **Helper line:**
  - Before the first goal: "Applies from this week."
  - Otherwise: "Applies from Mon 15 Dec. This week stays at 3."
- **Buttons:** primary "Save" and secondary "Cancel".
- **Saving:**
  - The save is a mutation that invalidates `goal` and `goal/month`.
  - While saving, the Save button is disabled with the text "Saving…".
  - If the save fails, an inline error appears in `--bad` text, the sheet stays open, and the entered values are kept.

### Copy rules
- **Use only factual words:** Met, Missed, In progress, Not tracked, No goal, "weeks met in a row".
- **Never use:** "streak" as a label, "great", "keep going", "don't break", "!", or emoji. The word "streak" can stay in code identifiers only.

## DESIGN.md changes (same piece of work)

- **Components:** add the goal tile (segments, day dots), the goal capsule (it shares the pill glass and inherits its contrast exception), the calendar grid with its tints and cell states, and the week status pills.
- **Colour roles:** widen `--signal-soft` / `--signal-text` to include the "Met" status pill. It is always paired with the word "Met".
- **Motion table:** add "Goal capsule in/out: 320ms ease-out, opacity and translateY(-8px). Instant under reduced motion."
- **Home layout:** the bento now includes the goal tile, first in the right column from 1024px and first on Home below it.

## Testing (proves behaviour, not just coverage)

### Unit (`tests/shared/goal.test.ts`)
- **Day and week boundaries:**
  - Posts at 23:59 and 00:01 local fall into different days.
  - Monday 00:00 starts a new week.
- **DST weeks:** America/Toronto and Europe/London across spring-forward and fall-back.
- **Time zones:** a zone ahead of UTC, such as Pacific/Auckland, changes which day a post lands on.
- **Counting:** 2 and 3 posts on the same day both count toward the target.
- **Goal history:**
  - The first goal applies to the current week.
  - An edit mid-week leaves this week's target unchanged and applies from next Monday.
  - Two edits in one week: the last one wins.
  - Reverting to the current target cancels the pending change.
- **Streak:**
  - Three finished met weeks with an in-progress current week gives 3.
  - Same, but the current week is already met: 4.
  - A missed week in the middle ends the count.
  - A `no_goal` week ends it.
  - Not-tracked weeks are never counted.
- **Before a zone is saved:** the server uses `tz`, and falls back to UTC when it's missing or invalid.
- **Not-yet-tracked current week:** the first goal applies from the first tracked week.
- **Tracking start:** midweek start makes the first tracked week the next Monday; an exact Monday 00:00 start counts that week.
- **Month summary:**
  - A week is counted in the month of its Thursday. Test Mon 30 Nov 2026, which belongs to December.
  - Out-of-month days don't add to `posts`.
  - `prev` and `next` limits are correct.

### Worker (`tests/worker/goal.test.ts`)
- **Endpoint shapes**, including the no-goal state.
- **PUT validation:** 0, 22, 2.5, "abc", and a bad time zone all return 400.
- **First save, then a second save:** the rows are written with the right `effective_week`.
- **Access:** `/api/goal*` is behind Access, like the other `/api/*` routes.

### E2E (`tests/e2e/weekly-goal.spec.ts`)
- **Home desktop:** the tile sits first in the right column.
- **Home phone:** the tile sits first, the capsule appears after scrolling past it and hides when scrolling back, and tapping it opens `/goal`.
- **Editing:** "Edit goal" sets a new target and the pending line appears.
- **Calendar:** month navigation, and the November-style not-tracked weeks.
- **Table view:** the toggle works.
- **Reduced motion:** the capsule appears instantly.
- **Console:** no errors.

### UI verify loop (UI-WORKFLOW)
- Screenshots at 1440 and 390, in light and dark, in all three surface styles.
- States: no goal, loading, error, a long target (21), and a busy day (5 posts).

## Left to the builder
- Final function and type names, and component file splits beyond those named.
- The exact query shape. Keep a single read of `posted_at` per request.
- The stepper and number-field implementation details.
- The skeleton shapes.

## Later (not this branch)
- A desktop mini view, if it's ever wanted.
- Backfilling pre-tracking history (option A from brainstorming).
- Goals per content type.
