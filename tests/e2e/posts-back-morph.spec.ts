import { expect, test } from '@playwright/test';

// The Posts list renders its first 12 rows in the first commit and the rest a frame later. Coming back from a post
// further down must still have that row, with its shared-element names, in the first commit: that is the morph target.
test('going back to a row past the first 12 has its row and transition names in the first commit', async ({ page }) => {
  await page.goto('/posts');
  const rows = page.locator('main ul.stagger > li');
  await expect(rows).not.toHaveCount(0);
  await expect.poll(() => rows.count()).toBeGreaterThan(14); // the full list is there after one frame
  const link = rows.nth(13).locator('a[href^="/posts/"]');
  const href = (await link.getAttribute('href'))!;
  const id = href.split('/').pop()!;
  await link.scrollIntoViewIfNeeded();
  await link.click();
  await expect(page).toHaveURL(new RegExp(`${href}$`));
  // The post page itself (the list has an h1 too, and stays until the transition has swapped the screens).
  await expect(page.getByTestId('views-over-time')).toBeVisible();
  await expect(page.locator('main ul.stagger')).toHaveCount(0);

  // Record the first state in which the row for this post exists after the list comes back.
  await page.evaluate((postId) => {
    const w = window as unknown as { __first: { rows: number; named: string } | null };
    w.__first = null;
    const seen = () => {
      if (w.__first) return;
      const a = document.querySelector(`main ul.stagger a[href="/posts/${postId}"]`);
      if (!a) return;
      const title = a.querySelector('[data-vt^="tt-"]') as HTMLElement | null;
      w.__first = {
        rows: document.querySelectorAll('main ul.stagger > li').length,
        named: title ? getComputedStyle(title).viewTransitionName : 'no-title',
      };
    };
    new MutationObserver(seen).observe(document.body, { childList: true, subtree: true });
  }, id);
  await page.goBack();
  await expect(page).toHaveURL(/\/posts$/);
  await expect.poll(() => page.evaluate(() => (window as unknown as { __first: unknown }).__first)).not.toBeNull();
  const first = await page.evaluate(() => (window as unknown as { __first: { rows: number; named: string } }).__first);
  expect(first.named).toBe(`tt-${id}`);
  // First commit: the first 12 rows plus the one we came back from, not the whole list.
  expect(first.rows).toBeLessThanOrEqual(13);
});
