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

type Metrics = Record<string, number | null>;
type Detail = {
  post: { latest: Metrics | null; postedAt: number; status: string; captureCount: number };
  minute: { minute: number; quality: string; estFollower: number | null; estNonFollower: number | null }[];
  points: Metrics[];
  gaps: { expectedAt: number; reason: string }[];
  previous: { values: Metrics }[];
  comments: { items: { text: string }[]; error: string | null };
  similar: unknown;
};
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

test('comments other-failure message', async ({ page }) => {
  await rewritePost(page, (d) => {
    d.comments.items = [];
    d.comments.error = 'other';
  });
  await openBreakoutPost(page);
  await expect(page.getByText("Couldn't load comments. It will retry on the next check.")).toBeVisible();
  await expect(page.getByText('No comments yet.')).toHaveCount(0);
});

test('similar post empty state', async ({ page }) => {
  await rewritePost(page, (d) => {
    d.similar = null;
  });
  await openBreakoutPost(page);
  await expect(page.getByText('Not enough earlier posts to compare yet.')).toBeVisible();
});

test('phone stats band: a 7-digit number keeps a gap from the percent and the label', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/api/posts/*', async (route) => {
    const response = await route.fetch();
    const json = (await response.json()) as Detail;
    if (json.post.latest) json.post.latest.views = 1_234_567;
    for (const p of json.previous) p.values.views = 12_400; // a delta of about 9,900%
    await route.fulfill({ response, json });
  });
  await openBreakoutPost(page);
  const rows = await page.getByRole('region', { name: 'Stats' }).evaluate((band) =>
    [...band.children].map((row) => {
      const [label, delta, value] = [...row.children] as HTMLElement[];
      const textBox = (el: Element) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return range.getBoundingClientRect();
      };
      const labelBox = label.getBoundingClientRect();
      const labelRight = Math.min(textBox(label).right, labelBox.right); // a truncated label ends at its box
      const deltaText = delta.firstElementChild ? delta.firstElementChild.getBoundingClientRect() : null;
      const valueText = textBox(value);
      return {
        text: value.textContent,
        labelToDelta: deltaText ? deltaText.left - labelRight : null,
        deltaToValue: deltaText ? valueText.left - deltaText.right : valueText.left - labelRight,
        valueFits: valueText.right <= value.getBoundingClientRect().right + 0.5,
      };
    }),
  );
  expect(rows[0].text).toBe('1,234,567');
  expect(rows.length).toBeGreaterThanOrEqual(6);
  for (const r of rows) {
    if (r.labelToDelta !== null) expect(r.labelToDelta).toBeGreaterThanOrEqual(4);
    expect(r.deltaToValue).toBeGreaterThanOrEqual(4);
    expect(r.valueFits).toBe(true);
  }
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

const MIN_MS = 60_000;
const tableRows = (page: import('@playwright/test').Page) =>
  page.getByRole('region', { name: 'Views chart' }).locator('tbody tr');

test('six-metric reel: no follows or profile visits anywhere', async ({ page }) => {
  await rewritePost(page, (d) => {
    for (const o of [d.post.latest, ...d.points, ...d.previous.map((p) => p.values)]) {
      if (o) {
        o.follows = null;
        o.profileVisits = null;
      }
    }
  });
  await openBreakoutPost(page);
  const stats = page.getByRole('region', { name: 'Stats' });
  await expect(stats.locator('> div')).toHaveCount(6);
  await expect(stats.getByText('Follows')).toHaveCount(0);
  await expect(stats.getByText('Profile visits')).toHaveCount(0);
  await page.getByRole('button', { name: 'Analytical view' }).click();
  const grid = page.getByRole('region', { name: 'Metrics compared' });
  await expect(grid.locator('> div > div')).toHaveCount(6);
  await expect(grid.getByText('Follows', { exact: true })).toHaveCount(0);
  await expect(grid.getByText('Visits', { exact: true })).toHaveCount(0);
  // two full rows of three at desktop width
  await page.setViewportSize({ width: 1440, height: 900 });
  const tops = await grid.locator('> div > div').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
  expect([...new Set(tops)]).toHaveLength(2);
  expect(tops.slice(0, 3).every((t) => t === tops[0])).toBe(true);
  expect(tops.slice(3).every((t) => t === tops[3])).toBe(true);
});

test('no earlier posts: no percents, empty-state text everywhere', async ({ page }) => {
  await rewritePost(page, (d) => {
    d.previous = [];
    d.similar = null;
  });
  await openBreakoutPost(page);
  const stats = page.getByRole('region', { name: 'Stats' });
  await expect(stats.locator('> div')).toHaveCount(8);
  await expect(stats.getByText('%')).toHaveCount(0);
  await expect(page.getByText('Not enough earlier posts to compare yet.')).toBeVisible();
  await page.getByRole('button', { name: 'Analytical view' }).click();
  const grid = page.getByRole('region', { name: 'Metrics compared' });
  const cells = grid.locator('> div > div');
  await expect(cells).toHaveCount(8);
  await expect(grid.getByText('No earlier posts to compare')).toHaveCount(8);
});

test('capture gaps: list shows both, 1h chart still draws 12 steps', async ({ page }) => {
  await rewritePost(page, (d) => {
    for (const r of d.minute) {
      if (r.minute === 20 || r.minute === 21) {
        r.quality = 'gap';
        r.estFollower = null;
        r.estNonFollower = null;
      }
    }
    d.gaps = [
      { expectedAt: d.post.postedAt + 20 * MIN_MS, reason: 'missed_poll' },
      { expectedAt: d.post.postedAt + 21 * MIN_MS, reason: 'missed_poll' },
    ];
  });
  await openBreakoutPost(page);
  await expect(page.getByTestId('gaps-list').getByRole('listitem')).toHaveCount(2);
  const panel = page.getByRole('region', { name: 'Views chart' });
  await panel.getByRole('button', { name: '1h' }).click();
  await expect(panel.locator('canvas')).toBeVisible();
  await panel.getByText('Show as table').click();
  await expect(tableRows(page)).toHaveCount(12);
});

test('post still in its first hour: opens on 1h, later stages disabled, partial step listed', async ({ page }) => {
  await rewritePost(page, (d) => {
    const shift = Date.now() - 38 * MIN_MS - 20_000 - d.post.postedAt;
    d.post.postedAt += shift;
    d.post.status = 'tracking';
    // Snapshots move with the post so their ages stay as captured.
    d.points = d.points.map((p) => ({ ...p, t: p.t + shift })).filter((p) => p.t - d.post.postedAt < 38 * MIN_MS);
    d.minute = d.minute.filter((r) => r.minute < 38);
  });
  await openBreakoutPost(page);
  const panel = page.getByRole('region', { name: 'Views chart' });
  await expect(panel.getByRole('button', { name: '1h' })).toHaveAttribute('aria-pressed', 'true');
  await expect(panel.getByRole('button', { name: '12h' })).toBeDisabled();
  await expect(panel.getByRole('button', { name: '60h' })).toBeDisabled();
  await panel.getByText('Show as table').click();
  await expect(tableRows(page)).toHaveCount(8);
  await expect(panel.getByText('(so far)')).toHaveCount(1);
});
