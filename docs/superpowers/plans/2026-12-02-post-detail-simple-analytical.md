# Post detail Simple and Analytical views: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Implementer subagents run on the Sonnet model. UI tasks also follow `~/.claude/UI-WORKFLOW.md`, Scenario 2.

**Goal:** Give the post detail page a Simple view (dark stats band with up/down percentages) and an Analytical view (per-metric boxes compared with the last 5 or 15 posts), a simpler magenta follower chart, and two new sections: most similar post and top comments.

**Architecture:** The Worker adds comparison data, a similar post and stored comments to the existing `GET /api/posts/:id` response; all arithmetic lives in pure shared functions so the browser and the Worker agree. The collector gains one optional Instagram call (comments) that can never fail a tick. The page composes small presentational components in `src/web/components/post/` from a pure view-model helper, so React files hold layout only.

**Tech Stack:** TypeScript, React 19, TanStack Query and Router, Tailwind 4 (tokens in `src/web/styles.css`), ECharts (existing chart only; new mini charts are inline SVG), Hono on Cloudflare Workers, D1, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-02-post-detail-simple-analytical-design.md`. Visual reference: `docs/superpowers/specs/assets/2026-12-02-post-detail/sketch.html` plus PNGs. Read both before any task.

## Global Constraints

- Colour values, copy strings and formulas come verbatim from the spec (sections 3.6, 3.x, 4.2, 4.3). Do not invent tokens; use the Tailwind names generated from `@theme` in `styles.css`.
- Status is never colour-only: every percent has an arrow icon and screen-reader text ("above/below your last N posts").
- Touch targets are at least 44px. Numbers use the existing `num` class.
- No new npm dependencies. No React component test framework; logic goes in pure functions tested in `tests/shared` or `tests/web`, UI is proven by Playwright and the verify loop.
- Comment text and usernames render as React text nodes only. Never pass them to `dangerouslySetInnerHTML` or an ECharts HTML formatter.
- Change only what the spec's change list names. Note anything else for the Later list at the bottom of this file.
- Commands: `npm test` (unit + worker), `npm run typecheck`, `npm run test:e2e` (starts `npm run demo:ci` itself on port 8787). Run `npm test` and `npm run typecheck` after every task, not just the new tests.
- Commit after each task, conventional-commit style as in `git log`.

## Review Focus

1. **First post ever, or no earlier post has a snapshot at this age:** numbers show with no percent, the grid shows no bars and "No earlier posts to compare", the similar section shows its empty state. No `NaN`, no `Infinity%`. (Tests in Tasks 2 and 5.)
2. **Reel with `follows` and `profileVisits` null:** those metrics are absent from band and grid, and the desktop band still fills its width. (Task 5 test, Task 6 screenshot.)
3. **Earlier average is 0** (for example no comments on any earlier post at this minute): number shows, no percent. (Task 2 test.)
4. **Token lacks the comments permission:** the tick completes, `account.last_error` stays null, no capture gap is written, the section shows the permission message. (Task 4 tests.)
5. **Hostile or long comment text** (`<img onerror>`, 2,000 characters, emoji): shown as text, clamped to three lines, page does not scroll sideways at 390px. (Task 8 e2e and screenshot.)

## File map

| File | Responsibility |
|---|---|
| `src/shared/compare.ts` (new) | Metric keys, comparison arithmetic, views curve, curve match. Pure. |
| `src/shared/api-types.ts` | New `PostDetail` fields and their types. |
| `src/shared/schedule.ts` | `commentsIntervalMinutes`. |
| `src/shared/demoCurves.ts` | `demoComments`. |
| `migrations/0004_comments.sql` (new) | `media_comment` table, two columns on `media`. |
| `src/worker/db.ts` | New SQL constants, `replaceComments`, `setCommentsError`. |
| `src/worker/ig/client.ts`, `fake.ts` | `mediaComments`. |
| `src/worker/collector.ts` | Comments fetch step. |
| `src/worker/api.ts` | Fill the new `PostDetail` fields. |
| `src/web/postView.ts` (new) | View model for band and grid, labels, stored preferences. Pure. |
| `src/web/components/post/` (new) | `Delta`, `ViewToggle`, `StatsBand`, `MetricGrid`, `SimilarPost`, `TopComments`. Layout only. |
| `src/web/components/charts/MinuteSplitChart.tsx` | Simplified chart. |
| `src/web/routes/PostPage.tsx` | Composition, header time, refresh button. |
| `src/web/styles.css`, `DESIGN.md`, `PRODUCT.md`, `docs/SETUP.md` | Tokens and documentation. |

Order: Task 0 first. Tasks 1 and 2 are independent and can run in parallel. Tasks 3 to 9 run in order.

---

### Task 0: Baseline

**Files:** Create `docs/superpowers/specs/assets/2026-12-02-post-detail/before/*.png`.

- [ ] **Step 1:** Create the worktree (superpowers:using-git-worktrees), run `npm ci`, `npm test`, `npm run typecheck`, `npm run test:e2e`. Expected: all pass. If anything fails, stop and report; do not fix.
- [ ] **Step 2:** Start `npm run demo`, and with Playwright take "before" screenshots at 1440×900 and 390×844, in light and dark (`browser_emulate_media`), of: Home, Posts, and the post "3 things I wish I knew before starting out" (full page). Save them in the `before/` folder with names like `post-desktop-light.png`.
- [ ] **Step 3:** Commit: `docs: before screenshots for post detail redesign`.

### Task 1: Colour tokens and design docs

**Files:** Modify `src/web/styles.css`, `DESIGN.md`, `PRODUCT.md`. Test: `tests/web/tokens.test.ts` (new).

**Interfaces — Produces:** Tailwind colours `band`, `band-ink`, `band-ink-2`, `band-line`, `band-good`, `band-bad` (for example `bg-band`, `text-band-good`); changed values for `accent`, `accent-soft`, `series-follower`, `series-nonfollower`.

- [ ] **Step 1: Failing test.** `tests/web/tokens.test.ts` reads `src/web/styles.css` with `node:fs`, splits it at `@media (prefers-color-scheme: dark)`, and asserts each token in spec section 3.6 has the light value before the split and the dark value after it (for example light contains `--accent: #c13584;`, dark contains `--accent: #f06ba8;`), and that `@theme` contains `--color-band: var(--band);` and the five other band mappings.
- [ ] **Step 2:** Run `npx vitest run tests/web/tokens.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Edit `:root`, the dark block and `@theme` in `styles.css` to the spec values. The band tokens that are the same in both modes are declared once in `:root`.
- [ ] **Step 4:** Update `DESIGN.md` (accent row and description, series table, a "Stats band" entry under components, the contrast exception, never-do list keeps "no gradient") and `PRODUCT.md` (anti-reference stays the gradient; note the flat magenta accent), using the wording in spec section 3.6.
- [ ] **Step 5:** Run the test, `npm test`, `npm run typecheck`. Expected: PASS.
- [ ] **Step 6: Verify loop (wider impact).** Expectation: Home and Posts look identical to `before/` except that orange is now magenta and the follower series is light pink; nothing moved. Screenshot Home and Posts at both viewports in light and dark, compare, check the console. Check that magenta text on paper (`Live` badge) is still readable.
- [ ] **Step 7:** Commit: `feat(web): Instagram magenta accent and stats band tokens`.

### Task 2: Shared comparison and similarity functions

**Files:** Create `src/shared/compare.ts`. Test: `tests/shared/compare.test.ts` (new).

**Interfaces — Produces:**
```ts
export const METRIC_KEYS = ['views','reach','likes','comments','shares','saved','follows','profileVisits'] as const;
export type MetricKey = (typeof METRIC_KEYS)[number];
export type MetricValues = Record<MetricKey, number | null>;
export interface Comparison { avg: number; deltaPct: number; n: number }
/** n = how many non-null previous values were averaged. */
export function compareMetric(value: number | null, previous: (number | null)[]): Comparison | null;
/** Index = whole minute 0..uptoMin. Carries the last known views forward; 0 before the first point. */
export function viewsCurve(points: { t: number; views: number | null }[], postedAt: number, uptoMin: number): number[];
/** Compares indices 1..n, n = min(a.length, b.length) - 1. null if n < 3 or the denominator is 0. */
export function curveMatch(a: number[], b: number[]): number | null;
export function mostSimilar(target: number[], candidates: { id: string; curve: number[] }[]): { id: string; match: number } | null;
```

- [ ] **Step 1: Failing tests** (`tests/shared/compare.test.ts`), with these assertions:
  - `compareMetric(1284, [820,1010,760,1150,910])` equals `{ avg: 930, deltaPct: 38, n: 5 }`.
  - `compareMetric(7, [9, null, 12])` has `n: 2`, `avg: 10.5`, `deltaPct: -33`.
  - `compareMetric(5, [])`, `compareMetric(5, [null, null])`, `compareMetric(5, [0, 0])` and `compareMetric(null, [1, 2])` are all `null`.
  - `compareMetric(10, [10])` has `deltaPct: 0`.
  - `viewsCurve([{t: P+2*MIN, views: 10}, {t: P+4*MIN, views: null}, {t: P+5*MIN, views: 30}], P, 6)` equals `[0,0,10,10,10,30,30]`.
  - `viewsCurve([], P, 3)` equals `[0,0,0,0]`.
  - `curveMatch([0,10,20,30],[0,10,20,30])` is `1`; `curveMatch([0,10,20,30],[0,5,10,15])` is `0.5`; `curveMatch([0,1,2],[0,1,2])` is `null` (n = 2); `curveMatch([0,0,0,0],[0,0,0,0])` is `null`.
  - `mostSimilar([0,10,20,30], [{id:'a',curve:[0,5,10,15]},{id:'b',curve:[0,9,19,29]}])` returns id `'b'`; with two identical candidates it returns the first; with `[]` it returns `null`.
- [ ] **Step 2:** Run `npx vitest run tests/shared/compare.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3:** Implement to the signatures and spec sections 4.2 and 4.3.
- [ ] **Step 4:** Run the test, `npm test`, `npm run typecheck`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat: comparison and curve-match functions`.

### Task 3: API returns points, previous posts and the similar post

**Files:** Modify `src/shared/api-types.ts`, `src/worker/db.ts`, `src/worker/api.ts`. Test: `tests/worker/api.test.ts`, `tests/worker/query-plans.test.ts` (covered by `HOT_QUERIES`).

**Interfaces — Consumes:** Task 2 exports. **Produces** (in `api-types.ts`):
```ts
export interface PreviousPost { id: string; postedAt: number; values: MetricValues }
export interface SimilarPost { id: string; caption: string | null; thumbnailUrl: string | null; mediaProductType: string | null; postedAt: number; match: number; curve: number[] } // curve length 61
export interface TopComment { username: string | null; text: string; likeCount: number; at: number }
// PostDetail gains:
points: MediaPoint[]; compareAgeMin: number | null; previous: PreviousPost[]; similar: SimilarPost | null;
comments: { items: TopComment[]; error: 'permission' | 'other' | null; fetchedAt: number | null };
```
In this task `comments` is always `{ items: [], error: null, fetchedAt: null }`; Task 4 fills it.

SQL constants to add to `db.ts` and to `HOT_QUERIES`:
- `PREV_AT_AGE_SQL` (binds: account_id, posted_at, age minutes): the 15 newest media of the account with `posted_at <` the bind, each left-joined to its snapshot with the greatest `capture_minute` among those with `minutes_since_post <=` the bind; ordered newest first.
- `PREV_FIRST_HOUR_SQL` (binds: account_id, posted_at): `media_id, captured_at, views` for the same 15 media where `minutes_since_post <= 60`, ordered by `media_id, capture_minute`; plus the media columns needed for `SimilarPost` (a second small select by id is fine).

- [ ] **Step 1: Failing tests** added to `tests/worker/api.test.ts`, using the existing `addPost` / `addSnap` helpers:
  - *previous at same age:* three posts A (oldest), B, C (newest, the target). A has snapshots at ages 5 and 10 with views 100 and 200; B at age 5 with views 50; C at ages 5 and 7 with views 80 and 120. `GET /api/posts/C` returns `compareAgeMin` 7, `points.length` 2, `previous` ids `['B','A']`, `previous[0].values.views` 50, `previous[1].values.views` 100 (age-10 snapshot excluded).
  - *earlier post with no snapshot yet at that age:* its `values.views` is `null` and it is still listed.
  - *limit:* with 17 earlier posts, `previous.length` is 15 and the two oldest are absent.
  - *no earlier posts:* `previous` is `[]`, `similar` is `null`.
  - *similar:* target with views 10,20,30,40 at ages 1..4; earlier post X with 10,20,30,41 and earlier post Y with 1,2,3,4 at the same ages, both with a snapshot at age 60. `similar.id` is `'X'`, `similar.match` is greater than 0.9, `similar.curve.length` is 61.
  - *too young:* target whose only snapshot is at age 2 has `similar: null`.
  - *regression:* the existing detail test still passes unchanged (existing fields untouched).
- [ ] **Step 2:** Run `npx vitest run tests/worker/api.test.ts`. Expected: new tests FAIL.
- [ ] **Step 3:** Add the types, the SQL (and `HOT_QUERIES` entries with representative binds), and fill the fields in the `/api/posts/:id` handler. `compareAgeMin` is `(latest.captured_at - posted_at) / 60000`. Build curves with `viewsCurve(..., 60)` and pick with `mostSimilar`, comparing over `min(60, floor(compareAgeMin))` minutes.
- [ ] **Step 4:** Run `npm test` (includes `query-plans.test.ts`; if a new query scans a table, fix the query or add an index in a new migration), `npm run typecheck`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(api): previous-post comparison and similar post in post detail`.

### Task 4: Comments: schema, client, collector, API

**Files:** Create `migrations/0004_comments.sql`, `tests/fixtures/comments.json`, `tests/fixtures/error-10-comments.json`. Modify `src/worker/ig/client.ts`, `src/worker/ig/fake.ts`, `src/shared/demoCurves.ts`, `src/shared/schedule.ts`, `src/worker/db.ts`, `src/worker/collector.ts`, `src/worker/api.ts`, `scripts/seed-demo.ts`, `docs/SETUP.md`. Tests: `tests/worker/ig-client.test.ts`, `ig-fake.test.ts`, `collector.test.ts`, `api.test.ts`, `schema.test.ts`, `tests/shared/schedule.test.ts`, `demoCurves.test.ts`.

**Interfaces — Produces:**
```ts
// client.ts
export interface IgComment { id: string; text: string; username: string | null; likeCount: number; timestamp: number } // timestamp epoch ms
// InstagramClient gains:
mediaComments(mediaId: string): Promise<IgResult<IgComment[]>>;
// schedule.ts
export function commentsIntervalMinutes(ageMin: number): 5 | 60 | null; // <0 null; <720 → 5; <3600 → 60; else null
// demoCurves.ts
export function demoComments(seed: number, ageMin: number): { id: string; text: string; username: string; likeCount: number; ageMin: number }[];
// db.ts
export async function replaceComments(db: D1Database, mediaId: string, comments: IgComment[], now: number): Promise<void>; // deletes the post's rows, inserts these, sets comments_fetched_at = now, comments_error = NULL
export async function setCommentsError(db: D1Database, mediaId: string, kind: 'permission' | 'other', now: number): Promise<void>; // sets both columns, keeps stored comments
export const TOP_COMMENTS_SQL: string; // username, text, like_count, commented_at for one media, ORDER BY like_count DESC, commented_at DESC LIMIT 3
// MediaRow gains: comments_fetched_at: number | null; comments_error: string | null
// TickReport gains: commentsFetched: string[]
```
Migration:
```sql
CREATE TABLE media_comment (
  media_id TEXT NOT NULL, comment_id TEXT NOT NULL, username TEXT, text TEXT NOT NULL,
  like_count INTEGER NOT NULL DEFAULT 0, commented_at INTEGER NOT NULL,
  PRIMARY KEY (media_id, comment_id)
);
CREATE INDEX media_comment_top ON media_comment(media_id, like_count DESC, commented_at DESC);
ALTER TABLE media ADD COLUMN comments_fetched_at INTEGER;
ALTER TABLE media ADD COLUMN comments_error TEXT;
```

- [ ] **Step 1: Failing tests.**
  - `schedule.test.ts`: `commentsIntervalMinutes(-1)` null, `(0)` 5, `(719)` 5, `(720)` 60, `(3599)` 60, `(3600)` null.
  - `demoCurves.test.ts`: `demoComments(7, 0)` is `[]`; `demoComments(7, 30)` has between 1 and 6 items, same result on a second call, every `likeCount >= 0`, ids unique.
  - `ig-client.test.ts`: with `comments.json` (three comments, one without `username`, one without `like_count`) the request URL contains `/123/comments`, `fields=id,text,username,like_count,timestamp` and `limit=50`; the result maps `like_count` to `likeCount` (missing → 0), missing username → `null`, ISO timestamp → epoch ms. With `error-10-comments.json` (Graph error code 10) it throws `IgError` with `kind: 'permission'`.
  - `ig-fake.test.ts`: `mediaComments` for a seeded demo post aged 30 min returns the `demoComments` items with `timestamp = postedAt + ageMin * 60000`.
  - `collector.test.ts` (stub client): (a) a tracking post aged 10 min with `comments_fetched_at` null → comments stored, `report.commentsFetched` contains its id, `comments_fetched_at = now`; (b) run again 2 min later → `mediaComments` not called; (c) run 5 min later → called, and stored rows equal the new list (old rows gone); (d) client throws `IgError('permission', …)` → `report.error` is null, `account.last_error` is null, `capture_gap` has no new row, `media.comments_error = 'permission'`, the media snapshot for that tick was still stored; (e) client throws `IgError('token', …)` → tick aborts as today; (f) usage above 75% → `mediaComments` not called; (g) a post aged 3700 min → not called.
  - `api.test.ts`: four stored comments with likes 1, 9, 9, 4 → `comments.items` has 3, ordered 9 (newer), 9 (older), 4; `comments.fetchedAt` set; with `comments_error = 'permission'` → `comments.error === 'permission'`; a post never fetched → `{ items: [], error: null, fetchedAt: null }`.
  - `schema.test.ts`: `media_comment` exists; `media` has the two columns.
- [ ] **Step 2:** Run `npm test`. Expected: the new tests FAIL.
- [ ] **Step 3:** Implement. Notes the tests do not determine:
  - Real client: one request, no paging; reuse the existing `request` / error-mapping path so `usagePct` and `scrubSecrets` apply.
  - Collector: a new loop after the media-insights loop, over the same `tracking` list. Due when `commentsIntervalMinutes(age)` is not null, `isDue(m.comments_fetched_at, interval, now)` and `!skip()`. On a non-token `IgError` or any other error call `setCommentsError` (kind `'permission'` only for `IgError.kind === 'permission'`, else `'other'`) and do **not** call `note()` or `recordGap()`.
  - `demoComments`: six canned texts and usernames in the file; the count visible grows with age; likes grow with age; all derived from `seed` so results are stable.
  - `seed-demo.ts`: insert `demoComments(seed, min(age, 3600))` rows and set `comments_fetched_at` for each seeded post, and add `media_comment` to its table-clear list.
  - `docs/SETUP.md` section 3 step 4: three permissions, adding `instagram_business_manage_comments`; add the troubleshooting line "Top comments says a permission is needed" pointing at regenerating the token.
- [ ] **Step 4:** Run `npm test`, `npm run typecheck`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat: collect and serve top comments`.

### Task 5: View model and preferences (pure)

**Files:** Create `src/web/postView.ts`. Test: `tests/web/postView.test.ts` (new).

**Interfaces — Consumes:** `MetricKey`, `compareMetric`, `Comparison` (Task 2); `PreviousPost` (Task 3). **Produces:**
```ts
export type ViewMode = 'simple' | 'analytical';
export type Range = 5 | 15;
export const METRIC_LABEL: Record<MetricKey, string>; // Views, Reach, Likes, Comments, Shares, Saves, Follows, Profile visits
export const GRID_LABEL: Record<MetricKey, string>;   // same, except profileVisits → 'Visits'
export interface MetricView {
  key: MetricKey; value: number;
  cmp: Comparison | null;
  bars: number[];   // non-null earlier values in range, oldest first
  line: number[];   // this post's non-null values for the metric, oldest first
}
/** Metrics in METRIC_KEYS order; a metric whose latest value is null is omitted. */
export function metricViews(latest: MediaPoint, points: MediaPoint[], previous: PreviousPost[], range: Range): MetricView[];
export function deltaView(deltaPct: number): { text: string; dir: 'up' | 'down' | 'flat'; sr: (n: number) => string };
export function readViewMode(s: Pick<Storage, 'getItem'> | null): ViewMode;   // key 'gd.post.view', default 'simple'
export function readRange(s: Pick<Storage, 'getItem'> | null): Range;         // key 'gd.post.range', default 5
export function savePref(s: Pick<Storage, 'setItem'> | null, key: 'gd.post.view' | 'gd.post.range', value: string): void; // swallows storage errors
```

- [ ] **Step 1: Failing tests:**
  - A reel `latest` with `follows: null, profileVisits: null` yields 6 views with keys `views, reach, likes, comments, shares, saved`.
  - With 7 `previous` posts (newest first, views 7,6,5,4,3,2,1) and range 5: the `views` item has `bars` `[3,4,5,6,7]` and `cmp.n` 5; with range 15: `bars` `[1,2,3,4,5,6,7]` and `cmp.n` 7.
  - `previous: []` → every `cmp` is `null` and every `bars` is `[]`.
  - `line` for `views` from points with views `10, null, 30` is `[10, 30]`.
  - `deltaView(38)` → text `'38%'`, dir `'up'`, `sr(5)` `'above your last 5 posts'`; `deltaView(-22)` → `'22%'`, `'down'`, `'below your last 5 posts'`; `deltaView(0)` → `'0%'`, `'flat'`, `'same as your last 5 posts'`.
  - `readViewMode(null)` is `'simple'`; a storage returning `'analytical'` gives `'analytical'`; returning `'junk'` gives `'simple'`; a storage whose `getItem` throws gives `'simple'`. `readRange` likewise with `'15'` → 15, anything else → 5. `savePref` with a throwing `setItem` does not throw.
- [ ] **Step 2:** Run `npx vitest run tests/web/postView.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm test`, `npm run typecheck`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(web): post view model and stored view preferences`.

### Task 6: [UI] Header, view toggle, stats band, metric grid

**Files:** Create `src/web/components/post/Delta.tsx`, `ViewToggle.tsx`, `StatsBand.tsx`, `MetricGrid.tsx`. Modify `src/web/routes/PostPage.tsx`. Test: `tests/e2e/demo.spec.ts`.

**Interfaces — Consumes:** Task 5 exports; `RefreshButton`; tokens from Task 1. **Produces:** components with these props:
```ts
Delta({ deltaPct, n, onBand }: { deltaPct: number; n: number; onBand?: boolean })
ViewToggle({ mode, onChange }: { mode: ViewMode; onChange: (m: ViewMode) => void })
StatsBand({ metrics }: { metrics: MetricView[] })                      // <section aria-label="Stats">
MetricGrid({ metrics, range, onRange }: { metrics: MetricView[]; range: Range; onRange: (r: Range) => void }) // <section aria-label="Metrics compared">
```

- [ ] **Step 1: Failing e2e tests** in `tests/e2e/demo.spec.ts` (open the post "3 things I wish I knew before starting out" from `/posts`):
  - *simple by default:* `getByRole('region', { name: 'Stats' })` is visible; `getByRole('button', { name: 'Analytical view' })` has `aria-pressed="false"`; the region contains the text `Views` and at least one `%`.
  - *toggle and range:* click the button → `aria-pressed="true"`, region `Metrics compared` visible, region `Stats` hidden; `getByRole('button', { name: 'Last 15 posts' })` click → it has `aria-pressed="true"` and text matching `/avg of last \d+/` is visible; reload the page → still Analytical with "Last 15 posts" pressed.
  - *header time:* the header contains text matching `/^\d+ (min|h|d) ago$|^just now$/` and no text `Posted`.
  - *refresh on the post page:* `getByRole('button', { name: 'Refresh' })` is visible.
- [ ] **Step 2:** Run `npm run test:e2e`. Expected: new tests FAIL, old ones pass.
- [ ] **Step 3: Build**, matching `sketch.html` (band at `.band`, grid at `.grid`, toggle at `.toggle`, switch at `.range`; breakpoints: the "m" layout below `lg`, the "d" layout from `lg`):
  - `PostPage`: remove `Totals`. Hold `mode` and `range` in state initialised from `readViewMode` / `readRange` (`window.localStorage` inside try/catch), save on change. Hold `asOf` in state; set it to `Date.now()` in an effect keyed on `detail.dataUpdatedAt` and `mode`; the header shows `formatRelative(post.postedAt, asOf)` with no "Posted". Everything else that uses `now` keeps `useNow()`.
  - Put `RefreshButton` in the back-link row, right-aligned.
  - `Delta`: the two arrow SVG paths are in `sketch.html` (`UP`, `DOWN`); `flat` shows no arrow in `text-ink-2` (`text-band-ink-2` on the band).
  - `StatsBand`: desktop column count equals `metrics.length`.
  - `MetricGrid`: inline SVG per cell as in `cellChart` in the sketch (line from `line`, bars from `bars` plus this value, dashed average); when `bars` is empty show the number, the line, and "No earlier posts to compare" in place of bars and average. Text "avg of last {cmp.n}".
  - The band and the grid render only when `post.latest` exists (the Waiting state is unchanged).
- [ ] **Step 4:** Run `npm run test:e2e`, `npm test`, `npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Verify loop.** Expectation: at 390×844 the Simple view shows header, band rows and the top of the chart exactly as `phone-simple-light.png` / `phone-simple-dark.png`; Analytical as `phone-analytical-last5-light.png`; at 1440×900 as the two desktop PNGs. Screenshot Simple and Analytical, both ranges, both viewports, light and dark. Also check: keyboard Tab reaches toggle and both range buttons with a visible focus ring; a demo FEED post (8 metrics) and a REELS post (6 metrics); a freshly simulated post (Waiting state unchanged, then band with no percentages if it is the only young post); no console errors; no horizontal scroll at 390px. Compare the kept sections with `before/`. Fix and repeat, at most three rounds.
- [ ] **Step 6:** Commit: `feat(web): simple and analytical views on post detail`.

### Task 7: [UI] Simplify the follower chart

**Files:** Modify `src/web/components/charts/MinuteSplitChart.tsx`, `src/web/routes/PostPage.tsx` (panel heading only), `tests/e2e/demo.spec.ts`.

- [ ] **Step 1: Failing e2e:** change the existing "breakout post" test to expect the heading `Follower vs non-follower` and that the text `Estimated follower split` is absent; add that the chart panel contains the legend texts `Non-follower` and `Follower` and no text `Missed capture`.
- [ ] **Step 2:** Run `npm run test:e2e`. Expected: that test FAILS.
- [ ] **Step 3:** In the chart: remove the `Views` series, the `markArea` flag bands, the flag legend and its `Swatch` kinds, the y-axis labels and split lines (keep the axis itself hidden with `min: 0`); remove `stack` from both series; order the series follower first, non-follower second so non-follower draws on top; area opacity 0.28 follower, 0.2 non-follower; x-axis labels become `0 min, 15 min, 30 min, 45 min, 60 min` (`max: 60`, `interval: 15`). Keep the tooltip exactly as is except drop its `Views` line. In `PostPage` the panel shows the `h2` "Follower vs non-follower" with the two-item legend on the same row (wraps below on narrow widths) and no subtitle. Delete helpers that become unused (`flagBandColor`, `withAlpha`, hatch imports) only if nothing else imports them; `quality.ts` and `theme.ts` exports stay.
- [ ] **Step 4:** Run `npm run test:e2e`, `npm test`, `npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Verify loop.** Expectation: two overlapping pink areas, the stronger magenta on top, a title, a two-item legend and five time labels; nothing else. Screenshot both viewports, light and dark; hover a minute and screenshot the tooltip; check a post with capture gaps still renders (line breaks at the gap, no shading). Console clean.
- [ ] **Step 6:** Commit: `feat(web): simpler follower vs non-follower chart`.

### Task 8: [UI] Most similar post and top comments

**Files:** Create `src/web/components/post/SimilarPost.tsx`, `TopComments.tsx`. Modify `src/web/routes/PostPage.tsx`, `tests/e2e/demo.spec.ts`.

**Interfaces — Consumes:** `SimilarPost`, `TopComment` types and `PostDetail.similar`, `.comments`, `.points`, `.compareAgeMin` (Tasks 3, 4); `viewsCurve` (Task 2). **Produces:**
```ts
SimilarPostPanel({ similar, mine }: { similar: SimilarPost | null; mine: number[] })   // mine = viewsCurve(points, postedAt, min(60, floor(compareAgeMin)))
TopCommentsPanel({ comments, now }: { comments: PostDetail['comments']; now: number })
```

- [ ] **Step 1: Failing e2e:** on the same demo post, headings `Most similar post` and `Top comments` are visible; the similar panel contains text matching `/^\d+% match$/` and a link to another post (`href` matching `/posts/`); the comments panel has between 1 and 3 list items. Add a test using `page.route('**/api/posts/*', …)` that rewrites the JSON so `comments.items[0].text` is `<img src=x onerror="window.__x=1">` followed by 2,000 `a` characters: the literal text `<img` is visible, `window.__x` is undefined, and `document.documentElement.scrollWidth <= clientWidth` at 390px. A second rewrite with `comments.error = 'permission'` and no items shows `Comments need one more Instagram permission. See docs/SETUP.md.`; a third with `similar: null` shows `Not enough earlier posts to compare yet.`
- [ ] **Step 2:** Run `npm run test:e2e`. Expected: FAIL.
- [ ] **Step 3: Build**, matching `.more`, `.sim`, `.comments` in the sketch. The two panels sit in a grid directly under the chart row and above the bucket charts: one column below `lg`, two from `lg`. Similar chart: inline SVG, other post's 61-point curve dashed in `ink-3`, `mine` solid in `accent` with an end dot, labels `0 min` and `60 min`; both curves share one vertical scale. Match text is `{Math.round(match * 100)}% match`. Comment text uses `line-clamp-3` and `break-words`; the like count has a heart icon (`aria-hidden`) and screen-reader text "likes". Empty and permission copy verbatim from spec 3.5. The caption links with the router `Link` to `/posts/$id`.
- [ ] **Step 4:** Run `npm run test:e2e`, `npm test`, `npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Verify loop.** Expectation: as the lower half of the desktop and phone PNGs, minus the sentence the user removed. Screenshot both viewports, light and dark, plus the three rewritten states from Step 1. Console clean.
- [ ] **Step 6:** Commit: `feat(web): most similar post and top comments sections`.

### Task 9: [UI] Polish and final verification

- [ ] **Step 1:** Run `/impeccable polish post detail`, then `/impeccable harden post detail`. Apply only fixes inside the spec's change list.
- [ ] **Step 2:** Final verify loop on Home, Posts and Post detail (Simple, Analytical × both ranges) at 1440×900, 768×1024 and 390×844, light and dark; hover, focus, Waiting, not-found and error states. Save "after" screenshots next to `before/` in an `after/` folder.
- [ ] **Step 3:** Confirm `DESIGN.md` describes the band, the grid, the view toggle and the range switch as components. Run `npm test`, `npm run typecheck`, `npm run test:e2e` and paste the output in the report.
- [ ] **Step 4:** Commit: `docs: design system and after screenshots for post detail`.

After Task 9 the orchestrator dispatches the final reviewer (spec, this plan, the diff, before/after screenshots, the definition of done in `~/.claude/FEATURE-WORKFLOW.md`).

## Later list

- Reconsider traction strip, traction panel, bucket charts and capture gaps (owner will raise).
- Simple view following the chosen range.
- "Estimated" wording on the chart itself.

## Addendum (2026-12-02): Task 8b, chart stages

Added during the build at the owner's request. Runs after Task 8 and before Task 9. Behaviour: spec section 3.8; reference `assets/2026-12-02-post-detail/chart-stages.html`. A pure module `src/web/chartStages.ts` (stage table, `autoStage`, `reachedStages`, `stagePoints`, `stepLabel`, unit-tested first) feeds a new `StagedChart` component that replaces `MinuteSplitChart` and both `BucketChart` sections on the post page: at most about 12 straight-line points per window (15m, 1h, 12h, 60h), follower split on the first two stages only, dotted in-progress step, "Time window" switch. e2e updated for the default `60h` stage on old posts. Commit `feat(web): staged 12-point views chart replaces the bucket charts`.

## Addendum (2026-12-02): Task 4b, neutral hue retune

Added during the build at the owner's request ("Option A"). Runs after Task 4 and before Task 5. Values: spec section 3.7. Steps: extend `tests/web/tokens.test.ts` to pin every row of the 3.7 table (fail first), change the grey values in `src/web/styles.css` and in the reference `sketch.html`, update `DESIGN.md` (rose-neutral wording and the rule that neutrals follow the accent hue), run the verify loop on Home, Posts and a post page in light and dark, commit `feat(web): neutrals follow the magenta hue`.
