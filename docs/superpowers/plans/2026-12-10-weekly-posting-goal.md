# Weekly Posting Goal Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A weekly posting target with a Home card (card B), a phone-only floating mini capsule, and a month calendar screen, all computed from stored publish timestamps in the account's time zone.

**Architecture:** A pure module `src/shared/goal.ts` holds every rule: dates, weeks, statuses, streak, month summary and goal edits. The worker reads posts and goal rows from D1, calls that module, and serves `/api/goal`, `/api/goal/month` and `PUT /api/goal`. The web side has a pure view-model (`src/web/goal/goalModel.ts`) for copy and shapes, plus thin React components that render it.

**Tech Stack:** Cloudflare Worker + Hono + D1, React 19 + TanStack Router/Query, Tailwind with DESIGN.md tokens, Vitest (node project for `tests/shared` and `tests/web`, workers pool for `tests/worker`), Playwright e2e against `npm run demo:ci`.

**Spec:** `docs/superpowers/specs/2026-12-10-weekly-posting-goal-design.md`. Read it before any task. Its **Rules** section is binding. Its screenshots in `docs/superpowers/specs/assets/2026-12-10-weekly-posting-goal/` are the visual target.

## Global Constraints

- **Commit identity:** commit as `Isaac Wang <personalisaacw@gmail.com>` only. Check `git config --show-origin --get-all user.email` before the first commit. No `Co-Authored-By: Claude`, no "Generated with Claude Code", and no session links in any commit message.
- **Goal target:** an integer from 1 to 21.
- **Weeks:** run Monday 00:00 to Monday 00:00 in the account's time zone. Days and weeks are local ISO dates (`YYYY-MM-DD`), and a week is identified by its Monday.
- **Allowed status words:** Met, Missed, In progress, Not tracked, No goal, "weeks met in a row".
- **Banned words and characters:** "streak" (in UI text), "great", "keep going", "don't break", "!", and emoji.
- **Visual rules:** DESIGN.md tokens only. No gradients (the not-tracked cells use a dashed outline, not a hatch), no colour-only status, no cards inside cards.
- **Motion:** the capsule uses `opacity` plus `translateY(-8px)`, 320ms `var(--ease-out)`, and is instant under `prefers-reduced-motion: reduce`.
- **Capsule glass:** the same recipe as `.pill-glass` (45% fill, 7px blur, saturate 180%), and solid under `prefers-reduced-transparency` / `prefers-contrast: more`.
- **Tailwind:** check that any new Tailwind class is actually emitted. An arbitrary or new class such as `lg:row-span-5` was missing from the build in the mockup. Prefer plain CSS in `styles.css` for layout rules that are new.
- **Regressions:** run `npm test` and `npm run typecheck` after every task. Run `npm run test:e2e` after tasks that touch the UI or the seed.

## Review Focus

1. **Posts at local midnight and on DST change days.** A post at Sun 23:59 and one at Mon 00:01 belong to different weeks, and the 25-hour fall-back Sunday still has one date. → Task 1 tests.
2. **More posts than the goal, or a busy day.** 5 of 3 is Met with every segment filled (no overflow segments). A day with 5 posts shows 2 dots and "+3". A target of 21 shows a single filled bar. → Task 5 tests.
3. **Odd calendar requests.** `m=2026-13`, `m=abc` and a missing `m`: the first two return 400, and a missing `m` means the current month. A month before the first data or after the current month is still answered, with `prev` and `next` clamped. → Task 3 tests.
4. **Travelling (device zone differs from the saved zone).** Reads use the saved zone and ignore `tz`. The sheet preselects the saved zone, not the device zone. → Task 3 and Task 5 tests.
5. **The capsule must never get stuck.** It never shows when the card is still on screen. It is gone when leaving `/`, on screens of 640px or wider, and in the no-goal state. → Task 7 e2e.

## Task order and parallelism

- Task 1 → Task 2 → Task 3 → Task 4 (in sequence).
- Task 5 needs Task 3.
- Task 6 and Task 8 both need Task 5, and **can run in parallel**.
- Task 7 needs Task 6.

---

### Task 1: Local date primitives

**Files:**
- Create: `src/shared/goal.ts` (the date section)
- Test: `tests/shared/goal-dates.test.ts`

**Interfaces:**
- Produces:
  - `type LocalDate = string`
  - `isValidTimeZone(tz: string): boolean`
  - `localDate(t: number, tz: string): LocalDate`
  - `addDays(d: LocalDate, n: number): LocalDate`
  - `weekday(d: LocalDate): number` (Mon=0 … Sun=6)
  - `weekStart(d: LocalDate): LocalDate`
  - `monthOfWeek(monday: LocalDate): string` ('YYYY-MM', Thursday rule)
  - `firstTrackedWeek(trackingStart: number, tz: string): LocalDate`
  - `countByDay(postTimes: number[], tz: string): Map<LocalDate, number>`

- [ ] **Step 1: Write the failing tests** in `tests/shared/goal-dates.test.ts`:
  - `localDate`:
    - `localDate(Date.UTC(2026,11,8,4,59), 'America/Toronto') === '2026-12-07'`
    - `localDate(Date.UTC(2026,11,8,5,1), 'America/Toronto') === '2026-12-08'`
    - `localDate(Date.UTC(2026,11,7,11,30), 'Pacific/Auckland') === '2026-12-08'`
  - **DST:**
    - Toronto fall-back on 2026-11-01. 00:30 and 23:30 local are both `'2026-11-01'`. Build these from UTC 04:30 and 2026-11-02 04:30Z.
    - London spring-forward on 2026-03-29. 2026-03-29T23:30Z is `'2026-03-30'`.
  - `addDays`:
    - `addDays('2026-11-30', 1) === '2026-12-01'`
    - `addDays('2026-03-29', 1) === '2026-03-30'`
    - `addDays('2026-01-01', -1) === '2025-12-31'`
  - `weekday` and `weekStart`:
    - `weekday('2026-12-07') === 0` and `weekday('2026-12-13') === 6`
    - `weekStart('2026-12-10') === '2026-12-07'` and `weekStart('2026-12-07') === '2026-12-07'`
  - `monthOfWeek`:
    - `monthOfWeek('2026-11-30') === '2026-12'`
    - `monthOfWeek('2026-11-23') === '2026-11'`
    - `monthOfWeek('2026-12-28') === '2026-12'` (its Thursday is 31 Dec)
  - `firstTrackedWeek`:
    - Midweek, Thu 2026-11-12 10:00 Toronto, gives `'2026-11-16'`.
    - Exactly Mon 2026-11-16 00:00 Toronto (`Date.UTC(2026,10,16,5,0)`) gives `'2026-11-16'`.
    - Mon 2026-11-16 00:01 Toronto gives `'2026-11-23'`.
  - `countByDay`:
    - Three posts on Tue 2026-12-08 (Toronto) and one on 12-10 give a map with `'2026-12-08' → 3` and `'2026-12-10' → 1`.
    - Sun 23:59 and Mon 00:01 land on different keys.
  - `isValidTimeZone`:
    - `'America/Toronto'` and `'UTC'` are true.
    - `'Mars/Olympus'` and `''` are false.

- [ ] **Step 2: Run** `npx vitest run tests/shared/goal-dates.test.ts`. Expected: FAIL (module not found).

- [ ] **Step 3: Implement** the signatures above in `src/shared/goal.ts`.
  - `localDate` uses a cached `Intl.DateTimeFormat('en-CA', { timeZone, year:'numeric', month:'2-digit', day:'2-digit' })` per zone, which formats as `YYYY-MM-DD`.
  - `addDays`, `weekday` and `weekStart` are pure calendar arithmetic through `Date.UTC` on the date parts. They never touch a zone, so DST can't affect them.
  - `isValidTimeZone` tries to construct the formatter and catches `RangeError`. Empty string is false.
  - `firstTrackedWeek`: let `d = localDate(t)`. If `weekday(d) === 0 && localDate(t - 1, tz) !== d`, return `d`. Otherwise return `addDays(weekStart(d), 7)`.

- [ ] **Step 4: Run** `npx vitest run tests/shared/goal-dates.test.ts`. Expected: PASS.

- [ ] **Step 5: Commit** with the message `feat(goal): local date and week primitives`.

---

### Task 2: Goal rules (status, streak, month, edits)

**Files:**
- Modify: `src/shared/goal.ts` (the rules section)
- Test: `tests/shared/goal-rules.test.ts`

**Interfaces:**
- Consumes: Task 1.
- Produces:
  - `type WeekStatus = 'not_tracked' | 'future' | 'no_goal' | 'in_progress' | 'met' | 'missed'`
  - `interface GoalRow { effectiveWeek: LocalDate; target: number }`
  - `interface DaySummary { date: LocalDate; count: number; future: boolean; today: boolean; tracked: boolean; inMonth: boolean }` (`inMonth` is `true` outside month views)
  - `interface WeekSummary { start: LocalDate; days: DaySummary[]; total: number; target: number | null; status: WeekStatus }`
  - `interface GoalContext { counts: Map<LocalDate, number>; goals: GoalRow[]; today: LocalDate; firstTracked: LocalDate }`
  - `buildContext(i: { postTimes: number[]; goals: GoalRow[]; tz: string; trackingStart: number; now: number }): GoalContext`
  - `targetFor(week: LocalDate, goals: GoalRow[]): number | null`
  - `summariseWeek(week: LocalDate, ctx: GoalContext, month?: string): WeekSummary`
  - `streak(ctx: GoalContext): number`
  - `summariseMonth(month: string, ctx: GoalContext): { weeks: WeekSummary[]; summary: { posts: number; weeksMet: number; weeksCounted: number } }`
  - `monthNav(month: string, ctx: GoalContext, earliestPost: LocalDate | null): { prev: string | null; next: string | null }`
  - `pendingGoal(ctx: GoalContext): { target: number; from: LocalDate } | null`
  - `planGoalEdit(target: number, ctx: GoalContext): { upsert: GoalRow | null; deleteWeeks: LocalDate[] }`

- [ ] **Step 1: Write the failing tests** in `tests/shared/goal-rules.test.ts`.
  - **Fixtures:** build them with a helper `ctx({ today, firstTracked, goals, perDay })`, where `perDay` is `Record<LocalDate, number>`. That way the tests don't depend on Task 1's zone code. Use today = `'2026-12-10'` (a Thursday) unless stated.
  - `targetFor`:
    - With goals `[{effectiveWeek:'2026-11-16',target:3},{effectiveWeek:'2026-12-14',target:4}]`, `'2026-12-07' → 3` and `'2026-12-14' → 4`.
    - `'2026-11-09' → null`.
  - **Statuses** (firstTracked `'2026-11-16'`, goal 3 from `'2026-11-16'`):
    - Week `'2026-11-09'` is `not_tracked`, even with 2 posts.
    - Week `'2026-12-14'` is `future`.
    - Week `'2026-11-23'` with 3 posts is `met`.
    - Week `'2026-11-23'` with 2 posts is `missed`.
    - Current week `'2026-12-07'` with 2 posts is `in_progress`. With 3 posts it is `met`.
    - With no goal rows, week `'2026-11-23'` is `no_goal`.
  - **Multiple posts per day:** 3 posts on `'2026-11-24'` alone make that week `met` with `total === 3`.
  - **Day flags:** in week `'2026-12-07'`, `days[3].today === true`, and `days[4].future === true`.
  - **Streak:**
    - Weeks 11-16, 11-23 and 11-30 are met, and the current week has 2 of 3. Streak is 3.
    - Same, but the current week has 3 posts. Streak is 4.
    - 11-23 is missed. Streak is 1.
    - A gap with no goal (goals start `'2026-11-23'`, firstTracked `'2026-11-16'`). Streak counts back only to 11-23.
    - Nothing met. Streak is 0.
  - `summariseMonth('2026-11', …)`:
    - The weeks list is 10-26, 11-02, 11-09, 11-16, 11-23 and 11-30.
    - The 11-30 week has `days[0].inMonth === true` and `days[1].inMonth === false`.
    - `summary.posts` counts only November dates.
    - `weeksCounted` covers finished, tracked weeks that had a goal and whose `monthOfWeek` is `'2026-11'`. The 11-30 week is excluded.
    - So with 11-16 and 11-23 met, the result is `{ weeksMet: 2, weeksCounted: 2 }`.
  - `summariseMonth('2026-12', …)` counts the 11-30 week in December.
  - `monthNav`:
    - With current month `'2026-12'` and earliest post `'2026-11-12'`, month `'2026-12'` gives `{ prev: '2026-11', next: null }`.
    - Month `'2026-11'` gives `{ prev: null, next: '2026-12' }`.
    - The earliest month is the earlier of `earliestPost` and `firstTracked`.
  - `planGoalEdit`:
    - **First save, no goals, current week tracked:** `upsert {effectiveWeek:'2026-12-07', target}`, `deleteWeeks: []`.
    - **First save, current week not yet tracked** (firstTracked `'2026-12-14'`): `upsert {effectiveWeek:'2026-12-14', target}`.
    - **Later save** (goal 3 applies this week, target 4): `upsert {effectiveWeek:'2026-12-14', target:4}`.
    - **Second edit in the same week** (a pending 4 exists, target 5): `upsert {'2026-12-14', 5}`.
    - **Revert** (a pending 4 exists, target 3, which equals the current goal): `upsert null`, `deleteWeeks ['2026-12-14']`.
    - **Same target as current, with no pending change:** `upsert null`, `deleteWeeks []`.
  - `pendingGoal` returns `{ target: 4, from: '2026-12-14' }` when such a row exists, and `null` otherwise.

- [ ] **Step 2: Run** `npx vitest run tests/shared/goal-rules.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement** in `src/shared/goal.ts`, following the spec's Rules. `buildContext` sets `today = localDate(now, tz)`, `firstTracked = firstTrackedWeek(trackingStart, tz)`, `counts = countByDay(postTimes, tz)`, and sorts the goals by week.

  **Streak:**
  ```
  thisWeek = weekStart(today); n = 0
  w = addDays(thisWeek, -7)
  while (w >= firstTracked && summariseWeek(w).status === 'met') { n++; w = addDays(w, -7) }
  if (summariseWeek(thisWeek).status === 'met') n++
  ```

  **`planGoalEdit`:**
  - If no goal row has `effectiveWeek <= weekStart(today)`, this is a first save. Upsert at `max(weekStart(today), firstTracked)` and delete any other future rows.
  - Otherwise, let `next = addDays(weekStart(today), 7)`:
    - if `target === targetFor(weekStart(today))`, delete `next` if a row exists there;
    - else upsert `{ next, target }`.

- [ ] **Step 4: Run** `npx vitest run tests/shared`. Expected: PASS (all shared tests).

- [ ] **Step 5: Commit** with the message `feat(goal): week status, streak, month summary and goal edit rules`.

---

### Task 3: Migration and API

**Files:**
- Create: `migrations/0008_weekly_goal.sql` (SQL exactly as in the spec's Data section)
- Modify: `src/shared/api-types.ts`, `src/worker/api.ts` (add routes beside `/api/account/overview`)
- Create: `src/worker/goal.ts` (D1 reads and writes plus the response builders, so `api.ts` only wires routes)
- Test: `tests/worker/goal.test.ts`, and `tests/worker/schema.test.ts` (add `weekly_goal`)

**Interfaces:**
- Consumes: Tasks 1–2.
- Produces, in `api-types.ts`:
  - `GoalResponse { timeZone: string | null; target: number | null; pending: { target: number; from: string } | null; week: WeekSummary; streak: number; firstTrackedWeek: string }`
  - `GoalMonthResponse { month: string; weeks: WeekSummary[]; summary: { posts: number; weeksMet: number; weeksCounted: number }; streak: number; firstTrackedWeek: string; prev: string | null; next: string | null }`
  - `GoalSaveBody { target: number; timeZone: string }`
  - Re-export `WeekSummary`, `DaySummary` and `WeekStatus` from `src/shared/goal.ts`.
- Produces, in `src/worker/goal.ts`:
  - `loadGoalContext(db: D1Database, tzParam: string | null, now: number): Promise<{ ctx: GoalContext; timeZone: string | null; earliestPost: string | null; accountId: number | null }>`
  - `saveGoal(db, body: GoalSaveBody, now: number): Promise<void>`
- Routes: `GET /api/goal?tz=`, `GET /api/goal/month?m=YYYY-MM&tz=`, `PUT /api/goal`.
- **Zone choice:** use the saved `account.time_zone` if it is set. Otherwise use `tz` if `isValidTimeZone`, otherwise `'UTC'`.
- **Tracking start:** `account.created_at`. With no account row, use tracking start = `now`, no posts and no goals.
- **Save with no account row:** `PUT` returns 409 `{ error: 'no_account' }`.

- [ ] **Step 1: Write the failing tests** in `tests/worker/goal.test.ts`. Follow the `tests/worker/api.test.ts` pattern (`createApp()`, `app.request(path, init, demoEnv)`, clearing tables in `beforeEach`, and `vi.useFakeTimers()` / `vi.setSystemTime(Date.UTC(2026,11,10,17,0))` for a fixed "now").
  - **Schema:** `weekly_goal` exists, and `account.time_zone` exists.
  - **No goal:**
    - `GET /api/goal?tz=America/Toronto` → `target null`, `pending null`, `week.status 'no_goal'`, `week.start '2026-12-07'`, 7 days, `timeZone null`.
    - With posts at Tue 12-08 15:00 and 18:00 Toronto, `week.total === 2` and `week.days[1].count === 2`.
  - **First save:**
    - `PUT {target:3,timeZone:'America/Toronto'}` → 200 with the GoalResponse.
    - Then `SELECT * FROM weekly_goal` has one row `('2026-12-07', 3)`.
    - `account.time_zone` is `'America/Toronto'`.
  - **Second save:** `PUT {target:4,…}` → rows `('2026-12-07',3)` and `('2026-12-14',4)`. The response has `target 3` and `pending {target:4, from:'2026-12-14'}`.
  - **Revert:** `PUT {target:3,…}` → only `('2026-12-07',3)` remains, and `pending null`.
  - **Validation:**
    - Targets `0`, `22`, `2.5` and `"3"`, and a missing target → 400 `{error:'bad_target'}`.
    - `timeZone:'Mars/Olympus'` → 400 `{error:'bad_time_zone'}`.
    - No account row → 409.
  - **Saved zone wins (Review Focus 4):** after saving with Toronto, `GET /api/goal?tz=Pacific/Auckland` still returns `week.start '2026-12-07'`, bucketed in Toronto.
  - **Month:**
    - `GET /api/goal/month?m=2026-11` returns 6 weeks, the first starting `'2026-10-26'`.
    - `m=2026-13`, `m=abc` and `m=2026-1` → 400 `{error:'bad_month'}`.
    - A missing `m` gives the current month `'2026-12'`, with `next null`.
  - **Access:** with `prodEnv` minus `ALLOW_UNAUTHENTICATED`, `/api/goal` is rejected the same way `/api/posts` is (mirror the existing auth test's expected status).

- [ ] **Step 2: Run** `npx vitest run --project worker tests/worker/goal.test.ts tests/worker/schema.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement** the migration, `src/worker/goal.ts`, the routes and the types.
  - Posts come from a single query: `SELECT posted_at FROM media WHERE account_id = ?`.
  - Goals come from `SELECT effective_week, target FROM weekly_goal WHERE account_id = ? ORDER BY effective_week`.
  - `saveGoal` applies `planGoalEdit`: `INSERT OR REPLACE` for the upsert and `DELETE` for `deleteWeeks`. It updates `account.time_zone` in the same `db.batch`.

- [ ] **Step 4: Run** `npx vitest run --project worker`. Expected: PASS (all worker tests, including the existing ones).

- [ ] **Step 5: Commit** with the message `feat(goal): weekly_goal table and /api/goal endpoints`.

---

### Task 4: Demo seed with goal history

**Files:**
- Modify: `scripts/seed-demo.ts`, `tests/e2e/demo.spec.ts`, `tests/e2e/views-over-time.spec.ts` (only the assertions the new posts change)
- Test: `tests/shared/` (only if a seed helper is extracted as a pure function), plus the e2e run

**Interfaces:**
- Consumes: the Task 3 schema.
- Produces demo state:
  - `account.created_at = now - 35 * DAY`
  - `account.time_zone = 'America/Toronto'`
  - one `weekly_goal` row with target 3, effective `firstTrackedWeek(created_at, 'America/Toronto')`
  - extra posts so that, at any weekday the demo is run on:
    - the 3 most recent finished weeks are met (one of them with a 2-post day);
    - the finished week before those is missed (1 post);
    - 1–2 not-tracked weeks before `created_at` contain posts.

- [ ] **Step 1:** Add the posts relative to `now`, through the existing post generator, so they get `media`, `demo_media` and snapshot rows like the others.
  - Compute week boundaries with `localDate`, `weekStart` and `addDays` from `src/shared/goal.ts`.
  - Place posts at local noon on fixed weekdays of each target week.
  - Keep them older than the existing 9 posts, so Home's latest post stays the same.

- [ ] **Step 2: Run** `E2E_PORT=8811 npm run demo:ci` in the background (it builds, migrates, seeds and serves). Then run `curl -s localhost:8811/api/goal` and `curl -s 'localhost:8811/api/goal/month?m=<month 5 weeks ago>'`. Port 8787 may be taken by another local app. Expected:
  - `streak >= 3` (exactly 3 unless the current week is already met; it's 4 if it is);
  - `target 3` and `timeZone 'America/Toronto'`;
  - `/api/goal/month` for the month 5 weeks ago shows at least one `not_tracked` and one `missed` week.

- [ ] **Step 3: Run** `npm run test:e2e`. Update **only** the assertions that changed because of the new older posts (the post count in `demo.spec.ts`, similar-post and baseline expectations). Write the reason in a comment beside each changed number.
  - Expected: every e2e test passes.
  - If a change looks like a real regression rather than a count shift, stop and use superpowers:systematic-debugging.

- [ ] **Step 4: Commit** with the message `feat(demo): seed weekly goal history (met, missed, not tracked)`.

---

### Task 5: Web data hooks, view-model and edit sheet

**Files:**
- Modify: `src/web/api.ts`
- Create: `src/web/goal/goalModel.ts` (pure), `src/web/goal/GoalSheet.tsx`
- Test: `tests/web/goalModel.test.ts`

**Interfaces:**
- Consumes: Task 3 types.
- Produces, in `api.ts`:
  - `deviceTimeZone(): string`
  - `useGoal()` (query key `['goal']`, `GET /api/goal?tz=<device>`, `LIST` options)
  - `useGoalMonth(month: string | undefined)` (key `['goal-month', month ?? 'current']`)
  - `useSaveGoal()` (a `PUT` mutation that invalidates `['goal']` and `['goal-month']` on success)
- Produces, in `goalModel.ts`:
  - `formatDay(d: string): string` ('Mon 14 Dec')
  - `monthTitle(m: string): string` ('December 2026')
  - `segments(total: number, target: number): { kind: 'segments'; filled: number; count: number; gapPx: 4 | 2 } | { kind: 'bar'; fraction: number }`
  - `dayDots(count: number): { dots: number; extra: number }`
  - `tileModel(g: GoalResponse): TileModel`. `TileModel` is a discriminated union on `kind`: `'no_goal' | 'not_yet_tracked' | 'active'`. It carries `metric`, `unit`, `sub`, `pendingLine | null`, `days[]` (with `dayName`, `letter`, `dots`, `extra`, `future`, `today`, `aria`), `aria` and `showCapsule: boolean`.
  - `capsuleModel(g: GoalResponse): { n: number; target: number; segments: ReturnType<typeof segments>; aria: string } | null`
  - `weekResult(w: WeekSummary): { pill: 'Met' | 'Missed' | 'In progress' | 'Not tracked' | 'No goal' | null; text: string; short: string; aria: string }`
  - `sheetHelper(g: GoalResponse, target: number): string`
- `GoalSheet` props: `{ open: boolean; onClose: () => void; goal: GoalResponse }`. It reuses `BottomSheet`.

- [ ] **Step 1: Write the failing tests** in `tests/web/goalModel.test.ts`:
  - `formatDay('2026-12-14') === 'Mon 14 Dec'` and `monthTitle('2026-11') === 'November 2026'`.
  - `segments`:
    - `segments(2,3)` → `{kind:'segments', filled:2, count:3, gapPx:4}`
    - `segments(5,3)` → `filled:3, count:3`
    - `segments(4,10)` → `gapPx:2`
    - `segments(7,21)` → `{kind:'bar', fraction:1/3}`
    - `segments(30,21)` → `fraction:1`
  - `dayDots`: `dayDots(2)` → `{dots:2, extra:0}`, `dayDots(3)` → `{dots:3, extra:0}`, `dayDots(5)` → `{dots:2, extra:3}`.
  - `tileModel` for an active goal of 2 of 3 with streak 3:
    - `metric '2'`, `unit 'of 3'`, `sub '3 weeks met in a row'`
    - aria: `'Posts this week: 2 of 3. 3 weeks met in a row. Open calendar'`
    - `days[1].aria === 'Tuesday, 2 posts'`
    - `days[0].aria === 'Monday, no posts'`
  - Streak wording:
    - streak 0 → `sub 'No weeks met yet'`
    - streak 1 → `'1 week met in a row'`
  - Pending change → `pendingLine '4 from Mon 14 Dec'`.
  - No goal → `kind 'no_goal'` and `showCapsule false`.
  - Not yet tracked → `kind 'not_yet_tracked'`, `sub 'Counting starts Mon 14 Dec'`, `showCapsule false`.
  - `capsuleModel` returns `null` for no goal, and for active it gives `aria 'Posts this week: 2 of 3. Open calendar'`.
  - `weekResult`:
    - met 4/3 → `{pill:'Met', text:'4 of 3', short:'4/3'}` with aria `'Week of 16 November: met, 4 of 3'`
    - in progress → pill `'In progress'`
    - not_tracked → `{pill:'Not tracked', text:''}`
    - no_goal → `pill 'No goal'`
    - future → `pill null`
  - `sheetHelper`:
    - No goal → `'Applies from this week.'`
    - Not yet tracked → `'Applies from Mon 14 Dec.'`
    - Active goal 3, today in week 12-07 → `'Applies from Mon 14 Dec. This week stays at 3.'`
  - **Copy guard:** across every string produced from a set of fixtures, none matches `/streak|great|keep going|don't break|!/i`.

- [ ] **Step 2: Run** `npx vitest run tests/web/goalModel.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement** `goalModel.ts`, the hooks and `GoalSheet.tsx`.
  - **Sheet copy:**
    - title "Weekly posting goal"
    - a −/+ stepper (44px buttons) around a number input with min 1 and max 21
    - a time zone `<select>` with options from `Intl.supportedValuesOf('timeZone')`, preselected with `goal.timeZone ?? deviceTimeZone()`
    - the note "Changing the time zone regroups all past posts into that zone's days and weeks."
    - the helper from `sheetHelper`
    - Save ("Saving…" while pending) and Cancel
  - **Save errors:** show the error inline in `--bad` text, keep the entered values, and keep the sheet open.

- [ ] **Step 4: Run** `npx vitest run tests/web && npm run typecheck`. Expected: PASS.

- [ ] **Step 5: Commit** with the message `feat(goal): web hooks, view-model and edit sheet`.

---

### Task 6: Home goal tile (card B) and placement

**Files:**
- Create: `src/web/home/GoalTile.tsx`
- Modify: `src/web/routes/index.tsx` (render the tile in the bento grid), `src/web/styles.css` (goal tile rules: segments, dots, placement), `DESIGN.md` (goal tile component, Home layout line, `--signal-soft` role widened to the Met pill)
- Test: `tests/e2e/weekly-goal.spec.ts` (create; Home tests)

**Interfaces:**
- Consumes: `useGoal`, `tileModel`, `segments`, `GoalSheet` (Task 5).
- Produces:
  - `GoalTile` with props `{ cardRef?: React.Ref<HTMLElement> }`. Task 7 observes this element.
  - The tile root carries `data-goal-tile`.

- [ ] **Step 1: Write the failing e2e tests** in `tests/e2e/weekly-goal.spec.ts` (Home section):
  - **Desktop 1440×900:**
    - The tile `[data-goal-tile]` is visible.
    - Its bounding box's top equals that of the first `[data-tile="support"]` sibling position, and its left is greater than the hero's right. In other words, it's first in the right column.
    - It contains "Posts this week".
    - Its link has an accessible name that starts with "Posts this week:".
  - **Phone 390×844:** the tile's top is less than the hero section's top.
  - **Copy guard:** the tile's `innerText` doesn't match `/streak|!/i`.
  - **Editing:** clicking "Edit goal" opens a dialog named "Weekly posting goal". Clicking + then Save closes it, and a line matching `/^\d+ from Mon \d+ \w+$/` appears in the tile.
  - **Navigation:** clicking the tile's body (not the button) navigates to `/goal`.

- [ ] **Step 2: Run** `npx playwright test tests/e2e/weekly-goal.spec.ts`. Expected: FAIL.

- [ ] **Step 3: Implement** `GoalTile.tsx`, the placement and the CSS, matching `home-desktop.png` and `home-phone-top.png`.
  - **Classes:** the tile uses `tile p-5 col-span-2 lg:col-span-4` and `data-tile="support"` so the surface styles and spotlight apply.
  - **Link:** a stretched link (the title link's `::after` covers the tile) goes to `/goal`. "Edit goal" sits above it with `position: relative; z-index: 1`.
  - **Placement** (plain CSS in `styles.css`):
    - Below 1024px: `.goal-tile { order: -1 }`.
    - From 1024px: the hero `section` gets `grid-row: span 5 / span 5`.
  - **Loading:** use the existing skeleton patterns.
  - **Error:** a compact inline message with a Retry button inside the tile.
  - **No goal:**
    - the label "Weekly posting goal";
    - the line "Set a target to see each week's count.";
    - a primary "Set goal" button that opens the sheet.
  - **DESIGN.md:** add the goal tile spec (segments 8px, radius 999, filled `--ink`, empty `--ink` at 10%, 2px gap above 7, a single bar above 14; day dots 8px `--ink`, 2 dots plus "+n" above 3; dashed future dot; today's label `--ink` 650 underlined). Update the Home layout line. Widen `--signal-soft` / `--signal-text` to include the "Met" status pill (always shown with its word).

- [ ] **Step 4: Run the UI verify loop** (UI-WORKFLOW). Screenshot at 1440 and 390, light and dark, in all 3 surface styles, and in these states: no goal, active, pending, target 21, and a day with 5 posts (stub the response with `page.route`). Compare against the spec's screenshots. Check the console is clean.

- [ ] **Step 5: Run** `npx playwright test tests/e2e/weekly-goal.spec.ts && npm test`. Expected: PASS.

- [ ] **Step 6: Commit** with the message `feat(goal): Home goal tile (card B), top right on desktop, first on phone`.

---

### Task 7: Phone mini capsule

**Files:**
- Create: `src/web/home/GoalCapsule.tsx`, `src/web/goal/capsule.css` (imported from `styles.css`)
- Modify: `src/web/routes/index.tsx` (render the capsule with the tile's ref), `DESIGN.md` (goal capsule component, plus a Motion table row: "Goal capsule in/out: 320ms ease-out, opacity and translateY(-8px); instant under reduced motion")
- Test: `tests/e2e/weekly-goal.spec.ts` (add a capsule section)

**Interfaces:**
- Consumes: `GoalTile`'s `cardRef` (Task 6), `capsuleModel` (Task 5), and the `.pill-glass` recipe in `src/web/nav/pill.css`.
- Produces: the capsule root, `a.goal-capsule[data-goal-capsule]`, which carries the classes `is-shown` / `is-hidden`.

- [ ] **Step 1: Write the failing e2e tests** (390×844):
  - At the top, `[data-goal-capsule]` is not visible (opacity 0 and `inert`).
  - After `window.scrollTo(0, <tile bottom + 10>)`, it is visible within 500ms. Its box is horizontally centred (the left and right gaps differ by ≤1px), and its top is ≤ 10 + safe area + 1.
  - Scrolling back to 0 hides it.
  - Clicking it navigates to `/goal`.
  - **Short page:** with a stubbed `/api/goal` and a viewport of 390×2000, where the page is shorter than the screen, it never shows.
  - **Wide screen:** at 1440×900, scrolled to the bottom, it is not rendered or never visible.
  - **No goal:** with a stubbed no-goal response, scrolled down, it never shows.
  - **Leaving Home:** after navigating to `/posts`, `[data-goal-capsule]` has count 0.
  - **Reduced motion:** `page.emulateMedia({ reducedMotion: 'reduce' })`, and after scrolling, its computed `transition-duration` is `0s`.

- [ ] **Step 2: Run** the spec. Expected: FAIL.

- [ ] **Step 3: Implement** to match `home-phone-capsule.png`.
  - **Observer:** an IntersectionObserver on the tile. Show when `!isIntersecting && boundingClientRect.top < 0`. Only mount when `matchMedia('(max-width: 639px)')` matches, and listen for changes.
  - **Hidden state:** while hidden, set `inert` and `aria-hidden="true"`.
  - **Glass:** share the pill glass values. Reuse its custom properties, or extract them into shared variables in `pill.css` without changing how the pill looks.
  - **Fallbacks:** under `prefers-reduced-transparency: reduce` it is solid, and under `prefers-contrast: more` it gets a 1px `--color-line` outline, mirroring the pill.
  - **Position:** `position: fixed; top: calc(env(safe-area-inset-top) + 10px); left: 0; right: 0; margin-inline: auto; width: max-content; z-index: 40`.
  - **Size:** height 40px, with a 44px hit area through transparent padding or `::before`.

- [ ] **Step 4: Run the UI verify loop** at 390 in light and dark, in the 3 surface styles, over a busy region of the page. Compare it with the nav pill so the two read as one system. Check the console is clean.

- [ ] **Step 5: Run** `npx playwright test tests/e2e && npm test`. Expected: PASS, including `pill-nav.spec.ts` unchanged.

- [ ] **Step 6: Commit** with the message `feat(goal): phone mini capsule in the nav pill's glass system`.

---

### Task 8: Calendar screen (`/goal`)

**Files:**
- Create: `src/web/routes/goal.tsx` (route with `validateSearch` for `m`), `src/web/goal/GoalCalendar.tsx`, `src/web/goal/calendar.css`
- Modify: `src/web/main.tsx` (add `goalRoute` to `routeTree`), `DESIGN.md` (calendar component: tints at 4/14/28%, today ring, future ring, the dashed not-tracked outline, out-of-month days, status pill styles, phone week column)
- Test: `tests/web/goalModel.test.ts` (extend if new model helpers are needed), `tests/e2e/weekly-goal.spec.ts` (add a calendar section)

**Interfaces:**
- Consumes: `useGoal`, `useGoalMonth`, `weekResult`, `monthTitle`, `GoalSheet` (Task 5).
- Produces: route path `/goal` with search `{ m?: string }`.
- **Pill nav:** `/goal` is a Home sub-screen, so the pill nav keeps Home selected. Check how `src/web/nav/pillNav.ts` maps paths to tabs and extend it if needed.

- [ ] **Step 1: Write the failing e2e tests:**
  - **Default month:** `/goal` shows a heading equal to the current month's title. The "Next month" button is disabled.
  - **Header goal button:** it is named `/^Goal \d+ a week/`.
  - **Summary row:** it has "Weeks met in a row", "Posts this month" and "Weeks met this month" with text matching `/of \d+ finished/`.
  - **Previous month:** clicking "Previous month" goes to the previous month and updates the URL `?m=`.
  - **Not tracked:** navigate to the month that contains the demo's `created_at`. At least one week result reads "Not tracked", and those day cells have a dashed outline (`outline-style` or `border-style` is `dashed`).
  - **Table view:** "Show as table" switches to a table with one row per week, containing the status in words.
  - **Accessible names:** a day cell with posts has a name matching `/^\w+day \d+ \w+, \d+ posts?$/`. A week result has a name matching `/^Week of \d+ \w+: /`.
  - **Bad month:** `/goal?m=2026-13` shows the `QueryError` with Retry, not a crash.
  - **Copy guard:** the page's `innerText` doesn't match `/streak|!/i`.
  - **Phone layout (390):** the week column shows the pill above "N/T", and the table has no horizontal overflow (`scrollWidth <= clientWidth`).

- [ ] **Step 2: Run** the spec. Expected: FAIL.

- [ ] **Step 3: Implement** to match `calendar-december-desktop.png`, `calendar-november-desktop.png` and `calendar-november-phone.png`, with the spec's UI section as the authority.
  - The November mockup's "2 of 3 tracked" is superseded. Use "of Y finished".
  - The grid is a `<table>` with `<th scope="col">` for each day.
  - When a change is pending, the header button reads "Goal 3 a week · 4 from Mon 14 Dec · Edit".

- [ ] **Step 4: Run the UI verify loop** at 1440 and 390, light and dark, in the 3 surface styles. Cover the current month, the not-tracked month, table view, loading (a delayed route), error, and the no-goal state (stubbed). Check the console is clean.

- [ ] **Step 5: Run** `npx playwright test tests/e2e && npm test && npm run typecheck`. Expected: PASS.

- [ ] **Step 6: Commit** with the message `feat(goal): monthly calendar screen with week results and table view`.

---

## Later (not this branch)

- A desktop mini view.
- Backfilling pre-tracking history.
- Goals per content type.
