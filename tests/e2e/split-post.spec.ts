import { expect, test, type Page } from '@playwright/test';

const MEASURED_MINUTE = 3; // zero-based minute shown on the 15m chart
const PROJECTED_MINUTE = 13;

/**
 * The seeded newest post is a day old, so every minute of its first hour is long covered by a Meta update.
 * Rewrite the API response into what a live post looks like: Meta's first update lands at minute 8 (counting
 * from 4 minutes before the post), minutes 0-7 are measured by it, everything after is projected.
 */
async function liveLooking(page: Page, id: string) {
  await page.route(`**/api/posts/${id}`, async (route) => {
    const res = await route.fetch();
    const body = await res.json();
    const t = body.post.postedAt + 8 * 60_000;
    body.metaUpdates = [{ t, from: body.post.postedAt - 4 * 60_000, follower: 20, nonFollower: 80, share: 0.8 }];
    body.minute = body.minute.map((r: { minute: number }) =>
      r.minute >= 8 ? { ...r, split: 'projected', splitUpdateAt: t } : { ...r, split: 'measured', splitUpdateAt: t },
    );
    await route.fulfill({ response: res, json: body });
  });
}

async function newestSeededId(page: Page) {
  const res = await page.request.get('/api/posts');
  const posts = (await res.json()) as { id: string; postedAt: number }[];
  return posts.filter((p) => p.id.startsWith('demo-seed-')).sort((a, b) => b.postedAt - a.postedAt);
}

/** Pixel position of the middle of minute `m` (zero-based) on a chart whose x axis runs 0..windowMin. */
async function pointAt(page: Page, m: number, windowMin: number) {
  const canvas = page.getByRole('region', { name: 'Views chart' }).getByRole('img', { name: /Views over the/ });
  const box = (await canvas.boundingBox())!;
  // grid: left 8, right 12 (plus a little for the label container)
  return { x: box.x + 8 + ((m + 0.5) / windowMin) * (box.width - 20), y: box.y + box.height * 0.5 };
}

async function point(page: Page, x: number, y: number, touch: boolean) {
  if (touch) await page.touchscreen.tap(x, y);
  else await page.mouse.move(x, y);
}

for (const vp of [
  { name: 'desktop', width: 1440, height: 900, touch: false },
  { name: 'mobile', width: 390, height: 844, touch: true },
]) {
  test.describe(`post chart split source (${vp.name})`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height }, hasTouch: vp.touch });

    test('15m: measured and projected minutes explain their source', async ({ page }) => {
      const [newest] = await newestSeededId(page);
      await liveLooking(page, newest.id);
      await page.goto(`/posts/${newest.id}`);
      const panel = page.getByRole('region', { name: 'Views chart' });
      await panel.getByRole('button', { name: '15m' }).click();
      await expect(panel.getByRole('listitem').filter({ hasText: 'Projected' })).toBeVisible(); // legend
      await page.waitForTimeout(1000);

      const m = await pointAt(page, MEASURED_MINUTE, 15);
      await point(page, m.x, m.y, vp.touch);
      const tip = page.getByText('Meta update at');
      await expect(tip).toBeVisible();
      // The whole box is on screen, note included (it escapes the short chart on phones).
      await expect(page.getByText(/Shared across those minutes by each minute's views\./)).toBeVisible();
      const nb = (await page.getByText(/Shared across those minutes/).boundingBox())!;
      expect(nb.y + nb.height).toBeLessThanOrEqual(vp.height);
      expect(nb.x + nb.width).toBeLessThanOrEqual(vp.width);
      await expect(page.getByText('Measured', { exact: true }).filter({ visible: true }).first()).toBeVisible();
      await expect(page.getByText('Views', { exact: false }).filter({ hasText: 'exact' }).first()).toBeVisible();

      const p = await pointAt(page, PROJECTED_MINUTE, 15);
      await point(page, p.x, p.y, vp.touch);
      await expect(page.getByText('from the', { exact: false }).first()).toBeVisible();
      await expect(page.getByText(/Uses that update's \d+% non-follower share/)).toBeVisible();
      await expect(page.getByText(/^~\d/).filter({ visible: true }).first()).toBeVisible();
    });

    test('1h: a bucket mixing sources says so', async ({ page }) => {
      const [newest] = await newestSeededId(page);
      await liveLooking(page, newest.id);
      await page.goto(`/posts/${newest.id}`);
      const panel = page.getByRole('region', { name: 'Views chart' });
      await panel.getByRole('button', { name: '1h' }).click();
      await page.waitForTimeout(1000);
      // The step of minutes 5 to 10 holds minutes 5-7 measured (3) and 8-9 projected (2).
      const p = await pointAt(page, 7.5, 60);
      await point(page, p.x, p.y, vp.touch);
      await expect(page.getByText("Hover the 15m view for each minute's source.")).toBeVisible();
      await expect(page.getByText(/Measured \d min|^\d min$/).filter({ visible: true }).first()).toBeVisible();
    });

    test('table has a Split column', async ({ page }) => {
      const [newest] = await newestSeededId(page);
      await liveLooking(page, newest.id);
      await page.goto(`/posts/${newest.id}`);
      const panel = page.getByRole('region', { name: 'Views chart' });
      await panel.getByRole('button', { name: '15m' }).click();
      await panel.getByText('Show as table').click();
      await expect(panel.getByRole('columnheader', { name: 'Split', exact: true })).toBeVisible();
      await expect(panel.getByRole('cell', { name: 'Measured' }).first()).toBeVisible();
      await expect(panel.getByRole('cell', { name: 'Projected' }).first()).toBeVisible();
    });

    test('the second-newest post shows Split unavailable', async ({ page }) => {
      const posts = await newestSeededId(page);
      await page.goto(`/posts/${posts[1].id}`);
      const panel = page.getByRole('region', { name: 'Views chart' });
      await panel.getByRole('button', { name: '15m' }).click();
      await page.waitForTimeout(1000);
      const p = await pointAt(page, 5, 15);
      await point(page, p.x, p.y, vp.touch);
      await expect(page.getByText('Split unavailable').filter({ visible: true }).first()).toBeVisible();
      await expect(page.getByText("Meta hasn't sent follower counts since this post went up.")).toBeVisible();
      // No split anywhere: the exact views are drawn as an "All views" line, and nothing is projected.
      await expect(panel.getByRole('listitem').filter({ hasText: 'All views' })).toBeVisible();
      await expect(panel.getByRole('listitem').filter({ hasText: 'Projected' })).toHaveCount(0);
      await expect(panel.getByRole('img', { name: /Views over the first 15 minutes\. [\d,]+ views in the steps shown\.$/ })).toBeVisible();
      await panel.getByText('Show as table').click();
      await expect(panel.getByRole('cell', { name: 'Split unavailable' }).first()).toBeVisible();
    });
  });
}
