import { expect, test, type Page } from '@playwright/test';

const SEED_ID = 'demo-seed-2';

const estimate = (value: number, partial = false) => ({ value, partial, soFar: false });
const reelInsight = {
  isReel: true,
  skipRate: 0.39,
  avgWatchMs: 12600,
  lengthMs: 26000,
  views: 5400,
  reach: 4200,
  shares: 80,
  reposts: 6,
  totalInteractions: 410,
  profileVisits: estimate(31.4, true),
  newFollowers: estimate(9.2),
  usual: { hook: 0.5, watch: 10000, viewsPerAccount: 1.1, sharesPerReach: 0.01, interactionsPerReach: 0.05 },
};

/** Gives the seeded post a chosen `insight`, and values for Follows and Profile visits so the stats strip would show them. */
async function withInsight(page: Page, insight: object) {
  await page.route(`**/api/posts/${SEED_ID}`, async (route) => {
    const res = await route.fetch();
    const body = await res.json();
    body.insight = insight;
    for (const o of [body.post.latest, ...body.points]) {
      if (o) {
        o.follows = 4;
        o.profileVisits = 20;
      }
    }
    await route.fulfill({ response: res, json: body });
  });
}

test('a Reel shows the three tiles with their rows', async ({ page }) => {
  await withInsight(page, reelInsight);
  await page.goto(`/posts/${SEED_ID}`);
  const watch = page.getByTestId('watch-tile');
  await expect(watch.getByRole('heading', { name: 'Watch time' })).toBeVisible();
  for (const n of ['Watched past 3 seconds', 'Average watch time', 'Views per account']) await expect(watch.getByRole('button', { name: new RegExp(n) })).toBeVisible();
  await expect(watch.getByRole('button', { name: /Watched past 3 seconds/ })).toContainText('61%');
  await expect(watch.getByRole('button', { name: /Average watch time/ })).toContainText(/12\.6 s\s*of 26 s/);
  const inter = page.getByTestId('interactions-tile');
  await expect(inter.getByRole('heading', { name: 'Interactions' })).toBeVisible();
  for (const n of ['Shares', 'Reposts', 'Total interactions']) await expect(inter.getByRole('button', { name: new RegExp(n) })).toBeVisible();
  const profile = page.getByTestId('profile-tile');
  await expect(profile.getByRole('heading', { name: 'Profile activity' })).toBeVisible();
  await expect(profile.getByRole('button', { name: /Profile visits/ })).toContainText('~31');
  await expect(profile.getByRole('button', { name: /New followers/ })).toContainText('~9');
});

test('a row opens its sheet with the source chip and the partial note', async ({ page }) => {
  await withInsight(page, reelInsight);
  await page.goto(`/posts/${SEED_ID}`);
  await page.getByTestId('profile-tile').getByRole('button', { name: /Profile visits/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Profile visits' });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByText('Estimated', { exact: true })).toBeVisible();
  await expect(sheet).toContainText('Some hours are missing, so this is a low guess.');
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await page.getByTestId('watch-tile').getByRole('button', { name: /Watched past 3 seconds/ }).click();
  await expect(page.getByRole('dialog', { name: 'Watched past 3 seconds' }).getByText('Worked out', { exact: true })).toBeVisible();
});

test('a tile (i) opens a sheet about the tile', async ({ page }) => {
  await withInsight(page, reelInsight);
  await page.goto(`/posts/${SEED_ID}`);
  await page.getByRole('button', { name: 'About Watch time' }).click();
  await expect(page.getByRole('dialog', { name: 'Watch time' })).toContainText('Tap a row to see how each number is worked out.');
});

test('the Estimated footnote is only under Profile activity', async ({ page }) => {
  await withInsight(page, reelInsight);
  await page.goto(`/posts/${SEED_ID}`);
  await expect(page.getByText('~ Estimated. Tap for how.')).toHaveCount(1);
  await expect(page.getByTestId('profile-tile').getByText('~ Estimated. Tap for how.')).toBeVisible();
});

test('a photo post has no Watch time tile', async ({ page }) => {
  await withInsight(page, { ...reelInsight, isReel: false, skipRate: null, avgWatchMs: null, lengthMs: null, reposts: null });
  await page.goto(`/posts/${SEED_ID}`);
  await expect(page.getByTestId('interactions-tile')).toBeVisible();
  await expect(page.getByTestId('profile-tile')).toBeVisible();
  await expect(page.getByTestId('watch-tile')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Watch time' })).toHaveCount(0);
  // A photo keeps its own Follows and Profile visits in the strip.
  const stats = page.getByRole('region', { name: 'Stats' });
  await expect(stats.getByText('Follows', { exact: true })).toBeVisible();
});

test('the stats strip and grid on a Reel have no Follows or Profile visits', async ({ page }) => {
  await withInsight(page, reelInsight);
  await page.goto(`/posts/${SEED_ID}`);
  const stats = page.getByRole('region', { name: 'Stats' });
  await expect(stats).toBeVisible();
  await expect(stats.getByText('Follows', { exact: true })).toHaveCount(0);
  await expect(stats.getByText('Profile visits', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Analytical view' }).click();
  const grid = page.getByRole('region', { name: 'Metrics compared' });
  await expect(grid.getByText('Follows', { exact: true })).toHaveCount(0);
  await expect(grid.getByText('Visits', { exact: true })).toHaveCount(0);
});

test('missing numbers show a dash and the sheet says why', async ({ page }) => {
  await withInsight(page, { ...reelInsight, skipRate: null, lengthMs: null, profileVisits: null });
  await page.goto(`/posts/${SEED_ID}`);
  const watch = page.getByTestId('watch-tile');
  await expect(watch.getByRole('button', { name: /Watched past 3 seconds/ })).toContainText('–');
  await expect(watch.getByRole('button', { name: /Average watch time/ })).not.toContainText(' of ');
  await page.getByTestId('profile-tile').getByRole('button', { name: /Profile visits/ }).click();
  await expect(page.getByRole('dialog', { name: 'Profile visits' })).toContainText("Instagram doesn't share profile visits for this account yet.");
});
