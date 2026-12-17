import { expect, test, type Page } from '@playwright/test';

const MIN = 60_000;
const SEED_ID = 'demo-seed-2';

interface Opts {
  /** Age of the post in minutes. */
  age: number;
  /** Captures before this age are skipped from `from` up to `to`: a past gap (both ends are real captures). */
  gap?: { from: number; to: number };
  /** The last capture happened at this age (a live gap if well before `age`). */
  lastCapture?: number;
  usual?: boolean;
  /** Only the first N captures exist (cold start). */
  only?: number;
  /** Minute rows after this minute are projected, not measured. */
  projectedFrom?: number;
  /**
   * The first capture that carries a follower split is at this age: the per-minute estimates start at minute N - 1,
   * because a capture at age a sums the minutes below a. Earlier minutes have no estimate ("Split unavailable").
   */
  splitFrom?: number;
  /** Replaces `pace` in the response; defaults to 1.3× your usual over a 15 min stretch. */
  pace?: { ratio: number | null; stretchMin: number; mine: number; usual: number | null; atAgeMin: number; final: boolean } | null;
  /** The post's status in the response; defaults to 'tracking'. */
  status?: 'tracking' | 'complete';
  /** Earlier posts' counts at the same age; defaults to none. */
  previous?: { views: number; reach: number; shares: number; saved: number }[];
}

const views = (m: number) => Math.round(30 * m + 0.05 * m * m);

/** Rewrites the seeded post's detail into a post of a chosen age, with a controllable capture history. */
async function fixture(page: Page, o: Opts, flags: string[] | 500 = []) {
  const postedAt = Date.now() - o.age * MIN;
  const last = o.lastCapture ?? o.age;
  await page.route(`**/api/posts/${SEED_ID}`, async (route) => {
    const res = await route.fetch();
    const body = await res.json();
    const ages: number[] = [];
    for (let m = 0; m <= last; m++) {
      if (o.gap && m > o.gap.from && m < o.gap.to) continue;
      ages.push(m);
    }
    const kept = o.only !== undefined ? ages.slice(0, o.only) : ages;
    body.post.postedAt = postedAt;
    body.post.status = o.status ?? 'tracking';
    body.points = kept.map((m) => ({ ...body.points[1], t: postedAt + m * MIN, views: views(m) }));
    const newest = body.points[body.points.length - 1];
    body.post.latest = newest ?? null;
    body.post.captureCount = body.points.length;
    body.minute = Array.from({ length: 60 }, (_, m) => ({
      minute: m,
      dViews: 30,
      dReach: 20,
      dInteractions: 2,
      dSharesSaves: 1,
      estFollower: o.splitFrom !== undefined && m < o.splitFrom - 1 ? null : 3,
      estNonFollower: o.splitFrom !== undefined && m < o.splitFrom - 1 ? null : 27,
      quality: 'ok',
      split: o.splitFrom !== undefined && m < o.splitFrom - 1 ? 'unavailable' : o.projectedFrom !== undefined && m >= o.projectedFrom ? 'projected' : 'measured',
      splitUpdateAt: postedAt + 5 * MIN,
    }));
    // The split past the first hour: one interval between consecutive captures, a fixed 10% follower share.
    body.laterSplit = [];
    for (let i = 1; i < kept.length; i++) {
      if (kept[i] <= 60) continue;
      const d = views(kept[i]) - views(kept[i - 1]);
      const f = Math.round(d * 0.1);
      body.laterSplit.push({ fromT: postedAt + kept[i - 1] * MIN, toT: postedAt + kept[i] * MIN, estFollower: f, estNonFollower: d - f, split: 'measured', splitUpdateAt: postedAt + kept[i] * MIN });
    }
    body.gaps = [];
    body.pace = o.pace !== undefined ? o.pace : { ratio: 1.34, stretchMin: 15, mine: 40, usual: 30, atAgeMin: o.age, final: false };
    body.previous = (o.previous ?? []).map((v, i) => ({
      id: `prev-${i}`,
      postedAt: postedAt - (i + 1) * 86_400_000,
      values: { views: v.views, reach: v.reach, likes: 0, comments: 0, shares: v.shares, saved: v.saved, follows: 0, profileVisits: 0 },
    }));
    body.traction = { breakoutMinute: 24, nonFollowerShare: 0.9, reachViewRatio: 0.7, followsPer1kNonFollower: 1.2 };
    body.usual = o.usual === false ? null : { ages: Array.from({ length: 193 }, (_, i) => i * 15), views: Array.from({ length: 193 }, (_, i) => views(i * 15) * 0.7) };
    await route.fulfill({ response: res, json: body });
  });
  await page.route('**/api/me/flags*', async (route) => {
    if (route.request().method() === 'PUT') return route.fulfill({ status: 204 });
    if (flags === 500) return route.fulfill({ status: 500, json: { error: 'boom' } });
    return route.fulfill({ json: { flags } });
  });
}

/** Fixes the account's follower count for the Audience tab. */
async function followers(page: Page, latestFollowers: number | null) {
  await page.route('**/api/account/overview', (route) =>
    route.fulfill({ json: { username: 'demo', latestFollowers, mediaCount: 10, recentViews: null } }),
  );
}

const driving = (page: Page) => page.getByTestId('driving-panel');
const row = (page: Page, name: string) => driving(page).locator('div', { has: page.getByText(name, { exact: true }) }).last();

const tile = (page: Page) => page.getByTestId('views-over-time');
const plot = (page: Page) => tile(page).getByRole('group', { name: /Chart values/ });

/** Moves the mouse to `age` minutes on the plot of a chart whose window is `maxMin` long. */
async function hoverAt(page: Page, age: number, maxMin: number) {
  // Centre it: the floating nav pill sits over the bottom edge of a phone viewport.
  await plot(page).evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const box = (await plot(page).boundingBox())!;
  await page.mouse.move(box.x + 40 + (age / maxMin) * (box.width - 52), box.y + box.height / 2);
}

for (const vp of [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'mobile', width: 390, height: 844 },
]) {
  test.describe(`views over time (${vp.name})`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test('chips exist with aria-pressed, and the idle readout shows the ratio', async ({ page }) => {
      await fixture(page, { age: 55 });
      await page.goto(`/posts/${SEED_ID}`);
      await expect(tile(page).getByRole('heading', { name: 'Views over time' })).toBeVisible();
      const all = tile(page).getByRole('button', { name: 'All', exact: true });
      const split = tile(page).getByRole('button', { name: 'Follower vs Non-follower' });
      await expect(all).toHaveAttribute('aria-pressed', 'true');
      await expect(split).toHaveAttribute('aria-pressed', 'false');
      await expect(tile(page)).toContainText(/views at \d+ min|views at 1 h/);
      await expect(tile(page)).toContainText('× your usual');
      await expect(tile(page).getByRole('listitem').filter({ hasText: 'Your usual' })).toBeVisible();
    });

    test('split view: windows unlock with age like All and a chosen 12h stays', async ({ page }) => {
      await fixture(page, { age: 800 });
      await page.goto(`/posts/${SEED_ID}`);
      const win = tile(page).getByRole('group', { name: 'Time window' });
      await win.getByRole('button', { name: '12h' }).click();
      await expect(win.getByRole('button', { name: '12h' })).toHaveAttribute('aria-pressed', 'true');
      await tile(page).getByRole('button', { name: 'Follower vs Non-follower' }).click();
      await expect(tile(page).getByRole('button', { name: 'Follower vs Non-follower' })).toHaveAttribute('aria-pressed', 'true');
      for (const k of ['15m', '1h', '6h', '12h', '48h']) await expect(win.getByRole('button', { name: k, exact: true })).toBeEnabled();
      await expect(win.getByRole('button', { name: '96h', exact: true })).toBeDisabled();
      await expect(win.getByRole('button', { name: '12h', exact: true })).toHaveAttribute('aria-pressed', 'true');
      await expect(tile(page).getByRole('listitem').filter({ hasText: /^Followers$/ })).toBeVisible();
      await expect(tile(page).getByRole('listitem').filter({ hasText: 'Your usual' })).toHaveCount(0);
    });

    test('split view at 12h draws both lines past 1h', async ({ page }) => {
      await fixture(page, { age: 800 });
      await page.goto(`/posts/${SEED_ID}`);
      const win = tile(page).getByRole('group', { name: 'Time window' });
      await win.getByRole('button', { name: '12h' }).click();
      await tile(page).getByRole('button', { name: 'Follower vs Non-follower' }).click();
      await hoverAt(page, 360, 720);
      await expect(tile(page)).toContainText(/Non-followers ~[\d,]+/);
      await expect(tile(page)).toContainText(/Followers ~[\d,]+/);
    });

    test('fewer than 3 earlier posts: no usual pill and no legend item', async ({ page }) => {
      await fixture(page, { age: 55, usual: false });
      await page.goto(`/posts/${SEED_ID}`);
      await expect(tile(page)).toContainText(/views at/);
      await expect(tile(page)).not.toContainText('× your usual');
      await expect(tile(page).getByRole('listitem').filter({ hasText: 'Your usual' })).toHaveCount(0);
      await expect(tile(page).getByRole('listitem').filter({ hasText: 'This post' })).toBeVisible();
    });

    test('cold start: one capture shows the Just started copy and no chart', async ({ page }) => {
      await fixture(page, { age: 2, only: 1 });
      await page.goto(`/posts/${SEED_ID}`);
      await expect(tile(page).getByTestId('vot-just-started')).toContainText('Just started');
      await expect(plot(page)).toHaveCount(0);
      await expect(tile(page)).not.toContainText('your usual');
    });

    test('dragging at 42 min reads whole-number estimates', async ({ page }) => {
      await fixture(page, { age: 55 });
      await page.goto(`/posts/${SEED_ID}`);
      await tile(page).getByRole('button', { name: 'Follower vs Non-follower' }).click();
      await page.waitForTimeout(800);
      await hoverAt(page, 42, 60);
      const readout = tile(page).getByText(/after posting/);
      await expect(readout).toBeVisible();
      const text = await tile(page).locator('[aria-live]').innerText();
      const estimates = text.match(/~[\d,.]+/g) ?? [];
      expect(estimates.length).toBeGreaterThanOrEqual(2);
      for (const e of estimates) expect(e).not.toContain('.');
    });

    test('a 5 minute old post: 15m is pressed, later windows are locked and ArrowRight stays', async ({ page }) => {
      await fixture(page, { age: 5 });
      await page.goto(`/posts/${SEED_ID}`);
      const win = tile(page).getByRole('group', { name: 'Time window' });
      const first = win.getByRole('button', { name: '15m', exact: true });
      await expect(first).toHaveAttribute('aria-pressed', 'true');
      for (const k of ['1h', '6h', '12h', '48h', '96h']) await expect(win.getByRole('button', { name: k, exact: true })).toBeDisabled();
      await first.focus();
      await page.keyboard.press('ArrowRight');
      await expect(first).toHaveAttribute('aria-pressed', 'true');
    });

    test('split view: the Projected legend item shows only when a projected stretch is on screen', async ({ page }) => {
      const projected = tile(page).getByRole('listitem').filter({ hasText: 'Projected' });
      await fixture(page, { age: 55 });
      await page.goto(`/posts/${SEED_ID}`);
      await tile(page).getByRole('button', { name: 'Follower vs Non-follower' }).click();
      await expect(tile(page).getByRole('listitem').filter({ hasText: /^Followers$/ })).toBeVisible();
      await expect(projected).toHaveCount(0);
      await page.unrouteAll();
      await fixture(page, { age: 55, projectedFrom: 30 });
      await page.goto(`/posts/${SEED_ID}`);
      await tile(page).getByRole('button', { name: 'Follower vs Non-follower' }).click();
      await expect(projected).toBeVisible();
      await tile(page).getByRole('button', { name: 'All', exact: true }).click();
      await expect(projected).toHaveCount(0);
    });

    test('live gap: band label, hint copy, Got it sends the PUT and hides the hint', async ({ page }) => {
      await fixture(page, { age: 40, lastCapture: 20 });
      await page.goto(`/posts/${SEED_ID}`);
      const hint = tile(page).getByTestId('gap-hint');
      await expect(hint).toContainText(/^Why the line stops/);
      await expect(hint).toContainText(/Instagram hasn't sent new numbers since \d{1,2}:\d{2} [AP]M\./);
      const put = page.waitForRequest((r) => r.method() === 'PUT' && r.url().endsWith('/api/me/flags/gap-hint'));
      await hint.getByRole('button', { name: 'Got it' }).click();
      await put;
      await expect(hint).toHaveCount(0);
      await expect(plot(page)).toBeVisible();
    });

    test('after reload with the flag set there is no hint', async ({ page }) => {
      await fixture(page, { age: 40, lastCapture: 20 }, ['gap-hint']);
      const flagsLoaded = page.waitForResponse('**/api/me/flags');
      await page.goto(`/posts/${SEED_ID}`);
      await flagsLoaded;
      await expect(plot(page)).toBeVisible();
      await expect(tile(page).getByTestId('gap-hint')).toHaveCount(0);
    });

    test.describe('late follower split', () => {
      const splitTab = (page: Page) => tile(page).getByRole('button', { name: 'Follower vs Non-follower' });

      test('split view: hint copy, Got it sends the PUT and hides the hint', async ({ page }) => {
        await fixture(page, { age: 55, splitFrom: 40 });
        await page.goto(`/posts/${SEED_ID}`);
        await splitTab(page).click();
        const hint = tile(page).getByTestId('split-gap-hint');
        await expect(hint).toContainText(/^Why the lines start late/);
        await expect(hint).toContainText('first 40 min');
        await expect(hint).toContainText('Total views are still exact in All.');
        await expect(tile(page).getByTestId('gap-hint')).toHaveCount(0);
        const put = page.waitForRequest((r) => r.method() === 'PUT' && r.url().endsWith('/api/me/flags/split-gap-hint'));
        await hint.getByRole('button', { name: 'Got it' }).click();
        await put;
        await expect(hint).toHaveCount(0);
        await expect(plot(page)).toBeVisible();
      });

      test('after reload with the flag set there is no hint', async ({ page }) => {
        await fixture(page, { age: 55, splitFrom: 40 }, ['split-gap-hint']);
        const flagsLoaded = page.waitForResponse('**/api/me/flags');
        await page.goto(`/posts/${SEED_ID}`);
        await flagsLoaded;
        await splitTab(page).click();
        await expect(plot(page)).toBeVisible();
        await expect(tile(page).getByTestId('split-gap-hint')).toHaveCount(0);
      });

      test('All view: no split hint and no split readout', async ({ page }) => {
        await fixture(page, { age: 55, splitFrom: 40 });
        const flagsLoaded = page.waitForResponse('**/api/me/flags');
        await page.goto(`/posts/${SEED_ID}`);
        await flagsLoaded;
        await expect(plot(page)).toBeVisible();
        await expect(tile(page).getByTestId('split-gap-hint')).toHaveCount(0);
        await hoverAt(page, 20, 60);
        await expect(tile(page)).toContainText('after posting');
        await expect(tile(page)).not.toContainText('No follower split here.');
      });

      test('a split from the first minutes has no hint', async ({ page }) => {
        await fixture(page, { age: 55 });
        const flagsLoaded = page.waitForResponse('**/api/me/flags');
        await page.goto(`/posts/${SEED_ID}`);
        await flagsLoaded;
        await splitTab(page).click();
        await expect(plot(page)).toBeVisible();
        await expect(tile(page).getByTestId('split-gap-hint')).toHaveCount(0);
      });

      test('dragging inside the band says there is no follower split; outside it shows the point', async ({ page }) => {
        await fixture(page, { age: 55, splitFrom: 40 }, ['split-gap-hint']);
        await page.goto(`/posts/${SEED_ID}`);
        await splitTab(page).click();
        await expect(plot(page)).toBeVisible();
        await hoverAt(page, 20, 60);
        await expect(tile(page)).toContainText('No follower split here.');
        await expect(tile(page)).toContainText("Instagram's follower counts didn't cover this stretch.");
        await expect(tile(page)).toContainText(/0 – \d+ min after posting/);
        await hoverAt(page, 50, 60);
        await expect(tile(page)).not.toContainText('No follower split here.');
      });

      test('both hints would show: only the capture-gap hint does', async ({ page }) => {
        await fixture(page, { age: 50, lastCapture: 30, splitFrom: 40 });
        await page.goto(`/posts/${SEED_ID}`);
        await splitTab(page).click();
        await expect(tile(page).getByTestId('gap-hint')).toBeVisible();
        await expect(tile(page).getByTestId('split-gap-hint')).toHaveCount(0);
      });

      test('the (i) sheet explains the striped area in the split view', async ({ page }) => {
        await fixture(page, { age: 55, splitFrom: 40 });
        await page.goto(`/posts/${SEED_ID}`);
        await tile(page).getByRole('button', { name: 'About this chart' }).click();
        await expect(page.getByRole('dialog')).toContainText(
          "Striped area or a break in the lines (Follower vs Non-follower): Instagram's follower counts didn't cover this stretch, so there's no split there, and those views aren't in either line.",
        );
      });
    });

    for (const status of [500, 401]) {
      test(`flags failing with ${status}: no hint, chart still renders`, async ({ page }) => {
        await fixture(page, { age: 40, lastCapture: 20 });
        await page.route('**/api/me/flags*', (route) => route.fulfill({ status, json: { error: 'x' } }));
        await page.goto(`/posts/${SEED_ID}`);
        // Generous timeout: this case is the first to wait on the chart after a failing request and a loaded machine can be slow.
        await expect(plot(page)).toBeVisible({ timeout: 15_000 });
        await expect(tile(page)).toContainText('views at');
        await page.waitForTimeout(500);
        await expect(tile(page).getByTestId('gap-hint')).toHaveCount(0);
      });
    }

    test('past gap: hovering inside shows No captures here', async ({ page }) => {
      await fixture(page, { age: 55, gap: { from: 21, to: 27 } });
      await page.goto(`/posts/${SEED_ID}`);
      await page.waitForTimeout(800);
      await expect(tile(page).getByTestId('gap-hint')).toHaveCount(0);
      await hoverAt(page, 24, 60);
      await expect(tile(page)).toContainText('No captures here.');
      await expect(tile(page)).toContainText('The dotted line joins the captures either side');
    });

    test('the (i) sheet lists a table row per plotted point and closes with Esc and the backdrop', async ({ page }) => {
      await fixture(page, { age: 55 });
      await page.goto(`/posts/${SEED_ID}`);
      await tile(page).getByRole('button', { name: 'About this chart' }).click();
      const dlg = page.getByRole('dialog', { name: 'Views over time' });
      await expect(dlg).toBeVisible();
      await dlg.getByText('Show as table').click();
      const rows = dlg.locator('tbody tr');
      // 1h window: a point every 3 min from 0 to 54, plus the newest capture at 55.
      await expect(rows).toHaveCount(20);
      await expect(dlg.getByRole('columnheader', { name: 'Views' })).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(dlg).toBeHidden();
      await tile(page).getByRole('button', { name: 'About this chart' }).click();
      await expect(dlg).toBeVisible();
      await page.mouse.click(5, 5);
      await expect(dlg).toBeHidden();
    });

    test('bottom sheet explains the 96h split', async ({ page }) => {
      await fixture(page, { age: 800 });
      await page.goto(`/posts/${SEED_ID}`);
      await tile(page).getByRole('button', { name: 'About this chart' }).click();
      await expect(page.getByRole('dialog')).toContainText('Covers the whole 96 hours');
    });

    test('the sheet table has Followers and Non-followers columns in the split view', async ({ page }) => {
      await fixture(page, { age: 55 });
      await page.goto(`/posts/${SEED_ID}`);
      await tile(page).getByRole('button', { name: 'Follower vs Non-follower' }).click();
      await tile(page).getByRole('button', { name: 'About this chart' }).click();
      const dlg = page.getByRole('dialog', { name: 'Views over time' });
      await dlg.getByText('Show as table').click();
      await expect(dlg.getByRole('columnheader', { name: 'Followers', exact: true })).toBeVisible();
      await expect(dlg.getByRole('columnheader', { name: 'Non-followers' })).toBeVisible();
      await expect(dlg.getByRole('cell', { name: /^~\d/ }).first()).toBeVisible();
    });

    test('tabs: Overview is the default, arrow keys switch, and the Overview content hides on Audience', async ({ page }) => {
      await fixture(page, { age: 55 });
      await followers(page, 57);
      await page.goto(`/posts/${SEED_ID}`);
      const tabs = page.getByRole('tablist');
      const overview = tabs.getByRole('tab', { name: 'Overview' });
      const audience = tabs.getByRole('tab', { name: /^Audience/ });
      await expect(audience).toContainText('Soon');
      await expect(overview).toHaveAttribute('aria-selected', 'true');
      await expect(tile(page)).toBeVisible();
      // Each tab names its panel, and the visible panel is labelled by its tab (M2).
      const panel = page.getByRole('tabpanel', { name: 'Overview' });
      await expect(panel).toBeVisible();
      await expect(panel.getByTestId('views-over-time')).toBeVisible();
      await expect(overview).toHaveAttribute('aria-controls', (await panel.getAttribute('id'))!);
      await expect(audience).toHaveAttribute('aria-controls', /.+/);
      await overview.focus();
      await page.keyboard.press('ArrowRight');
      await expect(audience).toHaveAttribute('aria-selected', 'true');
      await expect(audience).toBeFocused();
      await expect(tile(page)).toHaveCount(0);
      await expect(driving(page)).toHaveCount(0);
      const audPanel = page.getByRole('tabpanel', { name: /^Audience/ });
      await expect(audPanel).toBeVisible();
      await expect(audience).toHaveAttribute('aria-controls', (await audPanel.getAttribute('id'))!);
      await page.keyboard.press('ArrowLeft');
      await expect(overview).toHaveAttribute('aria-selected', 'true');
      await expect(tile(page)).toBeVisible();
    });

    test('Audience tab: placeholder copy with the live follower count', async ({ page }) => {
      await fixture(page, { age: 55 });
      await followers(page, 57);
      await page.goto(`/posts/${SEED_ID}`);
      await page.getByRole('tab', { name: /^Audience/ }).click();
      const aud = page.getByTestId('audience-soon');
      await expect(aud).toContainText('Coming soon');
      await expect(aud.getByRole('heading', { name: 'Where your viewers are from' })).toBeVisible();
      await expect(aud).toContainText('Country, age and gender of the people watching. Instagram only shares this once an account has 100 followers.');
      await expect(aud).toContainText('57 of 100 followers');
    });

    test('Audience tab: no count line when the follower count is unavailable, new copy at 100', async ({ page }) => {
      await fixture(page, { age: 55 });
      await followers(page, null);
      await page.goto(`/posts/${SEED_ID}`);
      await page.getByRole('tab', { name: /^Audience/ }).click();
      await expect(page.getByTestId('audience-soon')).toContainText('Where your viewers are from');
      await expect(page.getByTestId('audience-soon')).not.toContainText('of 100 followers');
      await page.unrouteAll();
      await fixture(page, { age: 55 });
      await followers(page, 120);
      await page.goto(`/posts/${SEED_ID}`);
      await page.getByRole('tab', { name: /^Audience/ }).click();
      await expect(page.getByTestId('audience-soon')).toContainText("You've reached 100 followers. Audience details are coming soon.");
    });

    test('the page has no Traction summary strip and no old Traction panel', async ({ page }) => {
      await fixture(page, { age: 55 });
      await page.goto(`/posts/${SEED_ID}`);
      await expect(driving(page)).toBeVisible();
      await expect(page.locator('[aria-label="Traction summary"]')).toHaveCount(0);
      await expect(page.getByRole('heading', { name: 'Traction', exact: true })).toHaveCount(0);
      await expect(page.getByText('How the first hour is going')).toHaveCount(0);
    });

    test("Drivers: the four rows, with a Faster pace, after Views over time", async ({ page }) => {
      await fixture(page, { age: 55 });
      await page.goto(`/posts/${SEED_ID}`);
      await expect(driving(page).getByRole('heading', { name: 'Drivers' })).toBeVisible();
      await expect(driving(page)).not.toContainText('Compared with your usual post at the same age.');
      const pace = row(page, 'Pace');
      await expect(pace).toContainText('1.3×');
      await expect(pace).toContainText('Faster');
      for (const name of ['Breakout minute', 'Non-follower share', 'Shares + saves per 100 views']) {
        await expect(driving(page).getByRole('term').filter({ hasText: name })).toBeVisible();
      }
      const a = (await tile(page).boundingBox())!;
      const b = (await driving(page).boundingBox())!;
      expect(a.y < b.y || a.x < b.x).toBe(true);
    });

    test('pace Slower reads 0.8x in the neutral colour, not red', async ({ page }) => {
      await fixture(page, { age: 55, pace: { ratio: 0.8, stretchMin: 15, mine: 24, usual: 30, atAgeMin: 55, final: false } });
      await page.goto(`/posts/${SEED_ID}`);
      const pace = row(page, 'Pace');
      await expect(pace).toContainText('0.8×');
      const verdict = pace.getByText('Slower', { exact: true });
      await expect(verdict).toBeVisible();
      const [r, g, b] = (await verdict.evaluate((el) => getComputedStyle(el).color)).match(/\d+/g)!.map(Number);
      expect(r > 150 && g < 100 && b < 100).toBe(false);
    });

    test('pace cold start shows the raw gain with no × and no verdict', async ({ page }) => {
      await fixture(page, { age: 55, pace: { ratio: null, stretchMin: 15, mine: 47, usual: null, atAgeMin: 55, final: false } });
      await page.goto(`/posts/${SEED_ID}`);
      const pace = row(page, 'Pace');
      await expect(pace).toContainText('47 views in the last 15 min');
      await expect(pace).not.toContainText('×');
      await expect(pace).not.toContainText(/Faster|Slower/);
    });

    test('pace after capture has ended says "at 48 h"', async ({ page }) => {
      await fixture(page, { age: 3000, lastCapture: 2880, status: 'complete', pace: { ratio: 1.1, stretchMin: 360, mine: 100, usual: 90, atAgeMin: 2880, final: true } });
      await page.goto(`/posts/${SEED_ID}`);
      await expect(row(page, 'Pace')).toContainText('at 48 h');
    });

    test('96h: disabled under 48 h, pressed by default over 48 h', async ({ page }) => {
      await fixture(page, { age: 2000 });
      await page.goto(`/posts/${SEED_ID}`);
      const win = tile(page).getByRole('group', { name: 'Time window' });
      await expect(win.getByRole('button', { name: '96h', exact: true })).toBeDisabled();
      await expect(win.getByRole('button', { name: '48h', exact: true })).toHaveAttribute('aria-pressed', 'true');
      await expect(tile(page).getByTestId('ended-early-note')).toHaveCount(0);
      await page.unrouteAll();
      await fixture(page, { age: 4000 });
      await page.goto(`/posts/${SEED_ID}`);
      await expect(win.getByRole('button', { name: '96h', exact: true })).toBeEnabled();
      await expect(win.getByRole('button', { name: '96h', exact: true })).toHaveAttribute('aria-pressed', 'true');
      await expect(tile(page).getByTestId('ended-early-note')).toHaveCount(0);
    });

    test('a post that ended at 48 h: note on 96h, no gap band, nothing on 48h, pace at 48 h', async ({ page }) => {
      await fixture(page, { age: 6000, lastCapture: 2880, status: 'complete', pace: { ratio: 1.1, stretchMin: 360, mine: 100, usual: 90, atAgeMin: 2880, final: true } });
      await page.goto(`/posts/${SEED_ID}`);
      const win = tile(page).getByRole('group', { name: 'Time window' });
      await expect(win.getByRole('button', { name: '96h', exact: true })).toHaveAttribute('aria-pressed', 'true');
      await expect(tile(page).getByTestId('ended-early-note')).toHaveText('Tracking ended at 48 h for this post.');
      await expect(tile(page)).not.toContainText('No data yet');
      await expect(tile(page).getByTestId('gap-hint')).toHaveCount(0);
      await expect(row(page, 'Pace')).toContainText('at 48 h');
      await win.getByRole('button', { name: '48h', exact: true }).click();
      await expect(tile(page).getByTestId('ended-early-note')).toHaveCount(0);
    });

    test('verdicts need 3 earlier posts: Higher / Lower with them, none below, never on the other rows', async ({ page }) => {
      // Mine: views 30 * 55 + 0.05 * 55^2, shares + saved from the seed's latest point; earlier posts have 0.2-0.4 shares per 100 and reach/views 0.9.
      const earlier = (shares: number) => ({ views: 1000, reach: 900, shares, saved: 0 });
      await fixture(page, { age: 55, previous: [earlier(2), earlier(3), earlier(4)] });
      await page.goto(`/posts/${SEED_ID}`);
      await expect(driving(page)).toBeVisible();
      await expect(row(page, 'Shares + saves per 100 views')).toContainText(/Higher|Lower/);
      for (const name of ['Breakout minute', 'Non-follower share']) {
        await expect(row(page, name)).not.toContainText(/Higher|Lower/);
      }
      await page.unrouteAll();
      await fixture(page, { age: 55, previous: [earlier(2), earlier(3)] });
      await page.goto(`/posts/${SEED_ID}`);
      await expect(driving(page)).toBeVisible();
      await expect(row(page, 'Shares + saves per 100 views')).not.toContainText(/Higher|Lower/);
    });

    test('the driving (i) sheet explains the rows and closes with Esc', async ({ page }) => {
      await fixture(page, { age: 55 });
      await page.goto(`/posts/${SEED_ID}`);
      await driving(page).getByRole('button', { name: 'About these numbers' }).click();
      const dlg = page.getByRole('dialog', { name: 'Drivers' });
      await expect(dlg).toBeVisible();
      await expect(dlg).toContainText('Pace');
      await expect(dlg).toContainText('Higher / Lower');
      await page.keyboard.press('Escape');
      await expect(dlg).toBeHidden();
    });
  });
}
