import { expect, test, type Page } from '@playwright/test';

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

/** Hide posts simulated by earlier specs (the demo database is shared), so Home's newest post is a settled seeded one. */
async function seededPostsOnly(page: Page) {
  await page.route('**/api/posts', async (route) => {
    const res = await route.fetch();
    const posts = (await res.json()) as Array<{ postedAt: number }>;
    await route.fulfill({ response: res, json: posts.filter((p) => Date.now() - p.postedAt > 2 * 3_600_000) });
  });
}

async function openBreakoutPost(page: Page) {
  await page.goto('/posts');
  await page.getByRole('link', { name: /3 things I wish I knew before starting out/ }).last().click();
  await expect(page.getByRole('region', { name: 'Views chart' })).toBeVisible();
}

for (const width of [1440, 768]) {
  test(`the Home chart line reaches minute 60 at rest (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await seededPostsOnly(page);
    await page.goto('/');
    const chart = page.getByRole('img', { name: /first hour/i });
    await expect(chart).toBeVisible();
    // The seeded newest post is older than an hour, so the chart is settled. Wait out the draw-in.
    await page.waitForTimeout(1200);
    const m = await chart.evaluate((svg) => {
      const lines = [...svg.querySelectorAll<SVGPathElement>('path.draw')];
      const axis = svg.querySelector('line')!.getBoundingClientRect();
      return {
        n: lines.length,
        dash: lines.map((l) => getComputedStyle(l).strokeDasharray),
        rights: lines.map((l) => l.getBoundingClientRect().right),
        plotRight: axis.right,
      };
    });
    expect(m.n).toBeGreaterThan(0);
    // No dash pattern at rest: the stroke is solid all the way along.
    for (const d of m.dash) expect(d).toBe('none');
    for (const r of m.rights) expect(Math.abs(r - m.plotRight)).toBeLessThanOrEqual(2);
    // And the reveal clip, at rest, is not scaled down.
    const scale = await chart.evaluate((svg) => getComputedStyle(svg.querySelector('.draw-clip')!).transform);
    expect(scale === 'none' || scale === 'matrix(1, 0, 0, 1, 0, 0)').toBe(true);
  });
}

test('the Home chart has a key that marks the split as estimated', async ({ page }) => {
  await seededPostsOnly(page);
  await page.goto('/');
  const hero = page.locator('section[aria-labelledby="latest-heading"]');
  await expect(hero.getByText('Non-followers (est.)')).toBeVisible();
  await expect(hero.getByText('Followers (est.)', { exact: true })).toBeVisible();
  await expect(hero.getByText('Your usual', { exact: true })).toBeVisible();
  const name = await hero.getByRole('img', { name: /first hour/i }).getAttribute('aria-label');
  expect(name).toMatch(/non-followers/i);
  expect(name).toMatch(/followers/i);
  expect(name).toMatch(/usual/i);
});

test.describe('touch long-press', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
  test('lifting the finger after the hold keeps the gallery open and the style unchanged', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.tile').first()).toBeVisible();
    const before = await page.locator('html').getAttribute('data-surface');
    const spot = (await emptySpot(page))!;
    expect(spot).not.toBeNull();
    const fire = (type: string, x: number, y: number) =>
      page.evaluate(
        ([t, px, py]) => {
          const target = document.elementFromPoint(px as number, py as number)!;
          const init = { bubbles: true, cancelable: true, composed: true, clientX: px as number, clientY: py as number };
          if (t === 'click') target.dispatchEvent(new MouseEvent('click', init));
          else
            target.dispatchEvent(
              new PointerEvent(t as string, { ...init, pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0 }),
            );
        },
        [type, x, y] as const,
      );
    await fire('pointerdown', spot.x, spot.y);
    await page.waitForTimeout(600);
    const dialog = page.getByRole('dialog', { name: 'Surface style' });
    await expect(dialog).toBeVisible();
    // Lift over a gallery preview, then the click the browser synthesises there.
    const radio = (await page.getByRole('radio').nth(2).boundingBox())!;
    const px = radio.x + radio.width / 2;
    const py = radio.y + radio.height / 2;
    await fire('pointerup', px, py);
    await fire('click', px, py);
    await page.waitForTimeout(100);
    await expect(dialog).toBeVisible();
    expect(await page.locator('html').getAttribute('data-surface')).toBe(before);
    // The swallow is one-shot: a later real tap on a preview still applies it.
    await page.waitForTimeout(500);
    await page.getByRole('radio').nth(2).tap();
    await expect(dialog).toBeHidden();
  });
});

test('long-press on the "Show as table" summary does not open the gallery', async ({ page }) => {
  await openBreakoutPost(page);
  const summary = page.getByText('Show as table');
  await summary.scrollIntoViewIfNeeded();
  const box = (await summary.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(700);
  await page.mouse.up();
  await expect(page.getByRole('dialog', { name: 'Surface style' })).toHaveCount(0);
});

test('post detail labels the follower split as estimated', async ({ page }) => {
  await openBreakoutPost(page);
  const panel = page.getByRole('region', { name: 'Views chart' });
  await panel.getByRole('button', { name: '1h' }).click();
  await panel.getByText('Show as table').click();
  await expect(page.getByRole('columnheader', { name: 'Followers (est.)', exact: true })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'Non-followers (est.)' })).toBeVisible();
});

test('dark colour scheme gives the dark paper colour', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await expect(page.locator('.tile').first()).toBeVisible();
  const bg = await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
  expect(bg).toBe('rgb(11, 16, 27)');
  await page.emulateMedia({ colorScheme: 'light' });
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor)).toBe('rgb(245, 247, 250)');
});

test('a throwing localStorage still yields the depth surface and no page error', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new Error('storage blocked');
      },
    });
  });
  await page.goto('/');
  await expect(page.locator('.tile').first()).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-surface', 'depth');
  expect(errors).toEqual([]);
});

test('the vs-usual explanation is visible text, not hover-only', async ({ page }) => {
  await page.goto('/posts');
  const note = page.locator('#vs-usual-note');
  await expect(note).toBeVisible();
  await expect(note).toContainText('15 posts before it');
});

test.describe('at 390', () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test('the mobile row keeps the figure on the meta line so the title keeps its width', async ({ page }) => {
    await page.goto('/posts');
    const row = page.locator('main ul > li a').first();
    await expect(row).toBeVisible();
    const right = row.locator('div.sm\\:hidden.text-right');
    await expect(right).not.toContainText('vs usual');
    const meta = row.locator('div.sm\\:hidden.col-start-2');
    await expect(meta).toContainText('vs usual');
    const title = (await row.locator('.truncate').boundingBox())!;
    expect(title.width).toBeGreaterThan(190);
  });
});

test('an unknown route shows the styled not-found state with a link home', async ({ page }) => {
  await page.goto('/no/such/page');
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  await page.getByRole('link', { name: 'Back to Home' }).click();
  await expect(page.getByRole('heading', { name: /^Live|Latest post/ })).toBeVisible();
});

test('the hero number has one accessible name, not digit by digit', async ({ page }) => {
  await page.goto('/');
  const hero = page.locator('section[aria-labelledby="latest-heading"]');
  const num = hero.locator('.rolling-number');
  await expect(num).toBeVisible();
  const name = await num.getAttribute('aria-label');
  expect(name).toMatch(/\d/);
  expect(await num.evaluate((e) => e.textContent)).toBe(name);
  expect(await num.locator('[aria-hidden="true"]').count()).toBeGreaterThan(0);
});

test('the Refresh button keeps a visible edge on glass', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('gd-surface', 'glass'));
  await page.goto('/posts');
  const btn = page.getByRole('button', { name: 'Refresh' });
  await expect(btn).toBeVisible();
  const [border, line] = await btn.evaluate((e) => [
    getComputedStyle(e).borderTopColor,
    getComputedStyle(document.documentElement).getPropertyValue('--line'),
  ]);
  expect(border).not.toBe(line.trim());
  expect(border).not.toBe('rgba(0, 0, 0, 0)');
});

test('the gallery dims and blurs the page behind it', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.tile').first()).toBeVisible();
  const spot = (await emptySpot(page))!;
  await page.mouse.move(spot.x, spot.y);
  await page.mouse.down();
  await page.waitForTimeout(700);
  await page.mouse.up();
  await expect(page.getByRole('dialog', { name: 'Surface style' })).toBeVisible();
  await page.waitForTimeout(700);
  const m = await page.locator('main').evaluate((e) => ({ f: getComputedStyle(e).filter, o: Number(getComputedStyle(e).opacity) }));
  expect(m.f).toContain('blur');
  expect(m.o).toBeLessThan(0.4);
});
