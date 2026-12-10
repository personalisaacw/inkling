import { expect, test } from '@playwright/test';

const hero = 'section[aria-labelledby="latest-heading"]';

test.describe('weekly goal: Home tile', () => {
  test('desktop: first in the right column, beside the hero', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    const tile = page.locator('[data-goal-tile]');
    await expect(tile).toBeVisible();
    await expect(page.locator('.stagger[data-staggered]')).toBeAttached();
    const t = (await tile.boundingBox())!;
    const h = (await page.locator(hero).boundingBox())!;
    expect(Math.abs(t.y - h.y)).toBeLessThanOrEqual(1);
    expect(t.x).toBeGreaterThan(h.x + h.width);
    await expect(tile).toContainText('Posts this week');
    await expect(tile.getByRole('link', { name: /^Posts this week:/ })).toBeVisible();
  });

  test('phone: pinned above the latest post', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    const tile = page.locator('[data-goal-tile]');
    await expect(tile).toBeVisible();
    await expect(page.locator('.stagger[data-staggered]')).toBeAttached();
    const t = (await tile.boundingBox())!;
    const h = (await page.locator(hero).boundingBox())!;
    expect(t.y).toBeLessThan(h.y);
  });

  test('copy guard: no streak wording or exclamation marks', async ({ page }) => {
    await page.goto('/');
    const tile = page.locator('[data-goal-tile]');
    await expect(tile).toBeVisible();
    expect(await tile.innerText()).not.toMatch(/streak|!/i);
  });

  test('editing: the sheet saves and the pending change shows in the tile', async ({ page }) => {
    await page.goto('/');
    const tile = page.locator('[data-goal-tile]');
    await tile.getByRole('button', { name: 'Edit goal' }).click();
    const dialog = page.getByRole('dialog', { name: 'Weekly posting goal' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Increase goal' }).click();
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog).toBeHidden();
    await expect(tile.getByText(/^\d+ from Mon \d+ \w+$/)).toBeVisible();
  });

  test('navigation: the tile body opens the calendar', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    const tile = page.locator('[data-goal-tile]');
    await expect(page.locator('.stagger[data-staggered]')).toBeAttached();
    const b = (await tile.boundingBox())!;
    await page.mouse.click(b.x + b.width / 2, b.y + b.height - 12);
    await expect(page).toHaveURL(/\/goal$/);
  });

  test('press feedback: pressing the tile body scales it, pressing Edit goal does not', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    const tile = page.locator('[data-goal-tile]');
    await expect(page.locator('.stagger[data-staggered]')).toBeAttached();
    const scale = () => tile.evaluate((el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).a);
    const b = (await tile.boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + b.height - 12);
    await page.mouse.down();
    await expect.poll(scale).toBeCloseTo(0.97, 2);
    await page.mouse.move(0, 0);
    await page.mouse.up();
    await expect.poll(scale).toBe(1);
    const e = (await tile.getByRole('button', { name: 'Edit goal' }).boundingBox())!;
    await page.mouse.move(e.x + e.width / 2, e.y + e.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(400);
    expect(await scale()).toBe(1);
    await page.mouse.up();
  });

  test('reduced motion: pressing the tile does not scale or transition it', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    const tile = page.locator('[data-goal-tile]');
    await expect(tile).toBeVisible();
    await expect(page.locator('.stagger[data-staggered]')).toBeAttached();
    const b = (await tile.boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + b.height - 12);
    await page.mouse.down();
    await page.waitForTimeout(400);
    expect(await tile.evaluate((el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).a)).toBe(1);
    expect(await tile.evaluate((el) => getComputedStyle(el).transitionDuration)).toBe('0s');
    await page.mouse.up();
  });
});
