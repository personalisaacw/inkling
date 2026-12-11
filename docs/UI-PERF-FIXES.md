# UI and performance fixes: handoff list

Small visual and performance fixes left over from the Growth tab release (2026-12-11). None of them blocks anything. Each one is self-contained, so pick any order.

## Before you start

- Read `DESIGN.md` first. It is the source of truth for colours, spacing, radius and type. Don't add new values; use the tokens (`--ink`, `--ink-2`, `--ink-3`, `--line`, and so on).
- Read the "Showing data to people" section of `DESIGN.md`. Any wording you touch must follow it: plain words, no percentages, no "because" (describe timing, not cause).
- User-facing wording on the Growth screens lives in `src/shared/growthCopy.ts`, and every string there has a word-for-word test in `tests/shared/growthCopy.test.ts`. If you add or change a string, add or update its test.
- Run the app locally with the seeded demo (`npm run demo:ci`; check `package.json` for the exact scripts). Never test against the live site.
- For every visual fix, take before and after screenshots at desktop (1440×900) and phone (390×844), in light and dark mode. Check the browser console for errors.
- Tests before you open a PR: `npx vitest run`, `npm run typecheck`, `npx playwright test`. If port 8787 is busy, use `E2E_PORT=8798 npx playwright test`.
- The e2e run sometimes rewrites `docs/superpowers/specs/assets/2026-12-09-floating-pill-nav/after/final-blur-stripes.png`. Undo that with `git checkout -- <path>` before committing.

Sizes: **S** is under an hour, **M** is half a day.

---

## UI fixes

### 1. Range switch track is too faint in glass mode (S)
- **Where:** `src/web/components/SegmentedControl.tsx`, styles in `src/web/styles.css` (`.seg-pill`). It is shared by every screen that has a switch.
- **Problem:** On the glass surface style, the switch's background track barely shows, so it's hard to see it's a control.
- **Fix:** Give the track a 1px border in the glass surface style only (use `--line`). Leave the other surface styles alone.
- **Done when:** The track is clearly visible on glass in light and dark mode. Screenshot Growth, Posts and any other screen that uses the switch, because the change affects all of them.

### 2. Focus outline on the selected switch option is nearly invisible (S)
- **Where:** `SegmentedControl.tsx`, and the global `:focus-visible` rule at `src/web/styles.css:125`.
- **Problem:** When you Tab onto the selected option, the outline is paper-coloured and disappears against the selected pill. Keyboard users can't see where they are.
- **Fix:** Make the focus outline on the selected option use a colour that contrasts with the pill (for example `--ink`), with an offset so it sits outside the pill.
- **Done when:** Tabbing through the switch shows a clearly visible ring on every option, selected or not, in light and dark mode.

### 3. Blank grey thumbnail in "After your posts" (S)
- **Where:** `src/web/growth/AfterPosts.tsx:10`, the fallback box with `bg-line`.
- **Problem:** When a post has no thumbnail, the row shows an empty grey box. The Posts list shows a small "REEL" or "POST" placeholder instead, which also helps tell apart two posts from the same day.
- **Fix:** Reuse the same placeholder the Posts list uses. Find it in the Posts list component; don't build a new one.
- **Done when:** A row without a thumbnail looks the same as it does in the Posts list. To test, make the thumbnail request fail with a route intercept in Playwright, or use a demo post without one.

### 4. Home Followers tile shows the raw server error (S)
- **Where:** `src/web/home/SupportTiles.tsx:25`, which renders `Followers unavailable: {error.message}`.
- **Problem:** On an error the tile shows technical text such as "Followers unavailable: boom", and there is no way to try again.
- **Fix:** Show a plain message without the raw error, such as "Couldn't load followers.", with a "Try again" button that refetches. Match how other Home tiles handle errors. Put the string in `growthCopy.ts` with a test.
- **Done when:** Forcing `/api/growth` to return a 500 in Playwright shows the plain message, and "Try again" reloads the tile.

### 5. Small hook at the right end of the chart line (S, investigate first)
- **Where:** `src/web/charts/growthOption.ts` and `src/web/components/charts/GrowthChart.tsx`.
- **Problem:** On Growth in the Month range, the line makes a tiny hook or kink at its last point, near "Today".
- **Fix:** Find out why first. It's probably the last two points being very close together in time, or line smoothing. Then fix the cause rather than hiding it.
- **Done when:** The Month line ends cleanly at 1440 and 390 wide, and the other ranges still look the same.

### 6. Exact follower count tooltip is unreachable on the Home tile (S)
- **Where:** `src/web/home/SupportTiles.tsx`, `src/web/components/MetricCard.tsx:39` (Tooltip), and the stretched link rule at `src/web/styles.css:376`.
- **Problem:** The whole tile is a link to Growth, and that link covers the number's hover tooltip, so mouse users never see the exact count. Screen readers still get it.
- **Fix:** Either show the exact number in the tile when it's below 100,000 so no tooltip is needed, or lift the tooltip above the link layer while keeping the whole tile clickable. Choose whichever is simpler and keeps the tile tidy.
- **Done when:** A mouse user can see the exact count, and clicking anywhere on the tile still opens Growth.

### 7. Move the remaining labels into `growthCopy.ts` (S)
- **Where:** `src/web/growth/*.tsx`.
- **Problem:** A few fixed labels are still written straight into the components: "After your posts", "More", and the table column headers in the "How Growth works" sheet. The rule is that all Growth wording lives in `growthCopy.ts`.
- **Fix:** Move each label into `growthCopy.ts` as a named export, use it in the component, and add a word-for-word test.
- **Done when:** A search of `src/web/growth` finds no hard-coded user-facing English, and the tests pass. The page looks exactly the same as before.

---

## Performance fixes

### 8. Chart creates a date formatter for every point (S)
- **Where:** `src/web/charts/growthOption.ts:16` (`localDayIndex`) and `:102`.
- **Problem:** `new Intl.DateTimeFormat(...)` runs on every call, which means hundreds of times per chart draw in the All range. Creating formatters is slow.
- **Fix:** Keep a small cache keyed by time zone, and reuse formatters. `formatterFor` in `src/worker/goal.ts` already does this; copy that approach.
- **Done when:** The chart output is unchanged (existing tests in `tests/web/growthOption.test.ts` pass), and a test or quick check shows one formatter per time zone.

### 9. Growth page loads its data twice (S)
- **Where:** `src/web/growth/GrowthPage.tsx:62-64`; Home calls `useGrowth('week')` at `src/web/routes/index.tsx:44`.
- **Problem:** If you last picked a range other than Week (it's saved in localStorage), the page can request Week first and then your saved range. That's an extra request on every visit.
- **Fix:** Make sure the first request uses the saved range. Check the browser's Network tab to confirm which requests actually go out before changing anything.
- **Done when:** With "Month" saved, opening Growth sends exactly one `/api/growth?range=month` request.

### 10. Server reads every hourly follower row (M)
- **Where:** `FOLLOWER_HOURS_SQL` in `src/worker/db.ts:205`, used in `src/worker/growth.ts`.
- **Problem:** The query reads every hour from the start date onwards. That's fine today, but it grows by 24 rows a day, forever, on every Home and Growth load.
- **Fix:** Only read the hours the requested range needs, plus whatever the "compared to your usual" calculation needs for earlier windows. Read `src/worker/growth.ts` to see exactly which earlier windows are used before you narrow it.
- **Done when:** The worker tests (`tests/worker/growth*.test.ts`) pass unchanged, and a test proves rows outside the needed window aren't read.

---

## Test fixes

### 11. Occasionally failing navigation test (S)
- **Where:** `tests/e2e/redesign-transitions.spec.ts:57`, "no console errors during navigation".
- **Problem:** About 1 run in 30 fails with `AbortError: Transition was skipped`. The test clicks Posts and then a post before the page transition finishes. The test already waits correctly after the first back-navigation (see its comment), but not after the later clicks.
- **Fix:** Add the same "wait for view transitions to finish" step before the Posts click and before the post click. This is a test fix only; don't change the app.
- **Done when:** `npx playwright test tests/e2e/redesign-transitions.spec.ts --repeat-each=30` passes every time.

### 12. Home tile tests are missing a few checks (S)
- **Where:** `tests/e2e/growth.spec.ts`.
- **Problem:**
  - Nothing checks that the press shrink (scale 0.97) applies when you press the tile.
  - Nothing checks that the focus ring covers the whole tile.
  - The console-error check waits a fixed 400ms (`:82`) instead of waiting for the chart to appear.
- **Fix:**
  - Add a check for the press scale.
  - Add a check that the focused link's box matches the tile's box.
  - Replace `waitForTimeout(400)` with a wait for the chart element.
- **Done when:** The new checks pass, and they fail if you temporarily break the CSS they cover.
