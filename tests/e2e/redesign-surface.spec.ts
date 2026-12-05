import { expect, test, type Page } from '@playwright/test';

test('surface set before paint', async ({ page }) => {
  // Record the first data-surface value seen from the earliest moment the document exists.
  await page.addInitScript(() => {
    localStorage.setItem('gd-surface', 'glass');
    const w = window as unknown as { __first?: string | null };
    const grab = () => {
      if (w.__first === undefined && document.documentElement.hasAttribute('data-surface'))
        w.__first = document.documentElement.getAttribute('data-surface');
    };
    new MutationObserver(grab).observe(document, { attributes: true, subtree: true, childList: true });
  });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  // Module scripts are deferred, so at DOMContentLoaded only the inline head script has run.
  expect(await page.evaluate(() => document.documentElement.dataset.surface)).toBe('glass');
  expect(await page.evaluate(() => (window as unknown as { __first?: string }).__first)).toBe('glass');
});

test('invalid stored surface falls back to depth', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('gd-surface', 'neon'));
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-surface', 'depth');
});

async function mockFirstPost(page: Page, thumbnailUrl: string | null) {
  const seen: unknown[] = [];
  await page.route('**/api/posts', async (route) => {
    const res = await route.fetch();
    const posts = (await res.json()) as Array<Record<string, unknown>>;
    if (posts[0]) posts[0].thumbnailUrl = thumbnailUrl;
    seen.push(posts[0]?.thumbnailUrl);
    await route.fulfill({ response: res, json: posts });
  });
  return seen;
}

test('glass backdrop falls back without a thumbnail', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('gd-surface', 'glass'));
  const seen = await mockFirstPost(page, null);
  await page.goto('/');
  const backdrop = page.locator('.backdrop-fallback');
  await expect(backdrop).toBeVisible();
  await expect(backdrop).toHaveAttribute('aria-hidden', 'true');
  // The mock really served a null thumbnail for the first post.
  expect(seen.length).toBeGreaterThan(0);
  expect(seen.every((u) => u === null)).toBe(true);
  await expect(page.locator('.glass-backdrop img')).toHaveCount(0);
});

test('glass backdrop falls back when the thumbnail 404s', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('gd-surface', 'glass'));
  const seen = await mockFirstPost(page, '/missing-thumb.png');
  await page.route('**/missing-thumb.png', (route) => route.fulfill({ status: 404, body: 'nope' }));
  await page.goto('/');
  await expect(page.locator('.backdrop-fallback')).toBeVisible();
  expect(seen[0]).toBe('/missing-thumb.png');
  await expect(page.locator('.glass-backdrop img')).toHaveCount(0);
});

test('reduced transparency makes glass solid', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('gd-surface', 'glass'));
  await page.goto('/');
  const tile = page.locator('.tile').first();
  await expect(tile).toBeVisible();
  expect(await tile.evaluate((e) => getComputedStyle(e).backdropFilter)).not.toBe('none');
  await page.emulateMedia({ contrast: 'more' });
  expect(await tile.evaluate((e) => getComputedStyle(e).backdropFilter)).toBe('none');
});

// ---------- Switcher (Task 17) ----------

/** A point inside main that no tile, link or control covers. */
async function emptySpot(page: Page) {
  return page.evaluate(() => {
    const main = document.querySelector('main')!;
    const r = main.getBoundingClientRect();
    for (let y = r.top + 4; y < Math.min(r.bottom, innerHeight) - 4; y += 12) {
      for (let x = 8; x < innerWidth - 8; x += 12) {
        const el = document.elementFromPoint(x, y);
        if (el && main.contains(el) && !el.closest('.tile, a, button, [role=group], svg, canvas')) return { x, y };
      }
    }
    return null;
  });
}

test('long-press opens the gallery and Glass persists', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.locator('.tile').first()).toBeVisible();
  const spot = await emptySpot(page);
  expect(spot).not.toBeNull();
  await page.mouse.move(spot!.x, spot!.y);
  await page.mouse.down();
  await page.waitForTimeout(600);
  await page.mouse.up();
  const dialog = page.getByRole('dialog', { name: 'Surface style' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('radio')).toHaveCount(3);
  await dialog.getByRole('radio', { name: 'Frosted glass' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-surface', 'glass');
  await expect(dialog).toBeHidden();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-surface', 'glass');
});

test('long-press on a button does nothing', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  const refresh = page.getByRole('button', { name: /Refresh/ });
  const box = (await refresh.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(600);
  await page.mouse.up();
  await expect(page.getByRole('dialog', { name: 'Surface style' })).toHaveCount(0);
});

test('a short press and a drag do not open the gallery', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.locator('.tile').first()).toBeVisible();
  const spot = (await emptySpot(page))!;
  await page.mouse.move(spot.x, spot.y);
  await page.mouse.down();
  await page.waitForTimeout(200);
  await page.mouse.up();
  await page.mouse.down();
  await page.mouse.move(spot.x + 30, spot.y, { steps: 3 });
  await page.waitForTimeout(600);
  await page.mouse.up();
  await expect(page.getByRole('dialog', { name: 'Surface style' })).toHaveCount(0);
});

test('Style… opens from the keyboard and Escape returns focus', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  const opener = page.getByRole('button', { name: 'Display options' });
  await opener.focus();
  await expect(opener).toBeFocused();
  await expect(opener).toHaveAttribute('aria-expanded', 'false');
  await page.keyboard.press('Enter');
  await expect(opener).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('menu')).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('menuitem', { name: 'Style…' })).toBeFocused();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Surface style' });
  await expect(dialog).toBeVisible();
  expect(await page.evaluate(() => !!document.activeElement?.closest('[role=dialog]'))).toBe(true);
  // Focus stays trapped on Tab.
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => !!document.activeElement?.closest('[role=dialog]'))).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test('hint shows once', async ({ page }) => {
  await page.goto('/');
  const hint = page.getByRole('status').filter({ hasText: 'press and hold the background' });
  await expect(hint).toBeVisible();
  await expect(hint).toContainText('Tip: press and hold the background to change the style.');
  await hint.getByRole('button', { name: 'Dismiss' }).click();
  await expect(hint).toHaveCount(0);
  await page.reload();
  await expect(page.locator('.tile').first()).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'press and hold the background' })).toHaveCount(0);
});

test('switching away from spotlight clears the light and applies live', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => localStorage.setItem('gd-surface', 'spotlight'));
  await page.goto('/');
  const tile = page.locator('.tile').first();
  const box = (await tile.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 4 });
  await expect.poll(() => tile.evaluate((el) => (el as HTMLElement).style.getPropertyValue('--edge'))).not.toBe('');
  await page.getByRole('button', { name: 'Display options' }).click();
  await page.getByRole('menuitem', { name: 'Style…' }).click();
  await page.getByRole('radio', { name: 'Soft depth' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-surface', 'depth');
  const n = await page.locator('.tile').count();
  await expect
    .poll(() => page.locator('.tile').evaluateAll((els) => els.map((e) => (e as HTMLElement).style.getPropertyValue('--edge'))))
    .toEqual(Array(n).fill(''));
});
