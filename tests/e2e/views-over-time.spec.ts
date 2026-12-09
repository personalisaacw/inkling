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
      estFollower: 3,
      estNonFollower: 27,
      quality: 'ok',
      split: o.projectedFrom !== undefined && m >= o.projectedFrom ? 'projected' : 'measured',
      splitUpdateAt: postedAt + 5 * MIN,
    }));
    body.gaps = [];
    body.usual = o.usual === false ? null : { ages: Array.from({ length: 193 }, (_, i) => i * 15), views: Array.from({ length: 193 }, (_, i) => views(i * 15) * 0.7) };
    await route.fulfill({ response: res, json: body });
  });
  await page.route('**/api/me/flags*', async (route) => {
    if (route.request().method() === 'PUT') return route.fulfill({ status: 204 });
    if (flags === 500) return route.fulfill({ status: 500, json: { error: 'boom' } });
    return route.fulfill({ json: { flags } });
  });
}

const tile = (page: Page) => page.getByTestId('views-over-time');
const plot = (page: Page) => tile(page).getByRole('group', { name: /Chart values/ });

/** Moves the mouse to `age` minutes on the plot of a chart whose window is `maxMin` long. */
async function hoverAt(page: Page, age: number, maxMin: number) {
  await plot(page).scrollIntoViewIfNeeded();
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

    test('split view: 6h/12h/48h are disabled and a chosen 12h falls back to 1h', async ({ page }) => {
      await fixture(page, { age: 800 });
      await page.goto(`/posts/${SEED_ID}`);
      const win = tile(page).getByRole('group', { name: 'Time window' });
      await win.getByRole('button', { name: '12h' }).click();
      await expect(win.getByRole('button', { name: '12h' })).toHaveAttribute('aria-pressed', 'true');
      await tile(page).getByRole('button', { name: 'Follower vs Non-follower' }).click();
      await expect(tile(page).getByRole('button', { name: 'Follower vs Non-follower' })).toHaveAttribute('aria-pressed', 'true');
      for (const k of ['6h', '12h', '48h']) await expect(win.getByRole('button', { name: k, exact: true })).toBeDisabled();
      await expect(win.getByRole('button', { name: '1h', exact: true })).toHaveAttribute('aria-pressed', 'true');
      await expect(tile(page).getByRole('listitem').filter({ hasText: /^Followers$/ })).toBeVisible();
      await expect(tile(page).getByRole('listitem').filter({ hasText: 'Your usual' })).toHaveCount(0);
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
      for (const k of ['1h', '6h', '12h', '48h']) await expect(win.getByRole('button', { name: k, exact: true })).toBeDisabled();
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
  });
}
