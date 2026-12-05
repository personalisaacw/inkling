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

test('motion on: the post chart line draws in progressively on a stage change', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1500 });
  await page.goto('/posts');
  await page.locator('main ul > li a').last().click();
  const group = page.getByRole('region', { name: 'Views chart' }).getByRole('group', { name: 'Time window' });
  await group.waitFor();
  await page.waitForTimeout(1500);
  // From the click, record the right-most column holding opaque line-colour pixels (teal) every frame.
  await page.evaluate(() => {
    const w = window as unknown as { __ext: [number, number][] };
    w.__ext = [];
    const btn = [...document.querySelectorAll('button')].find((b) => b.textContent === '12h')!;
    btn.addEventListener(
      'click',
      () => {
        const t0 = performance.now();
        const tick = () => {
          const c = document.querySelector<HTMLCanvasElement>('[aria-label^="Views over"] canvas');
          if (c) {
            const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
            let ext = -1;
            for (let x = c.width - 1; x >= 0 && ext < 0; x--)
              for (let y = 0; y < c.height; y++) {
                const o = (y * c.width + x) * 4;
                if (d[o + 3] > 200 && d[o] < 80 && d[o + 1] > 100 && d[o + 2] > 90) {
                  ext = x;
                  break;
                }
              }
            w.__ext.push([performance.now() - t0, ext]);
          }
          if (performance.now() - t0 < 1000) requestAnimationFrame(tick);
        };
        tick();
      },
      { capture: true },
    );
  });
  await group.getByRole('button', { name: '12h' }).click();
  await page.waitForTimeout(1300);
  const s = await page.evaluate(() => (window as unknown as { __ext: [number, number][] }).__ext);
  // First frame at or after each mark (a frame can land either side of the mark under load).
  const at = (ms: number) => (s.find((p) => p[0] >= ms) ?? s[s.length - 1])[1];
  const [a, b, end] = [at(250), at(350), at(950)];
  expect(a).toBeGreaterThan(0);
  expect(b).toBeGreaterThanOrEqual(a);
  expect(a).toBeLessThan(end);
  expect(b).toBeLessThan(end - 50);
});

test('motion on: a pressed button scales, and the Home chart line draws in', async ({ page }) => {
  await liveHome(page);
  await expect(page.locator('.draw-clip').first()).toBeAttached({ timeout: 30_000 });
  const draws = await page.locator('.draw-clip').evaluateAll((els) =>
    els.map((e) => ({ name: getComputedStyle(e).animationName })),
  );
  expect(draws.length).toBeGreaterThan(0);
  for (const d of draws) expect(d.name).toBe('draw-in');
  const btn = page.getByRole('button', { name: 'Refresh' });
  const box = (await btn.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(300);
  const t = await btn.evaluate((e) => getComputedStyle(e).transform);
  await page.mouse.up();
  expect(t).toMatch(/matrix\(0\.97/);
});
