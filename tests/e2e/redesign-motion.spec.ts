import { expect, test, type Page } from '@playwright/test';

const running = (page: Page) =>
  page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length);

/** Simulate a post so the live ring and the first-hour chart exist (same pattern as the other redesign specs). */
async function liveHome(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Simulate new post' }).click();
  await expect(page.getByRole('heading', { name: /^Live/ })).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.live-ring').first()).toBeVisible();
}

test.describe('reduced motion: nothing animates', () => {
  test.use({ reducedMotion: 'reduce' });

  for (const surface of ['depth', 'glass', 'spotlight']) {
    test(`home, ${surface}`, async ({ page }) => {
      await page.addInitScript((s) => localStorage.setItem('gd-surface', s), surface);
      await liveHome(page);
      if (surface === 'spotlight') await page.mouse.move(400, 300);
      await page.waitForTimeout(700);
      expect(await page.locator('.live-ring').count()).toBeGreaterThan(0);
      expect(await running(page)).toBe(0);
    });
  }

  test('the hold scale is off (no transform), only the dim remains', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.page-root main')).toBeVisible();
    await page.evaluate(() => document.querySelector('.page-root')!.setAttribute('data-pressing', ''));
    const s = await page.locator('.page-root main').evaluate((e) => ({ t: getComputedStyle(e).transform, o: getComputedStyle(e).opacity }));
    expect(s.t).toBe('none');
    expect(Number(s.o)).toBeLessThan(1);
  });

  test('posts and post detail', async ({ page }) => {
    await liveHome(page);
    await page.goto('/posts');
    await expect(page.getByRole('heading', { name: 'Posts' })).toBeVisible();
    await page.waitForTimeout(700);
    expect(await running(page)).toBe(0);
    await page.locator('main ul > li a').first().click();
    await expect(page.getByRole('region', { name: 'Views chart' })).toBeVisible();
    await page.waitForTimeout(700);
    expect(await running(page)).toBe(0);
  });
});

test('motion on: tiles stagger', async ({ page }) => {
  await page.goto('/');
  const kids = page.locator('.stagger > *');
  await expect(kids.nth(1)).toBeVisible();
  const delays = await kids.evaluateAll((els) => els.slice(0, 2).map((e) => getComputedStyle(e).animationDelay));
  expect(delays[0]).not.toBe(delays[1]);
});

test('motion on: the hold scale applies', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.page-root main')).toBeVisible();
  await page.evaluate(() => document.querySelector('.page-root')!.setAttribute('data-pressing', ''));
  await page.waitForTimeout(600);
  expect(await page.locator('.page-root main').evaluate((e) => getComputedStyle(e).transform)).toMatch(/matrix\(0\.965/);
});

test('stagger plays on first load only: a row added later does not animate', async ({ page }) => {
  await page.goto('/posts');
  const ul = page.locator('main ul.stagger');
  await expect(ul).toHaveAttribute('data-staggered', '', { timeout: 5000 });
  const name = await ul.evaluate((el) => {
    const li = el.querySelector('li')!.cloneNode(true) as HTMLElement;
    el.appendChild(li);
    return getComputedStyle(li).animationName;
  });
  expect(name).toBe('none');
});

test('motion on: a pressed button scales, and the Home chart line draws in', async ({ page }) => {
  await liveHome(page);
  const draws = await page.locator('.draw').evaluateAll((els) =>
    els.map((e) => ({ len: e.getAttribute('pathLength'), name: getComputedStyle(e).animationName })),
  );
  expect(draws.length).toBeGreaterThan(0);
  for (const d of draws) {
    expect(d.len).toBe('1');
    expect(d.name).toBe('draw-in');
  }
  const btn = page.getByRole('button', { name: 'Refresh' });
  const box = (await btn.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(300);
  const t = await btn.evaluate((e) => getComputedStyle(e).transform);
  await page.mouse.up();
  expect(t).toMatch(/matrix\(0\.97/);
});
