import { expect, test, type Page } from '@playwright/test';

const MEASURED_MINUTE = 3; // zero-based minute row; the box says "Minute 4"
const PROJECTED_MINUTE = 13;

type Mode = 'live' | 'none' | 'unavailable';

/**
 * The seeded newest post is a day old, so every minute of its first hour is long covered by a Meta update.
 * Rewrite the API response into what a live post looks like (Meta's first update lands at minute 8, everything
 * after is projected), or into the no-split states.
 */
async function rewrite(page: Page, mode: Mode) {
  // Earlier specs simulate brand-new posts; keep only the day-old seeded ones so the hero shows a full first hour.
  await page.route(/\/api\/posts(\?.*)?$/, async (route) => {
    const res = await route.fetch();
    const body = await res.json();
    const list = Array.isArray(body) ? body : body.items;
    const kept = list.filter((p: { id: string }) => p.id.startsWith('demo-seed-'));
    await route.fulfill({ response: res, json: Array.isArray(body) ? kept : { ...body, items: kept } });
  });
  await page.route(/\/api\/posts\/[^/?]+$/, async (route) => {
    const res = await route.fetch();
    const body = await res.json();
    const t = body.post.postedAt + 8 * 60_000;
    if (mode === 'live') {
      body.metaUpdates = [{ t, from: body.post.postedAt - 4 * 60_000, follower: 20, nonFollower: 80, share: 0.8 }];
      // Estimates follow the update's 80% non-follower share, so the box and its note agree.
      body.minute = body.minute.map((r: { minute: number; dViews: number }) => ({
        ...r,
        estNonFollower: r.dViews * 0.8,
        estFollower: r.dViews * 0.2,
        split: r.minute >= 8 ? 'projected' : 'measured',
        splitUpdateAt: t,
      }));
    } else {
      body.metaUpdates = [];
      body.minute = body.minute.map((r: object) => ({
        ...r,
        estFollower: null,
        estNonFollower: null,
        split: mode,
        splitUpdateAt: null,
      }));
    }
    await route.fulfill({ response: res, json: body });
  });
}

const plot = (page: Page) => page.getByRole('img', { name: /Views in the first hour/ });

/** Pixel position of the middle of minute row `m` on the 600-unit-wide viewBox (pad left 8, right 12). */
async function at(page: Page, m: number) {
  const box = (await plot(page).boundingBox())!;
  return { x: box.x + ((8 + ((m + 0.5) / 60) * 580) / 600) * box.width, y: box.y + box.height * 0.5 };
}

/** Let fades and the draw-in settle, then save a verify-loop screenshot (gitignored). */
async function shot(page: Page, name: string) {
  await page.waitForTimeout(600);
  await page.screenshot({ path: `/Users/Isaac.Wang/Git/per/gram dash/.playwright-mcp/split/${name}.png` });
}

const tip = (page: Page) => page.getByRole('tooltip');

for (const vp of [
  { name: 'desktop', width: 1440, height: 900, touch: false },
  { name: 'mobile', width: 390, height: 844, touch: true },
]) {
  test.describe(`home chart split source (${vp.name})`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height }, hasTouch: vp.touch });

    async function show(page: Page, m: number) {
      const p = await at(page, m);
      if (vp.touch) await page.touchscreen.tap(p.x, p.y);
      else await page.mouse.move(p.x, p.y);
    }

    test('measured and projected minutes explain their source', async ({ page }) => {
      await rewrite(page, 'live');
      await page.goto('/');
      await expect(plot(page)).toBeVisible();
      await page.waitForTimeout(1200);
      const legend = page.locator('.first-hour ul');
      await expect(legend.getByText('Projected', { exact: true })).toBeVisible();
      await expect(legend.getByText('Meta update', { exact: true })).toBeVisible();
      await expect(page.getByText(/^Split is measured from Meta's account counts up to \d{1,2}:\d{2}\s?[AP]M; after that it is projected until Meta reports again\.$/)).toBeVisible();

      await show(page, MEASURED_MINUTE);
      await expect(tip(page)).toContainText('Minute 4 ·');
      await expect(tip(page)).toContainText('Views · exact');
      await expect(tip(page)).toContainText('Total so far');
      await expect(tip(page).getByText('Measured', { exact: true })).toBeVisible();
      await expect(tip(page)).toContainText('Meta update at');
      const b = (await tip(page).boundingBox())!;
      const tile = (await page.locator('#latest-heading').locator('xpath=ancestor::section').boundingBox())!;
      expect(b.x).toBeGreaterThanOrEqual(tile.x - 1);
      expect(b.x + b.width).toBeLessThanOrEqual(tile.x + tile.width + 1);
      expect(b.y + b.height).toBeLessThanOrEqual(tile.y + tile.height + 1);
      const plotBox = (await plot(page).boundingBox())!;
      if (vp.width < 640) {
        // Below sm the box sits under the plot, so the guide line stays visible.
        expect(b.y).toBeGreaterThanOrEqual(plotBox.y + plotBox.height - 1);
      }
      await shot(page, `after-home-${vp.name}-e2e-measured`);

      await show(page, PROJECTED_MINUTE);
      await expect(tip(page)).toContainText('Minute 14 ·');
      await expect(tip(page).getByText('Projected', { exact: true })).toBeVisible();
      await expect(tip(page)).toContainText(/from the \d{1,2}:\d{2}\s?[AP]M update/);
      await expect(tip(page).getByText(/^~\d/).first()).toBeVisible();
      await shot(page, `after-home-${vp.name}-e2e-projected`);

      if (vp.touch) {
        await page.touchscreen.tap(8, 8);
      } else {
        await page.mouse.move(2, 2);
      }
      await expect(tip(page).getByText('Projected', { exact: true })).toHaveCount(0);
      await expect(tip(page)).toBeHidden();
    });

    test('keyboard: arrows move the minute, Escape hides', async ({ page }) => {
      await rewrite(page, 'live');
      await page.goto('/');
      await plot(page).focus();
      await page.keyboard.press('ArrowRight');
      await expect(tip(page)).toContainText('Minute 1 ·');
      await page.keyboard.press('ArrowRight');
      await expect(tip(page)).toContainText('Minute 2 ·');
      // Keyboard selections are announced; the live region is polite while the keyboard drives it.
      await expect(page.locator('[aria-live="polite"]').filter({ has: page.getByRole('tooltip') })).toHaveCount(1);
      await shot(page, `after-home-${vp.name}-keyboard`);
      await page.keyboard.press('ArrowLeft');
      await expect(tip(page)).toContainText('Minute 1 ·');
      await page.keyboard.press('Escape');
      await expect(tip(page)).toBeHidden();
      await expect(plot(page)).toHaveAttribute('aria-label', /8 minutes measured, 52 projected/);
    });

    test('no split yet: all views with the waiting footnote and a views-only box', async ({ page }) => {
      await rewrite(page, 'none');
      await page.goto('/');
      await expect(plot(page)).toBeVisible();
      await expect(page.getByText("All views · waiting for Meta's first follower update")).toBeVisible();
      await page.waitForTimeout(1200);
      await show(page, 5);
      await expect(tip(page).getByText('No split yet', { exact: true })).toBeVisible();
      await expect(tip(page)).toContainText("Waiting for Meta's first account update since posting");
      await expect(tip(page)).not.toContainText('Non-followers');
      await shot(page, `after-home-${vp.name}-none`);
    });

    test('unavailable: all views and the unavailable footnote', async ({ page }) => {
      await rewrite(page, 'unavailable');
      await page.goto('/');
      await expect(plot(page)).toBeVisible();
      await expect(page.getByText(/^All views · Meta hasn't sent follower counts since \d{1,2}:\d{2}\s?[AP]M$/)).toBeVisible();
      await page.waitForTimeout(1200);
      await show(page, 5);
      await expect(tip(page).getByText('Split unavailable', { exact: true })).toBeVisible();
      await shot(page, `after-home-${vp.name}-unavailable`);
    });

    test("audience tile waits for today's first update when there is no snapshot", async ({ page }) => {
      await page.route('**/api/account/overview', async (route) => {
        const res = await route.fetch();
        const body = await res.json();
        body.recentViews = null;
        await route.fulfill({ response: res, json: body });
      });
      await page.goto('/');
      const tile = page.getByText("Waiting for today's first follower update");
      await expect(tile).toBeVisible();
      await tile.scrollIntoViewIfNeeded();
      await shot(page, `after-home-${vp.name}-audience-waiting`);
    });

    test('audience tile footnote reads Today (Pacific day) · as of <time>', async ({ page }) => {
      // The seeded posts are a day old, so the demo may hold no snapshot for today yet: make sure the tile has one.
      await page.route('**/api/account/overview', async (route) => {
        const res = await route.fetch();
        const body = await res.json();
        body.recentViews ??= { follower: 120, nonFollower: 380, windowSince: Date.now() - 3_600_000, asOf: Date.now() };
        await route.fulfill({ response: res, json: body });
      });
      await page.goto('/');
      await expect(page.getByText(/^Today \(Pacific day\) · as of \d{1,2}:\d{2}\s?[AP]M$/)).toBeVisible();
    });
  });
}
