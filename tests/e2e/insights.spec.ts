import { expect, test, type Page } from '@playwright/test';

// Seeded data: demo-seed-1 is a Reel with full estimates, demo-seed-3 a photo post. Numbers come from the seed; only the
// states the seed doesn't hold (partial or missing estimates) patch the real `insight` on top.
const REEL_ID = 'demo-seed-1';
const PHOTO_ID = 'demo-seed-3';

/** Changes parts of the post's real `insight` (for states the seed doesn't hold, like missing numbers). */
async function patchInsight(page: Page, id: string, patch: object | ((real: Record<string, any>) => object)) {
  await page.route(`**/api/posts/${id}`, async (route) => {
    const res = await route.fetch();
    const body = await res.json();
    body.insight = { ...body.insight, ...(typeof patch === 'function' ? patch(body.insight) : patch) };
    await route.fulfill({ response: res, json: body });
  });
}

test('a Reel shows the three tiles with their rows', async ({ page }) => {
  await page.goto(`/posts/${REEL_ID}`);
  const watch = page.getByTestId('watch-tile');
  await expect(watch.getByRole('heading', { name: 'Watch time' })).toBeVisible();
  for (const n of ['Watched past 3 seconds', 'Average watch time', 'Views per account']) await expect(watch.getByRole('button', { name: new RegExp(n) })).toBeVisible();
  await expect(watch.getByRole('button', { name: /Watched past 3 seconds/ })).toContainText('65%');
  // At least one Watch time row carries a verdict against the usual.
  await expect(watch.getByText(/^(Higher|Lower)$/).first()).toBeVisible();
  await expect(watch.getByRole('button', { name: /Average watch time/ })).toContainText(/3\.0 s\s*of 20 s/);
  const inter = page.getByTestId('interactions-tile');
  await expect(inter.getByRole('heading', { name: 'Interactions' })).toBeVisible();
  for (const n of ['Shares', 'Reposts', 'Total interactions']) await expect(inter.getByRole('button', { name: new RegExp(n) })).toBeVisible();
  const profile = page.getByTestId('profile-tile');
  await expect(profile.getByRole('heading', { name: 'Profile activity' })).toBeVisible();
  await expect(profile.getByRole('button', { name: /Profile visits/ })).toContainText(/~\d+/);
  await expect(profile.getByRole('button', { name: /New followers/ })).toContainText(/~\d+/);
});

const asPartial = (real: Record<string, any>) => ({
  profileVisits: { ...real.profileVisits, partial: true },
  newFollowers: { ...real.newFollowers, partial: true },
});

test('full estimates have no partial note, partial ones do', async ({ page }) => {
  const note = 'Some hours are missing, so this is a low guess.';
  await page.goto(`/posts/${REEL_ID}`);
  for (const row of [/Profile visits/, /New followers/]) {
    await page.getByTestId('profile-tile').getByRole('button', { name: row }).click();
    const sheet = page.getByRole('dialog').first();
    await expect(sheet.getByText('Estimated', { exact: true })).toBeVisible();
    await expect(sheet).not.toContainText(note);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
  await patchInsight(page, REEL_ID, asPartial);
  await page.goto(`/posts/${REEL_ID}`);
  for (const row of [/Profile visits/, /New followers/]) {
    await page.getByTestId('profile-tile').getByRole('button', { name: row }).click();
    await expect(page.getByRole('dialog').first()).toContainText(note);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
});

test('a row opens its sheet with the source chip and the partial note', async ({ page }) => {
  await patchInsight(page, REEL_ID, asPartial);
  await page.goto(`/posts/${REEL_ID}`);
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
  await page.goto(`/posts/${REEL_ID}`);
  await page.getByRole('button', { name: 'About Profile activity' }).click();
  await expect(page.getByRole('dialog', { name: 'Profile activity' })).toContainText('so each post gets its share');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'About Watch time' }).click();
  await expect(page.getByRole('dialog', { name: 'Watch time' })).toContainText('Tap a row to see how each number is worked out.');
});

test('the Estimated footnote is only under Profile activity', async ({ page }) => {
  await page.goto(`/posts/${REEL_ID}`);
  await expect(page.getByText('~ Estimated. Tap for how.')).toHaveCount(1);
  await expect(page.getByTestId('profile-tile').getByText('~ Estimated. Tap for how.')).toBeVisible();
});

test('a photo post has no Watch time tile', async ({ page }) => {
  await page.goto(`/posts/${PHOTO_ID}`);
  await expect(page.getByTestId('interactions-tile')).toBeVisible();
  await expect(page.getByTestId('profile-tile')).toBeVisible();
  await expect(page.getByTestId('watch-tile')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Watch time' })).toHaveCount(0);
  // A photo keeps its own Follows and Profile visits in the strip.
  const stats = page.getByRole('region', { name: 'Stats' });
  await expect(stats.getByText('Follows', { exact: true })).toBeVisible();
});

test('a photo post shows Instagram\'s own profile counts, with no estimate or footnote', async ({ page }) => {
  await page.goto(`/posts/${PHOTO_ID}`);
  const profile = page.getByTestId('profile-tile');
  await expect(profile.getByRole('button', { name: /Profile visits/ })).not.toContainText('~');
  await expect(profile.getByRole('button', { name: /New followers/ })).not.toContainText('~');
  await expect(profile.getByRole('button', { name: /Profile visits/ })).toContainText(/\d/);
  await expect(page.getByText('~ Estimated. Tap for how.')).toHaveCount(0);
  await page.getByRole('button', { name: 'About Profile activity' }).click();
  const about = page.getByRole('dialog', { name: 'Profile activity' });
  await expect(about).toContainText('as Instagram counts them');
  await expect(about).not.toContainText('gets its share');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await profile.getByRole('button', { name: /Profile visits/ }).click();
  const sheet = page.getByRole('dialog').first();
  await expect(sheet.getByText('From Instagram', { exact: true })).toBeVisible();
  await expect(sheet).toContainText("Instagram's own count for this post");
});

test('the stats strip and grid on a Reel have no Follows or Profile visits', async ({ page }) => {
  await page.goto(`/posts/${REEL_ID}`);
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
  await patchInsight(page, REEL_ID, { skipRate: null, lengthMs: null, profileVisits: null });
  await page.goto(`/posts/${REEL_ID}`);
  const watch = page.getByTestId('watch-tile');
  await expect(watch.getByRole('button', { name: /Watched past 3 seconds/ })).toContainText('–');
  await expect(watch.getByRole('button', { name: /Average watch time/ })).not.toContainText(' of ');
  await page.getByTestId('profile-tile').getByRole('button', { name: /Profile visits/ }).click();
  await expect(page.getByRole('dialog', { name: 'Profile visits' })).toContainText("Inkling has no profile visit counts from this post's first 2 days, so it can't split them.");
});

// demo-goal-1 is a finished Reel whose watch values were read once after tracking ended (seed: 68% past 3 s, 7.2 s).
test('a finished Reel shows its fetched watch time and when it was read', async ({ page }) => {
  await page.goto('/posts/demo-goal-1');
  const watch = page.getByTestId('watch-tile');
  await expect(watch.getByRole('button', { name: /Watched past 3 seconds/ })).toContainText('68%');
  await expect(watch.getByRole('button', { name: /Average watch time/ })).toContainText('7.2 s');
  await watch.getByRole('button', { name: /Average watch time/ }).click();
  await expect(page.getByRole('dialog', { name: 'Average watch time' })).toContainText(/Read from Instagram on \d{1,2}\s\w{3}, after tracking ended, so it covers the post's whole life\./);
});

test('a finished Reel with no value says Inkling started collecting after tracking', async ({ page }) => {
  await patchInsight(page, 'demo-goal-1', { skipRate: null, avgWatchMs: null, watchSource: 'notCollected', backfillAt: null });
  await page.goto('/posts/demo-goal-1');
  await page.getByTestId('watch-tile').getByRole('button', { name: /Average watch time/ }).click();
  await expect(page.getByRole('dialog', { name: 'Average watch time' })).toContainText('Inkling started collecting this after this post finished tracking.');
});

// demo-pair-1 is a Reel whose seeded length is 20 s. The GET is patched to look length-less until the page saves one.
test('a length-less Reel takes a length, shows it, and clears it again', async ({ page }) => {
  const id = 'demo-pair-1';
  let touched = false;
  page.on('request', (r) => {
    if (r.method() === 'PUT' && r.url().endsWith(`/api/posts/${id}/length`)) touched = true;
  });
  await page.route(`**/api/posts/${id}`, async (route) => {
    const res = await route.fetch();
    const body = await res.json();
    if (!touched) body.insight = { ...body.insight, lengthMs: null, lengthSource: null };
    await route.fulfill({ response: res, json: body });
  });
  await page.goto(`/posts/${id}`);
  const watch = page.getByTestId('watch-tile');
  await expect(watch.getByRole('button', { name: /Average watch time/ })).not.toContainText(/of \d+(\.\d)? s/);
  await watch.getByRole('button', { name: /Average watch time/ }).click();
  const sheet = page.getByRole('dialog').first();
  await expect(sheet).toContainText("Instagram doesn't give this reel's length. Add it below to see how much of it a typical view watched.");
  const field = sheet.getByTestId('reel-length');
  await field.getByLabel('Reel length', { exact: true }).fill('abc');
  await field.getByRole('button', { name: 'Save' }).click();
  await expect(field.getByText('Enter the length in seconds, from 1 to 900.')).toBeVisible();
  await expect(field.getByLabel('Reel length', { exact: true })).toHaveAttribute('aria-invalid', 'true');
  await expect(field.getByLabel('Reel length', { exact: true })).toHaveAccessibleDescription('Enter the length in seconds, from 1 to 900.');
  await field.getByLabel('Reel length', { exact: true }).fill('18,5');
  await field.getByRole('button', { name: 'Save' }).click();
  await expect(field.getByText('18.5 s', { exact: true })).toBeVisible();
  await expect(field.getByRole('button', { name: 'Change' })).toBeVisible();
  await expect(field.getByRole('button', { name: 'Change' })).toBeFocused(); // focus follows a successful save
  await expect(sheet).toContainText("You entered the reel's length.");
  await page.keyboard.press('Escape');
  await expect(watch.getByRole('button', { name: /Average watch time/ })).toContainText(/of 18\.5 s/);
  // Clearing: Change, empty the box, Save.
  await watch.getByRole('button', { name: /Average watch time/ }).click();
  await field.getByRole('button', { name: 'Change' }).click();
  await expect(field.getByLabel('Reel length', { exact: true })).toBeFocused(); // and Change moves it into the box
  await field.getByLabel('Reel length', { exact: true }).fill('');
  await field.getByRole('button', { name: 'Save' }).click();
  await expect(field.getByLabel('Reel length', { exact: true })).toBeVisible();
  await expect(sheet).toContainText("Instagram doesn't give this reel's length.");
  // Put the seeded 20 s back so later specs see the demo data as it was.
  await field.getByLabel('Reel length', { exact: true }).fill('20');
  await field.getByRole('button', { name: 'Save' }).click();
  await expect(field.getByText('20 s', { exact: true })).toBeVisible();
});
