import { expect, test } from '@playwright/test';

test('home loads with the demo badge', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Demo data')).toBeVisible();
});

test('posts list shows 8 seeded posts', async ({ page }) => {
  await page.goto('/posts');
  await expect(page.locator('main ul > li')).toHaveCount(8);
});

test('simulate new post shows the live card', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Simulate new post' }).click();
  await expect(page.getByRole('heading', { name: /^Live/ })).toBeVisible({ timeout: 30_000 });
  await page.goto('/posts');
  await expect(page.locator('main ul > li')).toHaveCount(9);
});

test('a new post opens on the 15m stage with later stages disabled', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Simulate new post' }).click();
  await expect(page.getByRole('heading', { name: /^Live/ })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('link', { name: 'Open post' }).first().click();
  const panel = page.getByRole('region', { name: 'Views chart' });
  await expect(panel).toBeVisible();
  await expect(panel.getByRole('button', { name: '15m' })).toHaveAttribute('aria-pressed', 'true');
  await expect(panel.getByRole('button', { name: '12h' })).toBeDisabled();
  await expect(panel.getByRole('button', { name: '60h' })).toBeDisabled();
});

test('refresh button checks for new posts', async ({ page }) => {
  await page.goto('/posts');
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(page.getByText(/^(Updated|Found \d+ new posts?)/)).toBeVisible({ timeout: 30_000 });
});

async function openBreakoutPost(page: import('@playwright/test').Page) {
  await page.goto('/posts');
  // `.last()`: a post simulated earlier in the run can share this caption and is listed first.
  await page.getByRole('link', { name: /3 things I wish I knew before starting out/ }).last().click();
  await expect(page.locator('main header')).toBeVisible();
}

test('breakout post shows one staged views chart', async ({ page }) => {
  await openBreakoutPost(page);
  const panel = page.getByRole('region', { name: 'Views chart' });
  await expect(panel.getByRole('heading', { name: 'Views', exact: true })).toBeVisible();
  await expect(panel.getByText('All views')).toBeVisible();
  await expect(panel.getByRole('button', { name: '60h' })).toHaveAttribute('aria-pressed', 'true');
  for (const s of ['15m', '1h', '12h', '60h']) await expect(panel.getByRole('button', { name: s })).toBeEnabled();
  await panel.getByRole('button', { name: '1h' }).click();
  await expect(panel.getByRole('heading', { name: 'Follower vs non-follower' })).toBeVisible();
  await expect(panel.getByText('Non-follower', { exact: true })).toBeVisible();
  await expect(panel.getByText('Follower', { exact: true })).toBeVisible();
  await expect(panel.getByRole('button', { name: '1h' })).toHaveAttribute('aria-pressed', 'true');
  await expect(panel.locator('canvas')).toBeVisible();
  await expect(panel.getByText('Missed capture')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Hours 1 to 12' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Hours 12 to 60' })).toHaveCount(0);
});

test('post detail shows the simple view by default', async ({ page }) => {
  await openBreakoutPost(page);
  const stats = page.getByRole('region', { name: 'Stats' });
  await expect(stats).toBeVisible();
  await expect(page.getByRole('button', { name: 'Analytical view' })).toHaveAttribute('aria-pressed', 'false');
  await expect(stats.getByText('Views').first()).toBeVisible();
  await expect(stats.getByText('%').first()).toBeVisible();
});

test('view toggle and range are remembered', async ({ page }) => {
  await openBreakoutPost(page);
  const toggle = page.getByRole('button', { name: 'Analytical view' });
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('region', { name: 'Metrics compared' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Stats' })).toBeHidden();
  const r15 = page.getByRole('button', { name: 'Last 15 posts' });
  await r15.click();
  await expect(r15).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText(/avg of last \d+/).first()).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Analytical view' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Last 15 posts' })).toHaveAttribute('aria-pressed', 'true');
});

test('post header time is relative, without "Posted"', async ({ page }) => {
  await openBreakoutPost(page);
  const header = page.locator('main header');
  await expect(header.getByText(/^\d+ (min|h|d) ago$|^just now$/)).toBeVisible();
  await expect(header.getByText('Posted')).toHaveCount(0);
});

test('post page has a refresh button', async ({ page }) => {
  await openBreakoutPost(page);
  await expect(page.getByRole('button', { name: 'Refresh' })).toBeVisible();
});

test('post page shows the most similar post and top comments', async ({ page }) => {
  await openBreakoutPost(page);
  const similar = page.getByRole('region', { name: 'Most similar post' });
  await expect(page.getByRole('heading', { name: 'Most similar post' })).toBeVisible();
  await expect(similar.getByText(/^\d+% match$/)).toBeVisible();
  await expect(similar.locator('a[href*="/posts/"]')).toHaveCount(1);
  const comments = page.getByRole('region', { name: 'Top comments' });
  await expect(page.getByRole('heading', { name: 'Top comments' })).toBeVisible();
  const n = await comments.getByRole('listitem').count();
  expect(n).toBeGreaterThanOrEqual(1);
  expect(n).toBeLessThanOrEqual(3);
});

type Detail = { comments: { items: { text: string }[]; error: string | null }; similar: unknown };
async function rewritePost(page: import('@playwright/test').Page, edit: (d: Detail) => void) {
  await page.route('**/api/posts/*', async (route) => {
    const response = await route.fetch();
    const json = (await response.json()) as Detail;
    edit(json);
    await route.fulfill({ response, json });
  });
}

test('comment text is plain text and long text does not overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await rewritePost(page, (d) => {
    d.comments.items[0].text = `<img src=x onerror="window.__x=1">${'a'.repeat(2000)}`;
  });
  await openBreakoutPost(page);
  await expect(page.getByText('<img', { exact: false }).first()).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __x?: number }).__x)).toBeUndefined();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});

test('comments permission message', async ({ page }) => {
  await rewritePost(page, (d) => {
    d.comments.items = [];
    d.comments.error = 'permission';
  });
  await openBreakoutPost(page);
  await expect(page.getByText('Comments need one more Instagram permission. See docs/SETUP.md.')).toBeVisible();
});

test('similar post empty state', async ({ page }) => {
  await rewritePost(page, (d) => {
    d.similar = null;
  });
  await openBreakoutPost(page);
  await expect(page.getByText('Not enough earlier posts to compare yet.')).toBeVisible();
});

type Metrics = Record<string, number | null>;
type Rewritable = Detail & { post: { latest: Metrics | null }; previous: { values: Metrics }[] };

test('phone stats band: a 7-digit number never touches the percent or label', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/api/posts/*', async (route) => {
    const response = await route.fetch();
    const json = (await response.json()) as Rewritable;
    if (json.post.latest) json.post.latest.views = 1_234_567;
    for (const p of json.previous) p.values.views = 12; // a delta of several million percent
    await route.fulfill({ response, json });
  });
  await openBreakoutPost(page);
  const row = page.getByRole('region', { name: 'Stats' }).locator('> div').first();
  const [label, delta, value] = await Promise.all(
    [0, 1, 2].map(async (i) => (await row.locator('> span').nth(i).boundingBox())!),
  );
  expect(value.x).toBeGreaterThanOrEqual(delta.x + delta.width - 0.5);
  expect(delta.x).toBeGreaterThanOrEqual(label.x + label.width - 0.5);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});

test('phone chart header keeps its height when the stage changes', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openBreakoutPost(page);
  const panel = page.getByRole('region', { name: 'Views chart' });
  const headerBottom = async () => {
    const group = (await panel.getByRole('group', { name: 'Time window' }).boundingBox())!;
    return group.y + group.height - (await panel.boundingBox())!.y;
  };
  const legend = (await panel.getByText('All views').boundingBox())!;
  const group = (await panel.getByRole('group', { name: 'Time window' }).boundingBox())!;
  expect(group.y).toBeGreaterThanOrEqual(legend.y + legend.height); // two rows
  const at60 = await headerBottom();
  await panel.getByRole('button', { name: '1h' }).click();
  await expect(panel.getByText('Non-follower', { exact: true })).toBeVisible();
  expect(Math.abs((await headerBottom()) - at60)).toBeLessThanOrEqual(1);
});

test('metric chart labels start with the metric name', async ({ page }) => {
  await openBreakoutPost(page);
  await page.getByRole('button', { name: 'Analytical view' }).click();
  const charts = page.getByRole('region', { name: 'Metrics compared' }).getByRole('img');
  await expect(charts.first()).toHaveAttribute('aria-label', /^Views: trend since posting/);
});
