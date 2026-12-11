import { expect, test, type Page } from '@playwright/test';

const MIN = 60_000;
const views = (m: number) => Math.round(30 * m + 0.05 * m * m);

interface Opts {
  /** Age of the newest post, in minutes. */
  age: number;
  /** Captures strictly between these two ages are missing (a past gap; both ends are real captures). */
  gap?: { from: number; to: number };
}

/**
 * Rewrites the seeded newest post into a post of a chosen age with one capture a minute. The Meta update lands at
 * minute 8; every minute after it is projected, so the readout's split values carry a `~`.
 */
async function fixture(page: Page, o: Opts) {
  const postedAt = Date.now() - o.age * MIN;
  // Earlier specs simulate brand-new posts; keep only the seeded ones.
  await page.route(/\/api\/posts(\?.*)?$/, async (route) => {
    const res = await route.fetch();
    const body = await res.json();
    const list = (Array.isArray(body) ? body : body.items).filter((p: { id: string }) => p.id.startsWith('demo-seed-'));
    list[0].postedAt = postedAt;
    list[0].latest = { ...list[0].latest, t: Date.now(), views: views(o.age) };
    await route.fulfill({ response: res, json: Array.isArray(body) ? list : { ...body, items: list } });
  });
  await page.route(/\/api\/posts\/[^/?]+$/, async (route) => {
    const res = await route.fetch();
    const body = await res.json();
    const ages: number[] = [];
    for (let m = 0; m <= o.age; m++) if (!(o.gap && m > o.gap.from && m < o.gap.to)) ages.push(m);
    body.post.postedAt = postedAt;
    body.points = ages.map((m) => ({ ...body.points[1], t: postedAt + m * MIN, views: views(m) }));
    body.post.latest = body.points[body.points.length - 1];
    const t = postedAt + 8 * MIN;
    body.metaUpdates = [{ t, from: postedAt - 4 * MIN, follower: 20, nonFollower: 80, share: 0.8 }];
    body.minute = Array.from({ length: 60 }, (_, m) => ({
      minute: m,
      dViews: 30,
      dReach: 20,
      dInteractions: 2,
      dSharesSaves: 1,
      estFollower: 6,
      estNonFollower: 24,
      quality: 'ok',
      split: m >= 8 ? 'projected' : 'measured',
      splitUpdateAt: t,
    }));
    await route.fulfill({ response: res, json: body });
  });
}

const hero = (page: Page) => page.locator('section[aria-labelledby^="latest-heading"]');
const chart = (page: Page) => hero(page).getByRole('group', { name: /Chart values/ });
const readout = (page: Page) => hero(page).locator('[aria-live]');

/** Scrolls the chart to the middle of the viewport (clear of the goal tile, capsule and floating nav on phones) and returns its box. */
async function centredBox(page: Page) {
  await chart(page).evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(300);
  return (await chart(page).boundingBox())!;
}

/** Moves the mouse to a fraction of the chart's width (the plot's left and right edges are within a few px of it). */
async function pointAt(page: Page, frac: number) {
  const b = await centredBox(page);
  await page.mouse.move(b.x + b.width * frac, b.y + b.height / 2);
}

for (const vp of [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'mobile', width: 390, height: 844 },
]) {
  test.describe(`home chart at a glance (${vp.name})`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test('shows the All view only: no window buttons, no view chips', async ({ page }) => {
      await fixture(page, { age: 30 });
      await page.goto('/');
      await expect(chart(page)).toBeVisible();
      await expect(hero(page).getByRole('group', { name: 'Time window' })).toHaveCount(0);
      await expect(hero(page).getByRole('button', { name: 'All', exact: true })).toHaveCount(0);
      await expect(hero(page).getByRole('button', { name: /Follower vs Non-follower/ })).toHaveCount(0);
      await expect(hero(page).getByRole('img', { name: /^Views over time\. [\d,]+ views at / })).toBeVisible();
      // Idle readout: the latest views at this age (the ratio stays with the chip above).
      await expect(readout(page)).toContainText(/views at 30 min/);
    });

    test('hovering the chart reads out the capture with ~ split values and the usual', async ({ page }) => {
      await fixture(page, { age: 30 });
      await page.goto('/');
      await expect(chart(page)).toBeVisible();
      await page.waitForTimeout(1200);
      await pointAt(page, 0.5);
      await expect(readout(page)).toContainText('after posting');
      await expect(readout(page)).toContainText('Non-followers');
      await expect(readout(page).getByText(/^~\d/).first()).toBeVisible();
      // The compact readout keeps to its 64px slot: nothing spills below it.
      const slot = (await readout(page).boundingBox())!;
      expect(slot.height).toBeLessThanOrEqual(64);
      const inner = await readout(page).evaluate((el) => el.scrollHeight - el.clientHeight);
      expect(inner).toBeLessThanOrEqual(1);
      // Leaving the chart goes back to idle.
      await page.mouse.move(2, 2);
      await expect(readout(page)).toContainText(/views at 30 min/);
    });

    test('keyboard: arrows step through captures, Escape returns to idle', async ({ page }) => {
      await fixture(page, { age: 30 });
      await page.goto('/');
      await chart(page).focus();
      await page.keyboard.press('ArrowRight');
      await expect(readout(page)).toContainText('0 min after posting');
      await page.keyboard.press('ArrowRight');
      await expect(readout(page)).toContainText(/after posting/);
      await expect(readout(page)).toHaveAttribute('aria-live', 'polite');
      await page.keyboard.press('Escape');
      await expect(readout(page)).toContainText(/views at 30 min/);
    });

    test('a hover inside a gap reads out two clipped lines inside the 64px slot', async ({ page }) => {
      await fixture(page, { age: 40, gap: { from: 12, to: 26 } });
      await page.goto('/');
      await expect(chart(page)).toBeVisible();
      await page.waitForTimeout(1200);
      await pointAt(page, 0.4);
      await expect(readout(page)).toContainText('after posting');
      await expect(readout(page)).toContainText('No captures here.');
      await expect(readout(page)).not.toContainText('The dotted line');
      const inner = await readout(page).evaluate((el) => el.scrollHeight - el.clientHeight);
      expect(inner).toBeLessThanOrEqual(1);
    });

    test('a post older than an hour opens on a longer window', async ({ page }) => {
      await fixture(page, { age: 300 });
      await page.goto('/');
      await expect(chart(page)).toBeVisible();
      await expect(hero(page).getByRole('group', { name: 'Time window' })).toHaveCount(0);
      await expect(readout(page)).toContainText(/views at 5 h/);
    });

    test("audience tile waits for today's first update when there is no snapshot", async ({ page }) => {
      await page.route('**/api/account/overview', async (route) => {
        const res = await route.fetch();
        const body = await res.json();
        body.recentViews = null;
        await route.fulfill({ response: res, json: body });
      });
      await page.goto('/');
      await expect(page.getByText("Waiting for today's first follower update")).toBeVisible();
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

test.describe('home chart on touch (mobile)', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('pressing the chart shows a point readout with ~ values; lifting the finger returns to idle', async ({ page }) => {
    await fixture(page, { age: 30 });
    await page.goto('/');
    await expect(chart(page)).toBeVisible();
    await page.waitForTimeout(1200);
    const b = await centredBox(page);
    const pt = [{ x: b.x + b.width * 0.5, y: b.y + b.height / 2 }];
    // A touch press starts a drag and the chart clears when the finger lifts, so hold the press while checking.
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt });
    await expect(readout(page)).toContainText('after posting');
    await expect(readout(page).getByText(/^~\d/).first()).toBeVisible();
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(readout(page)).toContainText(/views at 30 min/);
  });
});
