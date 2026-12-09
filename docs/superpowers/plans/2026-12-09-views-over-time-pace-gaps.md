# Views over time, pace, gaps: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the per-step post chart with an Instagram-style cumulative "Views over time" chart (All / Follower vs Non-follower), add pace, the median "your usual", gap band plus one-time hint, the cleaner post page with an Audience placeholder, the same chart on Home, and stop capture at 48 h.

**Architecture:**
- Pure TypeScript modules in `src/shared` do the maths: windows, resampling, gaps, the usual median, pace and estimate formatting. Each is unit-tested in Node.
- The worker returns the usual curve and pace in `PostDetail`, and stores a per-account "seen hint" flag in D1.
- One ECharts component, `ViewsChart`, draws both the post chart and the Home chart. A plain DOM overlay handles the drag readout.

**Tech Stack:** TypeScript, React 19, TanStack Router/Query, ECharts 6, Cloudflare Workers + D1, Vitest (`shared` project for Node, `worker` project in workers pool), Playwright e2e (demo mode, `page.route` fixtures).

**Spec:** `docs/superpowers/specs/2026-12-09-views-over-time-pace-gaps-design.md`
**Visual references (binding):** `docs/superpowers/specs/assets/2026-12-09-views-over-time/`. Read its README first; it lists where the demo differs from the spec, and the spec wins there.

## Global Constraints

- **Commits:** author and committer are `Isaac Wang <personalisaacw@gmail.com>`. Check with `git config --show-origin --get-all user.email` before the first commit.
- **No Claude attribution** anywhere: no `Co-Authored-By`, no "Generated with" lines.
- **Windows:** `15m`, `1h`, `6h`, `12h`, `48h`.
  - Steps: 1, 3, 15, 30 and 120 min.
  - Unlock ages: 0, 15, 60, 360 and 720 min.
  - The Follower vs Non-follower view allows only `15m` and `1h`.
- **Chip labels:** exactly `All` and `Follower vs Non-follower`.
- **Lines:**
  - This post / non-followers: 3px `--signal`, round caps and joins, straight segments, no dots, no area fill.
  - Followers: 3px `--series-follower`.
  - Your usual: 2px `--ink-3`, dashed `6 5`.
  - Past-gap bridge: 2px dotted `2 4`, in the series colour.
  - Projected split stretches: dashed `6 4`.
- **Y axis:** gridlines at 0, the middle value and the top. Compact labels; no label on the top line. Y max is 1.12 × the largest value on screen.
- **Estimates:** `~` plus a whole number. `<1` when 0 < n < 1, `0` when n is 0, and never decimals. Exact views never get a `~`.
- **Pace stretch:** 15 min while age ≤ 60, 60 min while age ≤ 720, 360 min after that. Usual uses the last 10 earlier posts, minimum 3.
- **Follower colour:** light `#6D83D9`, dark `#A5B4FC`.
- **Capture cadence:** 1 min under 60, 5 min under 720, 60 min under 2880, then `'final'`.
- **Copy, verbatim from the spec:**
  - Hint: "**Why the line stops:** Instagram hasn't sent new numbers since {h:mm PM}. The striped area is the time with no data. We keep trying every minute and fill the line in once it's back. You can find this again under (i)." Button: "Got it".
  - Band label: "No data yet".
  - Gap readout: "{from} – {to} after posting" / "No captures here." / "The dotted line joins the captures either side ({a} and {b} views)."
  - Drag hint: "Drag the chart for followers vs non-followers".
  - Audience: "Where your viewers are from" / "Country, age and gender of the people watching. Instagram only shares this once an account has 100 followers." / "{n} of 100 followers".
- **UI tasks** run the UI-WORKFLOW verify loop:
  - Write the expectation first.
  - Take Playwright screenshots at 390×844 and 1440×900, in dark and light.
  - Check the console.
  - Compare against the matching reference screenshot by file name.

## Review Focus

1. **Brand-new post with 0 or 1 capture:** no crash. Show the "Just started" empty copy, no usual pill, no line. *Tested in Task 2 (`resample` with one capture) and Task 8 (e2e).*
2. **Fewer than 3 earlier posts (first posts on an account):** no usual line, no pill, no legend item. Pace shows "{n} views in the last 15 min" without ×. *Tested in Task 3 and Task 8.*
3. **Post older than 48 h** (including ones captured to 60 h before this change): charts stop at 48 h, pace is frozen with "at 48 h", and there is no live-gap band once capture has ended. *Tested in Task 2 (`findGaps` past `CAPTURE_END_MIN`) and Task 3.*
4. **Follower split missing or projected:** the split lines break, or are dashed for projected stretches; the readout says "No follower split yet" or "Projected from the h:mm PM update". The All view is unaffected. *Tested in Task 2 (`captures` split fields) and Task 7 (`readoutModel`).*
5. **The hint "seen" flag fails to load** (network error or 401): the hint stays hidden and the chart still renders. It must never flash and then vanish. *Tested in Task 8.*

---

## File map

| File | Responsibility |
|---|---|
| `src/shared/schedule.ts` (modify) | 48 h capture end |
| `src/shared/viewsSeries.ts` (new) | Window config, captures from points and minute rows, resampling, gap detection, unlock and default window |
| `src/shared/usual.ts` (modify) | Median curve at ages, value at age, pace |
| `src/shared/api-types.ts`, `src/shared/types.ts` (modify) | `PostDetail.usual`, `PostDetail.pace`; drop `usualCurve` and `Traction.velocityPerMin` / `sharesSavesPer100Early/Late` |
| `src/worker/db.ts`, `src/worker/api.ts` (modify) | `PREV_CURVES_SQL`, usual and pace in post detail, hourly buckets to 2880, `/api/me/flags` |
| `src/worker/auth.ts` (modify) | Set `subject` from the verified JWT |
| `migrations/0007_user_flags.sql` (new) | `user_flags` table |
| `src/web/format.ts` (modify) | `formatEstimate` |
| `src/web/styles.css` (modify) | Follower token |
| `src/web/charts/readout.ts` (new) | Readout text model (pure) |
| `src/web/charts/viewsOption.ts` (new) | ECharts option builder (pure) |
| `src/web/components/charts/ViewsChart.tsx` (new) | Chart + drag overlay + readout slot |
| `src/web/components/BottomSheet.tsx` (new) | (i) sheet |
| `src/web/components/post/ViewsOverTime.tsx` (new) | Post chart tile: chips, windows, readout, legend, hint, sheet |
| `src/web/components/post/DrivingPanel.tsx` (new) | "What's driving it" |
| `src/web/components/post/AudienceSoon.tsx` (new) | Audience placeholder |
| `src/web/flags.ts` (new) | `useFlags()` / `setFlag()` |
| `src/web/routes/PostPage.tsx`, `src/web/home/HeroTile.tsx`, `src/web/home/heroModel.ts` (modify) | Wiring |
| Remove | `StagedChart.tsx`, `chartStages.ts`, `charts/postSeries.ts`, `TractionPanel.tsx`, `home/FirstHourChart.tsx`, and their unit tests |
| `src/web/components/Sparkline.tsx`, `components/post/SimilarPost.tsx` (modify) | Instagram-like line style |
| `DESIGN.md` (modify) | Spec §8 |

---

### Task 1: Capture stops at 48 h

**Files:**
- Modify: `src/shared/schedule.ts:5-11` and `:27-32`
- Modify: `src/worker/api.ts:205` (`bucketSeries(..., 720, 3600, 60)` → `2880`)
- Modify: `src/shared/api-types.ts` (`hourly` comment → "Minutes 720-2880")
- Test: `tests/shared/schedule.test.ts`, `tests/worker/api.test.ts`

**Interfaces:**
- Produces: `CAPTURE_END_MIN = 2880`, exported from `src/shared/schedule.ts`.
- `mediaIntervalMinutes(age)` keeps its return type.
- `commentsIntervalMinutes(age)` returns `null` from 2880 onward.

- [ ] **Step 1: Write the failing tests.**
  - `mediaIntervalMinutes(2879) === 60`
  - `mediaIntervalMinutes(2880) === 'final'`
  - `mediaIntervalMinutes(719) === 5`
  - `mediaIntervalMinutes(59) === 1` (regression)
  - `commentsIntervalMinutes(2879) === 60`
  - `commentsIntervalMinutes(2880) === null`
  - In `api.test.ts`, a post with snapshots to 3600 min returns no `hourly` bucket with `start >= 2880`.
- [ ] **Step 2:** Run `npx vitest run tests/shared/schedule.test.ts tests/worker/api.test.ts`. Expect the new cases to FAIL.
- [ ] **Step 3:** Implement. Replace the literals with `CAPTURE_END_MIN`.
- [ ] **Step 4:** Run the same command. Expect PASS. Then run `npm test`; every existing test must still pass.
- [ ] **Step 5:** Commit: `feat(capture): stop media and comment capture at 48 h`.

### Task 2: Views series model (`src/shared/viewsSeries.ts`)

**Files:**
- Create: `src/shared/viewsSeries.ts`
- Test: `tests/shared/viewsSeries.test.ts`

**Interfaces:**
- Consumes: `CAPTURE_END_MIN` and `mediaIntervalMinutes` (Task 1); `MediaPoint`, `MinuteRow` and `SplitSource` from `src/shared/types.ts`.
- Produces:
```ts
export type WindowKey = '15m' | '1h' | '6h' | '12h' | '48h';
export type ChartView = 'all' | 'split';
export const WINDOWS: Record<WindowKey, { maxMin: number; stepMin: number; unlockMin: number; ticks: { at: number; label: string }[] }>;
export const WINDOW_ORDER: WindowKey[];
export interface Capture {
  ageMin: number;            // minutes since posting (fractional allowed)
  t: number;                 // epoch ms
  views: number;             // cumulative, exact
  follower: number | null;   // cumulative estimate; null where no split covers this age
  nonFollower: number | null;
  projected: boolean;        // the latest minute folded into this capture had split 'projected'
  splitUpdateAt: number | null;
}
export function captures(points: MediaPoint[], rows: MinuteRow[], postedAt: number): Capture[];
export function resample(caps: Capture[], win: WindowKey): Capture[];
export interface Gap { fromMin: number; toMin: number; live: boolean }
export function findGaps(caps: Capture[], nowAgeMin: number): Gap[];
export function unlockedWindows(ageMin: number, view: ChartView): WindowKey[];
export function defaultWindow(ageMin: number): WindowKey;
```

- [ ] **Step 1: Write the failing tests.**
  - `captures`:
    - Views are cumulative, using the running high (same rule as `Cumulative` in `metrics.ts`).
    - `follower` and `nonFollower` are cumulative sums of the `estFollower` / `estNonFollower` rows with `minute < ceil(ageMin)`, scaled so that `follower + nonFollower === views` at that capture (the same scaling as `heroModel.series`).
    - Both are `null` past minute 60, or when no row up to that age has an estimate.
  - `resample`:
    - `('1h')` on captures at every minute 0..60 returns the ages `[0,3,…,60]` (21 points).
    - `('48h')` on a full post returns ≤ 26 points, all on 120-min multiples except the newest.
    - With captures missing at minutes 23–26, `resample('1h')` includes the real captures at 22 and 27.
    - The newest capture is always the last element.
    - One capture returns `[that capture]`; zero captures return `[]`.
  - `findGaps`:
    - Captures 0..22 and 27..60 at every minute, `now` = 60 → `[{fromMin:22,toMin:27,live:false}]`.
    - Captures to 26 with `now` = 40 → includes `{fromMin:26,toMin:40,live:true}`.
    - The last capture at 2880 with `now` = 4000 returns no live gap.
    - Hourly captures at 780, 840, … with 1860 missing → a gap of 1800–1920. The 1.5× rule uses `mediaIntervalMinutes` at the later capture's age.
  - `unlockedWindows`:
    - `(10,'all')` → `['15m']`
    - `(61,'all')` → `['15m','1h','6h']`
    - `(5000,'split')` → `['15m','1h']`
  - `defaultWindow`: `(0)` → `'15m'`, `(14.9)` → `'15m'`, `(15)` → `'1h'`, `(700)` → `'12h'`, `(800)` → `'48h'`.
- [ ] **Step 2:** Run `npx vitest run tests/shared/viewsSeries.test.ts`. Expect FAIL (module missing).
- [ ] **Step 3:** Implement.
  - `resample` takes, for each multiple of `stepMin` in `[0, maxMin]`, the capture whose `round(ageMin)` equals it.
  - It always adds the newest capture with `ageMin ≤ maxMin`, and both captures that bound each gap from `findGaps`.
  - The result is sorted and deduplicated.
- [ ] **Step 4:** Run the same command. Expect PASS.
- [ ] **Step 5:** Commit: `feat(chart): views series model with windows, resampling and gaps`.

### Task 3: Usual median and pace (server)

**Files:**
- Modify: `src/shared/usual.ts` (add functions; keep `usualRatio` and `formatUsual`; remove `meanCurve` once nothing uses it)
- Modify: `src/worker/db.ts` (add `PREV_CURVES_SQL` and its `QUERY_PLANS` entry), `src/worker/api.ts:207-266,285`
- Modify: `src/shared/api-types.ts`, `src/shared/types.ts`, `src/shared/metrics.ts:262-305` (drop `velocityPerMin`, `sharesSavesPer100Early/Late` and `per100`)
- Test: `tests/shared/usual.test.ts`, `tests/shared/metrics.test.ts`, `tests/worker/api.test.ts`, `tests/worker/query-plans.test.ts`

**Interfaces:**
- Consumes: `Capture` and `captures()` (Task 2); `CAPTURE_END_MIN` (Task 1).
- Produces:
```ts
// src/shared/usual.ts
export const USUAL_MAX = 10;
export function viewsAtAge(points: { ageMin: number; views: number }[], ageMin: number): number | null; // linear between the two captures around ageMin; null before the first / after the last
export function usualCurve(earlier: { ageMin: number; views: number }[][], ages: number[]): number[] | null; // median per age over posts that reached it; null if < USUAL_MIN posts reach age 0; per-age null filtered by requiring >= USUAL_MIN posts at that age (else NaN dropped -> curve ends there)
export interface Pace { ratio: number | null; stretchMin: number; mine: number; usual: number | null; atAgeMin: number; final: boolean }
export function paceStretch(ageMin: number): 15 | 60 | 360;
export function pace(mine: { ageMin: number; views: number }[], earlier: { ageMin: number; views: number }[][], nowAgeMin: number): Pace | null; // null when mine is empty
// src/shared/api-types.ts (PostDetail)
usual: { ages: number[]; views: number[] } | null; // replaces usualCurve
pace: Pace | null;
```
- `PREV_CURVES_SQL` takes binds `account_id, posted_at`. It returns `id, posted_at, minutes_since_post, views` for the 10 newest earlier posts, with `minutes_since_post <= 2880`, ordered by `posted_at DESC, capture_minute`.

- [ ] **Step 1: Write the failing tests.**
  - `usualCurve`:
    - Over 5 posts where one is 10× the others, it equals the median, not the mean.
    - With 2 posts it returns `null`.
    - Ages after the youngest-but-third post's last capture are dropped, so the curve stops where fewer than 3 posts have data.
  - `viewsAtAge`: interpolates halfway (captures at 10→100 and 20→200, age 15 → 150).
  - `pace`:
    - At age 30 the stretch is 15 and `mine = views(30) - views(15)`.
    - At age 7 the stretch runs 0–7.
    - At age 700 the stretch is 60; at age 1000 it is 360.
    - Mine's last capture at 2880 with `nowAgeMin` = 4000 → `final: true`, `atAgeMin: 2880`.
    - With fewer than 3 earlier posts reaching the stretch end → `ratio: null`, `usual: null`, `mine` still set.
  - `api.test.ts`: post detail for a seeded post with 4 earlier posts returns `usual.ages.length > 0`, `pace.stretchMin` 15 for a 30-min post, and no `usualCurve` key.
  - `query-plans.test.ts`: `prevCurves` uses an index (follow the existing assertions there).
  - `metrics.test.ts`: remove the velocity and per-100 expectations. Keep breakout, non-follower share, reach/view and follows tests unchanged as regressions.
- [ ] **Step 2:** Run `npx vitest run tests/shared/usual.test.ts tests/shared/metrics.test.ts tests/worker`. Expect FAIL.
- [ ] **Step 3:** Implement.
  - In `api.ts`, build `earlier` from `PREV_CURVES_SQL` grouped by post.
  - `usual` ages are the capture grid ages from 0 to 2880 (`0..60` step 1, then `65..720` step 5, then `780..2880` step 60).
  - `pace` uses this post's captures with `nowAgeMin` = the latest capture's age.
  - Delete the `PREV_FIRST_HOUR_SQL` usual mean. Keep `PREV_FIRST_HOUR_SQL` for `similar`.
- [ ] **Step 4:** Run the same command, then `npm run typecheck`. The web typecheck fails where it reads `usualCurve` / `velocityPerMin`. Fix `heroModel.ts` now:
  - `usual` becomes the values of `detail.usual` at ages 0..upto.
  - The Home hero chip uses `views / usual-at-latest-age` from `detail.usual`, falling back to `null`.
  - Leave the UI removals to Tasks 8 and 9; the old components may stay compiling with stubs until then.
  - Expect PASS.
- [ ] **Step 5:** Commit: `feat(usual): 48 h median usual curve and pace in post detail`.

### Task 4: Per-account flags (one-time hint storage)

**Files:**
- Create: `migrations/0007_user_flags.sql`
- Modify: `src/worker/auth.ts` (middleware sets `subject`), `src/worker/api.ts` (routes), `src/worker/env.ts` (Hono `Variables` type if needed)
- Test: `tests/worker/auth.test.ts`, `tests/worker/api.test.ts`, `tests/worker/schema.test.ts`

**Interfaces:**
- Produces: `CREATE TABLE user_flags (subject TEXT NOT NULL, flag TEXT NOT NULL, set_at INTEGER NOT NULL, PRIMARY KEY (subject, flag));`
- Routes:
  - `GET /api/me/flags` returns `{ flags: string[] }`.
  - `PUT /api/me/flags/:flag` returns 204, with `flag` limited to `^[a-z0-9-]{1,40}$` (else 400).
- `c.get('subject')`:
  - The verified JWT's `sub`, else its `email`.
  - `'local'` when auth is skipped (demo / `ALLOW_UNAUTHENTICATED`).

- [ ] **Step 1: Write the failing tests.**
  - With a valid JWT whose `sub` is `abc`: `PUT /api/me/flags/gap-hint` → 204, then `GET` → `{flags:['gap-hint']}`.
  - A second subject `xyz` gets `{flags:[]}`.
  - In demo mode both calls work under `'local'`.
  - `PUT /api/me/flags/Bad_Flag!` → 400.
  - `schema.test.ts` lists the `user_flags` columns.
  - A PUT repeated twice stays at one row (`INSERT OR IGNORE`).
- [ ] **Step 2:** Run `npx vitest run tests/worker`. Expect FAIL.
- [ ] **Step 3:** Implement.
  - `verifyAccess` returns `{ result, subject }`.
  - Update its callers (`signin.ts` uses `result`).
- [ ] **Step 4:** Run `npx vitest run tests/worker`. Expect PASS.
- [ ] **Step 5:** Commit: `feat(flags): per-account flags for one-time hints`.

### Task 5: Estimate formatting and follower colour

**Files:**
- Modify: `src/web/format.ts`, `src/web/styles.css:25,53`, `tests/web/tokens.test.ts:22`
- Test: `tests/shared/format.test.ts`

**Interfaces:**
- Produces: `formatEstimate(n: number | null): string`.

- [ ] **Step 1: Write the failing tests.**
  - `formatEstimate(null) === '–'`
  - `formatEstimate(0) === '0'`
  - `formatEstimate(0.4) === '<1'`
  - `formatEstimate(0.99) === '<1'`
  - `formatEstimate(1.4) === '~1'`
  - `formatEstimate(523.6) === '~524'`
  - `formatEstimate(1234) === '~1,234'`
  - tokens: `"series-follower": ["#6D83D9", "#A5B4FC"]`
- [ ] **Step 2:** Run `npx vitest run tests/shared/format.test.ts tests/web/tokens.test.ts`. Expect FAIL.
- [ ] **Step 3:** Implement `formatEstimate` next to `formatCompact`, and add it to the test's import. The old formatters in `StagedChart` / `FirstHourChart` stay until those files are removed in Tasks 8–9. New code uses `formatEstimate` only.
- [ ] **Step 4:** Run the same command. Expect PASS.
- [ ] **Step 5:** Commit: `feat(format): whole-number estimates and periwinkle follower token`.

### Task 6: Bottom sheet component

**Files:**
- Create: `src/web/components/BottomSheet.tsx`
- Modify: `src/web/styles.css`, `src/web/motion.ts` if motion tokens live there
- Test: `tests/web/motionCss.test.ts` (reduced-motion rule present)

**Interfaces:**
- Produces: `BottomSheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode })`.
- It renders a native `<dialog>` opened with `showModal()`, so focus trapping and Esc come for free.
- Clicking the backdrop closes it. The close button reads "Done".
- Motion: 300ms `--ease-out` rise of 16px plus fade; under reduced motion, fade only.

- [ ] **Step 1:** Write a failing test: `motionCss.test.ts` asserts the sheet's keyframes exist and that a `prefers-reduced-motion` override removes the transform.
- [ ] **Step 2:** Run `npx vitest run tests/web/motionCss.test.ts`. Expect FAIL.
- [ ] **Step 3:** Implement. Style it like reference `11-info-sheet-chart.png`: surface fill, 20px top radius, `--line` border, 18px padding, max 80vh with scroll.
- [ ] **Step 4:** Run the same command. Expect PASS.
- [ ] **Step 5:** Commit: `feat(ui): bottom sheet`.

### Task 7: ViewsChart (shared chart for post and Home)

**Files:**
- Create: `src/web/charts/readout.ts`, `src/web/charts/viewsOption.ts`, `src/web/components/charts/ViewsChart.tsx`
- Test: `tests/web/readout.test.ts`, `tests/web/viewsOption.test.ts`

**Interfaces:**
- Consumes: Task 2 (`Capture`, `resample`, `findGaps`, `WINDOWS`), Task 3 (`PostDetail.usual`), Task 5 (`formatEstimate`), and the existing `ChartTheme` / `EChart`.
- Produces:
```ts
// readout.ts
export type Readout =
  | { kind: 'idle-all'; views: number; ageMin: number; ratio: number | null }
  | { kind: 'idle-split'; nonFollowerPct: number | null; ageMin: number; follower: string; nonFollower: string }
  | { kind: 'point'; ageMin: number; t: number; views: number; follower: string; nonFollower: string; usual: number | null; note: string | null } // note: "Projected from the 9:41 PM update" | "No follower split yet" | null
  | { kind: 'gap'; fromMin: number; toMin: number; a: number; b: number };
export function idleReadout(view: ChartView, caps: Capture[], usualAt: (age: number) => number | null): Readout;
export function pointReadout(view: ChartView, pt: Capture, usualAt: (age: number) => number | null): Readout;
export function nearest(caps: Capture[], ageMin: number, gaps: Gap[]): { cap: Capture } | { gap: Gap; a: Capture; b: Capture };
// viewsOption.ts
export function viewsOption(input: { view: ChartView; win: WindowKey; caps: Capture[]; gaps: Gap[]; usual: { ages: number[]; views: number[] } | null; nowAgeMin: number; theme: ChartTheme; draw: boolean }): EChartsOption;
// ViewsChart.tsx
export function ViewsChart(props: { view: ChartView; win: WindowKey; caps: Capture[]; gaps: Gap[]; usual: PostDetail['usual']; nowAgeMin: number; postedAt: number; label: string; compact?: boolean }): JSX.Element;
```

- [ ] **Step 1: Write the failing tests.**
  - `readout.test.ts`:
    - `idle-all` ratio is `views / usual(age)`, and `null` without usual.
    - `pointReadout` formats split values with `formatEstimate` (0.4 → `'<1'`).
    - The note is "Projected from the 9:41 PM update" when `pt.projected`. It uses `splitUpdateAt` formatted with `toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })`; the test pins `en-US` / UTC.
    - The note is "No follower split yet" when `follower === null` on the split view.
    - `nearest` returns `{gap}` for an age strictly inside a past gap, and the nearest capture otherwise.
  - `viewsOption.test.ts`:
    - All view: one dashed `6 5` usual series spanning the window.
    - A run has 1 line series per contiguous run, with `showSymbol` false and width 3.
    - One dotted `2 4` bridge per past gap, between the gap's bounding captures.
    - One `markArea` per gap with the stripe pattern, and the label `No data yet` only on live gaps.
    - Split view: no usual series; 2 lines; projected stretches as separate dashed `6 4` series.
    - `yAxis.max === 1.12 * max`; `splitNumber` 2.
    - No `areaStyle` on any series.
- [ ] **Step 2:** Run `npx vitest run tests/web/readout.test.ts tests/web/viewsOption.test.ts`. Expect FAIL.
- [ ] **Step 3:** Implement.
  - `ViewsChart` renders the readout slot (fixed height 92px, 64px in `compact`) above the chart.
  - The overlay has a guide line and two knobs. The second knob sits on the usual line in the All view, coloured `--ink-3`. In the split view it sits on the follower line, coloured `--series-follower` (the demo had this wrong).
  - Pointer handling follows the reference: `pointerdown` with capture, `touch-action: pan-y`, clear on `pointerup` (touch) and `pointerleave` (mouse).
  - ArrowLeft/ArrowRight step through points on the focused plot; Esc clears.
  - Keep `aria-label={label}` on the plot.
  - Draw-in animation 600ms only on first render and on window/view change.
- [ ] **Step 4:** Run the same command, then `npm run typecheck`. Expect PASS.
- [ ] **Step 5:** Commit: `feat(chart): ViewsChart with drag readout, gaps and projected stretches`.

### Task 8: Post page: Views over time tile, hint, tabs, What's driving it, Audience

**Files:**
- Create: `src/web/components/post/ViewsOverTime.tsx`, `src/web/components/post/DrivingPanel.tsx`, `src/web/components/post/AudienceSoon.tsx`, `src/web/flags.ts`
- Modify: `src/web/routes/PostPage.tsx:144-173`
- Remove: `src/web/components/charts/StagedChart.tsx`, `src/web/chartStages.ts`, `src/web/charts/postSeries.ts`, `src/web/components/charts/TractionPanel.tsx`, `tests/web/chartStages.test.ts`, `tests/web/postSeries.test.ts`
- Test: `tests/e2e/views-over-time.spec.ts` (new); update `tests/e2e/split-post.spec.ts` and `tests/e2e/redesign-post.spec.ts` (delete assertions on removed elements, keep the rest)

**Interfaces:**
- Consumes: Tasks 2–7.
- Produces: `useFlags(): { flags: Set<string> | null; set: (flag: string) => Promise<void> }`. `null` means not loaded yet, or failed; the hint shows only when `flags !== null && !flags.has('gap-hint')`. Query key `['flags']`.

- [ ] **Step 1: Write failing e2e tests** in `views-over-time.spec.ts`, using `page.route('**/api/posts/<id>')` fixtures like `split-post.spec.ts` and `page.route('**/api/me/flags*')`. Run each at 390×844 and 1440×900:
  - Chips `All` and `Follower vs Non-follower` exist with `aria-pressed`.
  - On the split view, the `6h`/`12h`/`48h` buttons are disabled, and a selected `12h` falls back to `1h`.
  - Idle readout text matches `/views at 1 h/` and contains `× your usual`.
  - A fixture with 2 earlier posts shows no `× your usual` and no "Your usual" legend item.
  - Hovering the plot at 42 min shows a readout containing `~` numbers and no decimal point in any `~` value.
  - Live-gap fixture:
    - "No data yet" is visible, and the hint text starts with "Why the line stops".
    - Clicking "Got it" sends `PUT /api/me/flags/gap-hint`.
    - After reload with flags `['gap-hint']`, there is no hint.
  - With the flags route returning 500, there is no hint and the chart still renders.
  - Past-gap fixture: hovering inside the gap shows "No captures here."
  - The (i) button opens a dialog containing "Show as table". Expanding it shows a table row per plotted point.
  - The tabs `Overview` / `Audience`: Audience shows "Where your viewers are from" and "of 100 followers".
  - The page has no `[aria-label="Traction summary"]`.
  - "What's driving it" shows `Pace` with `Faster` or `Slower`. With 2 earlier posts it shows "views in the last 15 min" and no ×.
- [ ] **Step 2:** Run `npm run test:e2e -- views-over-time`. Expect FAIL.
- [ ] **Step 3:** Implement and wire `PostPage`: tabs → stats (unchanged) → `ViewsOverTime` → `DrivingPanel`; similar post, comments and Capture gaps stay as they are.
  - `DrivingPanel` verdicts follow spec §5.5:
    - Pace uses `data.pace`.
    - Shares + saves per 100 = `(shares + saved) / views * 100` from `post.latest`, against the median of the same metric over `data.previous` (first 10 with non-null values). Show a verdict only with ≥ 3 values.
    - Reach / views works the same way.
    - The other rows show their value with no verdict.
  - Copy is verbatim from the Global Constraints.
- [ ] **Step 4:** Run `npm run test:e2e` (the full suite) and `npm test`. Expect PASS. Then run the verify loop: screenshots at 390 and 1440, dark and light, in the states no gap, live gap with hint, hint dismissed, past gap with drag inside, split drag, cold start, Audience, and the (i) sheet. Compare each against references `01`–`14` by name, and list any differences in the task report.
- [ ] **Step 5:** Commit: `feat(post): Views over time, pace, gap hint, What's driving it and Audience tab`.

### Task 9: Home chart at a glance

**Files:**
- Modify: `src/web/home/HeroTile.tsx:77`, `src/web/home/heroModel.ts`
- Remove: `src/web/home/FirstHourChart.tsx`
- Test: `tests/web/heroModel.test.ts`, `tests/e2e/split-home.spec.ts` and `tests/e2e/redesign-home.spec.ts` (replace assertions on removed SVG parts)

**Interfaces:**
- Consumes: Tasks 2, 3 and 7.
- `HeroModel.chart` becomes `{ caps: Capture[]; gaps: Gap[]; usual: PostDetail['usual']; win: WindowKey; nowAgeMin: number; postedAt: number } | null`, with `win = defaultWindow(age)`.

- [ ] **Step 1: Write the failing tests.**
  - `heroModel.test.ts`: a 30-min-old post gives `chart.win === '1h'`; a 3-hour-old post gives `'6h'`. The chip ratio uses `detail.usual` at the latest age.
  - e2e: the Home hero has no `[role="group"][aria-label="Time window"]` and no chips. Hovering the chart shows a readout with `~` split values.
- [ ] **Step 2:** Run `npx vitest run tests/web/heroModel.test.ts && npm run test:e2e -- home`. Expect FAIL.
- [ ] **Step 3:** Implement: `<ViewsChart compact view="all" … />`.
- [ ] **Step 4:** Run the same commands, plus `npm test`. Expect PASS. Then run the verify loop on Home at 390 and 1440, dark and light, live and not live.
- [ ] **Step 5:** Commit: `feat(home): hero chart uses ViewsChart at a glance`.

### Task 10: Sparklines in the same line style

**Files:**
- Modify: `src/web/components/Sparkline.tsx`, `src/web/components/post/SimilarPost.tsx`
- Create: `src/web/charts/downsample.ts`
- Test: `tests/web/downsample.test.ts`

**Interfaces:**
- Produces: `downsample<T extends { t: number }>(pts: T[], max: number): T[]`. It keeps the first and last points and picks evenly spaced real points, without averaging.

- [ ] **Step 1: Write the failing tests.**
  - 300 points with max 30 → 30 points, the same first and last, each one an element of the input.
  - 10 points with max 30 → unchanged.
- [ ] **Step 2:** Run `npx vitest run tests/web/downsample.test.ts`. Expect FAIL.
- [ ] **Step 3:** Implement. `Sparkline` uses `downsample(points, 30)`, a 2px stroke with round joins, and keeps its end dot. The `SimilarPost` curve uses `downsample` to 30 with the same stroke.
- [ ] **Step 4:** Run `npm test`. Expect PASS. Then screenshot Home (followers tile) and the post page (similar post) at 390.
- [ ] **Step 5:** Commit: `feat(charts): Instagram-like sparklines`.

### Task 11: DESIGN.md and final verification

**Files:**
- Modify: `DESIGN.md` per spec §8 (the Charts section, the token rows at lines 24 and 122, components, motion, and the removal of split-source badges and projected marks)

- [ ] **Step 1:** Update `DESIGN.md`.
  - Re-run the dataviz `validate_palette.js` for the signal, follower and ink-3 colours in `--mode light` and `--mode dark`, and paste the result lines.
  - Link the reference folder.
- [ ] **Step 2:** Run `npm run typecheck && npm test && npm run test:e2e`. All must pass; show the output.
- [ ] **Step 3:** Run `npx impeccable detect src/web` and `npx impeccable detect http://localhost:5173`. Fix any new P0 or P1 findings.
- [ ] **Step 4:** Commit: `docs(design): charts, tokens and components for views over time`.

---

## Later (not this branch)
- Light mode: teal vs the ink-3 usual line has low colour-blind separation (CVD ΔE 2.9). Consider a darker usual grey.
- Tune the pace stretches against real posts.
- Long-press to start dragging, if accidental drags happen.
- Audience: when the account reaches 100 followers, probe `follower_demographics` and `engaged_audience_demographics` read-only, then design the real tab.
