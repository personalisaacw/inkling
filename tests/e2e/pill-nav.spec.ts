import { expect, test, type Page } from '@playwright/test';

const nav = (page: Page) => page.getByRole('navigation', { name: 'Primary' });

test.describe('keep', () => {
  test('Primary nav has Home and Posts links with real hrefs', async ({ page }) => {
    await page.goto('/');
    const n = nav(page);
    await expect(n.getByRole('link', { name: 'Home', exact: true })).toHaveAttribute('href', '/');
    await expect(n.getByRole('link', { name: 'Posts', exact: true })).toHaveAttribute('href', '/posts');
  });

  test('Home is active only on /, Posts on /posts and /posts/$id', async ({ page }) => {
    const home = nav(page).getByRole('link', { name: 'Home', exact: true });
    const posts = nav(page).getByRole('link', { name: 'Posts', exact: true });

    await page.goto('/');
    await expect(home).toHaveAttribute('data-status', 'active');
    await expect(posts).not.toHaveAttribute('data-status', 'active');

    await page.goto('/posts');
    await expect(posts).toHaveAttribute('data-status', 'active');
    await expect(home).not.toHaveAttribute('data-status', 'active');

    await page.locator('main a[href^="/posts/"]').first().click();
    await page.waitForURL(/\/posts\/[^/]+$/);
    await expect(posts).toHaveAttribute('data-status', 'active');
    await expect(home).not.toHaveAttribute('data-status', 'active');
  });

  for (const [label, width, height] of [['390', 390, 844], ['1440', 1440, 900]] as const) {
    test(`nav links are at least 44px tall at ${label}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto('/');
      for (const name of ['Home', 'Posts']) {
        const box = await nav(page).getByRole('link', { name, exact: true }).boundingBox();
        expect(box!.height).toBeGreaterThanOrEqual(44);
      }
    });
  }

  test('holding a nav link does not open the style gallery', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    const box = await nav(page).getByRole('link', { name: 'Home', exact: true }).boundingBox();
    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(700);
    await page.mouse.up();
    await expect(page.locator('.page-root')).not.toHaveAttribute('data-gallery', 'open');
  });

  test('style hint sits above the nav on phones', async ({ page }) => {
    await page.addInitScript(() => localStorage.removeItem('gd-surface-hint'));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    const hint = page.getByRole('status').filter({ hasText: 'press and hold' });
    await expect(hint).toBeVisible();
    const h = await hint.boundingBox();
    const n = await nav(page).boundingBox();
    expect(h!.y + h!.height).toBeLessThanOrEqual(n!.y);
  });
});

test.describe('pill', () => {
  for (const style of ['depth', 'glass', 'spotlight']) {
    test(`glass in every surface style: ${style}`, async ({ page }) => {
      await page.addInitScript((v) => localStorage.setItem('gd-surface', v), style);
      await page.goto('/');
      const bf = await page.locator('.pill-glass').evaluate((el) => getComputedStyle(el).backdropFilter);
      expect(bf).toContain('blur(7px)');
    });
  }

  test('solid under more contrast', async ({ page }) => {
    await page.emulateMedia({ contrast: 'more' });
    await page.goto('/');
    const bf = await page.locator('.pill-glass').evaluate((el) => getComputedStyle(el).backdropFilter);
    expect(bf).toBe('none');
  });

  async function bubbleOverPosts(page: Page) {
    const b = await page.locator('.pill-bubble').boundingBox();
    const l = await nav(page).getByRole('link', { name: 'Posts', exact: true }).boundingBox();
    const overlap = Math.min(b!.x + b!.width, l!.x + l!.width) - Math.max(b!.x, l!.x);
    expect(overlap / l!.width).toBeGreaterThanOrEqual(0.9);
  }

  test('bubble sits under the active tab', async ({ page }) => {
    await page.goto('/posts');
    await page.waitForTimeout(600);
    await bubbleOverPosts(page);
    await page.locator('main a[href^="/posts/"]').first().click();
    await page.waitForURL(/\/posts\/[^/]+$/);
    await page.waitForTimeout(600);
    await bubbleOverPosts(page);
  });

  test('bubble re-measures across 640px', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/posts');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(500);
    await bubbleOverPosts(page);
  });
});

test.describe('hold and slide', () => {
  test.use({ viewport: { width: 390, height: 844 } });
  const link = (page: Page, name: string) => nav(page).getByRole('link', { name, exact: true });
  const centre = async (page: Page, name: string) => {
    const b = (await link(page, name).boundingBox())!;
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  };

  test('hold and slide from Home to Posts navigates', async ({ page }) => {
    await page.goto('/');
    const home = await centre(page, 'Home');
    const posts = await centre(page, 'Posts');
    await page.mouse.move(home.x, home.y);
    await page.mouse.down();
    await page.waitForTimeout(250);
    await expect(page.locator('.pill-glass')).toHaveAttribute('data-lifted', '');
    await page.mouse.move(posts.x, posts.y, { steps: 6 });
    await page.mouse.up();
    await expect(page).toHaveURL(/\/posts$/);
    await expect(link(page, 'Posts')).toHaveAttribute('data-status', 'active');
  });

  test('pointercancel keeps the route', async ({ page }) => {
    await page.goto('/');
    const home = await centre(page, 'Home');
    const posts = await centre(page, 'Posts');
    await page.mouse.move(home.x, home.y);
    await page.mouse.down();
    await page.waitForTimeout(250);
    await page.mouse.move((home.x + posts.x) / 2, home.y, { steps: 3 });
    await page.locator('.pill-glass').dispatchEvent('pointercancel', { pointerId: 1, pointerType: 'mouse', isPrimary: true });
    await expect(page).toHaveURL(/\/$/);
    await expect(page.locator('.pill-glass')).not.toHaveAttribute('data-lifted', /.*/);
    await page.mouse.up();
  });

  test('hold and release on the same tab does nothing', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => ((window as unknown as { __mark: number }).__mark = 1));
    const home = await centre(page, 'Home');
    await page.mouse.move(home.x, home.y);
    await page.mouse.down();
    await page.waitForTimeout(250);
    await page.mouse.up();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.locator('.page-root')).not.toHaveAttribute('data-gallery', 'open');
    expect(await page.evaluate(() => (window as unknown as { __mark: number }).__mark)).toBe(1);
  });

  test('modified click opens a new tab', async ({ page, context }) => {
    await page.goto('/');
    const [popup] = await Promise.all([
      context.waitForEvent('page'),
      link(page, 'Posts').click({ modifiers: ['ControlOrMeta'] }),
    ]);
    await popup.waitForLoadState();
    expect(popup.url()).toMatch(/\/posts$/);
    expect(page.url()).toMatch(/\/$/);
  });

  test('native link drag cannot cancel the gesture', async ({ page }) => {
    await page.goto('/');
    await expect(link(page, 'Home')).toHaveAttribute('draggable', 'false');
    await expect(link(page, 'Posts')).toHaveAttribute('draggable', 'false');
  });

  test('bubble does not spring back toward Home after release', async ({ page }) => {
    await page.goto('/');
    const home = await centre(page, 'Home');
    const posts = await centre(page, 'Posts');
    await page.mouse.move(home.x, home.y);
    await page.mouse.down();
    await page.waitForTimeout(250);
    await page.mouse.move(posts.x, posts.y, { steps: 6 });
    const left = async () => (await page.locator('.pill-bubble').boundingBox())!.x;
    const atRelease = await left();
    await page.mouse.up();
    await page.waitForTimeout(100);
    expect(await left()).toBeGreaterThanOrEqual(atRelease - 1);
  });
});

test.describe('shrink on scroll', () => {
  const scrollBy = async (page: Page, dy: number, times: number) => {
    for (let i = 0; i < times; i++) {
      await page.evaluate((d) => window.scrollBy(0, d), dy);
      await page.waitForTimeout(40);
    }
  };
  const shrink = async (page: Page) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/posts');
    await expect(page.locator('main a[href^="/posts/"]').first()).toBeVisible();
    await scrollBy(page, 60, 6);
    await expect(nav(page)).toHaveAttribute('data-shrunk', '');
  };

  test('shrinks on scroll down and restores on scroll up', async ({ page }) => {
    await shrink(page);
    await expect.poll(() => page.locator('.pill-label').first().evaluate((el) => getComputedStyle(el).opacity)).toBe('0');
    for (const l of await page.locator('.pill-label').all()) {
      expect(await l.evaluate((el) => getComputedStyle(el).opacity)).toBe('0');
    }
    await page.waitForTimeout(400);
    for (const name of ['Home', 'Posts']) {
      const box = await nav(page).getByRole('link', { name, exact: true }).boundingBox();
      expect(box!.height).toBeGreaterThanOrEqual(44);
      expect(box!.width).toBeGreaterThanOrEqual(44);
    }
    await scrollBy(page, -60, 2);
    await expect(nav(page)).not.toHaveAttribute('data-shrunk');
  });

  test('focus expands a shrunk pill', async ({ page }) => {
    await shrink(page);
    await nav(page).getByRole('link', { name: 'Home', exact: true }).focus();
    await expect(nav(page)).not.toHaveAttribute('data-shrunk');
  });

  test('widening past 640px un-shrinks', async ({ page }) => {
    await shrink(page);
    await page.setViewportSize({ width: 800, height: 844 });
    await expect(nav(page)).not.toHaveAttribute('data-shrunk');
  });

  test('never shrinks on desktop', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/posts');
    await expect(page.locator('main a[href^="/posts/"]').first()).toBeVisible();
    await scrollBy(page, 100, 6);
    await expect(nav(page)).not.toHaveAttribute('data-shrunk');
  });
});

test.describe('scroll edge and desktop header', () => {
  test('edge fade only at the pill edge', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/posts');
    const edge = page.locator('.scroll-edge');
    const m = await edge.boundingBox();
    expect(Math.round(m!.y + m!.height)).toBe(844);
    expect(m!.height).toBeLessThanOrEqual(110 + 50);
    expect(await edge.evaluate((el) => getComputedStyle(el).pointerEvents)).toBe('none');
    await page.setViewportSize({ width: 1440, height: 900 });
    const d = await edge.boundingBox();
    expect(d!.y).toBe(0);
    expect(d!.height).toBe(96);
  });

  test('desktop header stays crisp and sticky', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/posts');
    await expect(page.locator('main a[href^="/posts/"]').first()).toBeVisible();
    await page.mouse.wheel(0, 600);
    await page.waitForTimeout(300);
    const header = page.locator('.controls-header');
    expect((await header.boundingBox())!.y).toBe(0);
    expect(await header.evaluate((el) => getComputedStyle(el).borderBottomWidth)).toBe('0px');
    const hit = await page.evaluate(() => {
      const a = document.querySelector('.controls-header a')!.getBoundingClientRect();
      const el = document.elementFromPoint(a.x + a.width / 2, a.y + a.height / 2)!;
      return { edge: !!el.closest('.scroll-edge'), link: !!el.closest('.controls-header a') };
    });
    expect(hit).toEqual({ edge: false, link: true });
  });

  for (const style of ['depth', 'glass']) {
    test(`header row sits on near-opaque paper over scrolled content: ${style}`, async ({ page }) => {
      await page.addInitScript((v) => localStorage.setItem('gd-surface', v), style);
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto('/posts');
      await page.locator('main a[href^="/posts/"]').first().click();
      await page.waitForURL(/\/posts\/[^/]+$/);
      await page.waitForTimeout(800);
      await page.mouse.wheel(0, 600);
      await page.waitForTimeout(400);
      await page.addStyleTag({ content: '.controls-header > * { visibility: hidden !important; }' });
      const paper = await page.evaluate(() => {
        const p = document.createElement('div');
        p.style.background = 'var(--paper)';
        document.body.appendChild(p);
        const c = getComputedStyle(p).backgroundColor;
        p.remove();
        return c;
      });
      const png = await page.screenshot({ clip: { x: 170, y: 20, width: 90, height: 30 } });
      const maxDist = await page.evaluate(
        async ({ b64, bg }) => {
          const img = new Image();
          img.src = 'data:image/png;base64,' + b64;
          await img.decode();
          const cv = document.createElement('canvas');
          cv.width = img.width; cv.height = img.height;
          const ctx = cv.getContext('2d')!;
          ctx.fillStyle = bg; ctx.fillRect(0, 0, 1, 1);
          const want = ctx.getImageData(0, 0, 1, 1).data;
          ctx.clearRect(0, 0, 1, 1);
          ctx.drawImage(img, 0, 0);
          const d = ctx.getImageData(0, 0, cv.width, cv.height).data;
          let max = 0;
          for (let i = 0; i < d.length; i += 4) {
            max = Math.max(max, Math.abs(d[i] - want[0]), Math.abs(d[i + 1] - want[1]), Math.abs(d[i + 2] - want[2]));
          }
          return max;
        },
        { b64: png.toString('base64'), bg: paper },
      );
      expect(maxDist).toBeLessThanOrEqual(24);
    });
  }

  test('no glass band behind the desktop pill in glass style', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('gd-surface', 'glass'));
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/posts');
    const r = await page.locator('.controls-header').evaluate((el) => {
      const s = getComputedStyle(el, '::before');
      return { content: s.content, bf: s.backdropFilter };
    });
    expect(r.content === 'none' || r.bf === 'none').toBe(true);
  });

  test('phone header unchanged', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/posts');
    expect(await page.locator('.controls-header').evaluate((el) => getComputedStyle(el).borderBottomWidth)).toBe('1px');
  });
});

test.describe('keyboard order and fix round', () => {
  test('Home gets focus within 3 Tabs and Enter on Posts navigates', async ({ page }) => {
    await page.goto('/');
    const home = nav(page).getByRole('link', { name: 'Home', exact: true });
    for (let i = 0; i < 3; i++) {
      await page.keyboard.press('Tab');
      if (await home.evaluate((el) => el === document.activeElement)) break;
    }
    await expect(home).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(nav(page).getByRole('link', { name: 'Posts', exact: true })).toBeFocused();
    await page.keyboard.press('Enter');
    await page.waitForURL(/\/posts$/);
  });

  test('middle-click on Posts opens a new page and keeps the route', async ({ page, context }) => {
    await page.goto('/');
    const opened = context.waitForEvent('page');
    await nav(page).getByRole('link', { name: 'Posts', exact: true }).click({ button: 'middle' });
    await opened;
    expect(new URL(page.url()).pathname).toBe('/');
  });

  test('active bubble has a ring under more contrast', async ({ page }) => {
    await page.emulateMedia({ contrast: 'more' });
    await page.goto('/');
    const shadow = await page.locator('.pill-bubble').evaluate((el) => getComputedStyle(el).boxShadow);
    expect(shadow).not.toBe('none');
    expect(shadow).toContain('inset');
  });
});
