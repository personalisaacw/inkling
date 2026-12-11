import { expect, test, type Page } from '@playwright/test';

const nav = (page: Page) => page.getByRole('navigation', { name: 'Primary' });

test.describe('keep', () => {
  test('Primary nav has Home and Posts links with real hrefs', async ({ page }) => {
    await page.goto('/');
    const n = nav(page);
    await expect(n.getByRole('link', { name: 'Home', exact: true })).toHaveAttribute('href', '/');
    await expect(n.getByRole('link', { name: 'Posts', exact: true })).toHaveAttribute('href', '/posts');
  });

  test('Growth link has href /growth and becomes current after a click', async ({ page }) => {
    await page.goto('/');
    const growth = nav(page).getByRole('link', { name: 'Growth', exact: true });
    await expect(growth).toHaveAttribute('href', '/growth');
    await growth.click();
    await page.waitForURL(/\/growth$/);
    await expect(growth).toHaveAttribute('aria-current', 'page');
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
      for (const name of ['Home', 'Posts', 'Growth']) {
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

  test('hold and slide from Home to Growth navigates', async ({ page }) => {
    await page.goto('/');
    const home = await centre(page, 'Home');
    const growth = await centre(page, 'Growth');
    await page.mouse.move(home.x, home.y);
    await page.mouse.down();
    await page.waitForTimeout(250);
    await page.mouse.move(growth.x, growth.y, { steps: 8 });
    await page.mouse.up();
    await expect(page).toHaveURL(/\/growth$/);
    await expect(link(page, 'Growth')).toHaveAttribute('data-status', 'active');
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

test.describe('three tabs at 320px', () => {
  const boxes = async (page: Page) => {
    const out = [];
    for (const name of ['Home', 'Posts', 'Growth']) out.push((await nav(page).getByRole('link', { name, exact: true }).boundingBox())!);
    return out;
  };
  const check = async (page: Page) => {
    const bs = await boxes(page);
    for (const b of bs) {
      expect(b.width).toBeGreaterThanOrEqual(44);
      expect(b.height).toBeGreaterThanOrEqual(44);
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width).toBeLessThanOrEqual(320);
    }
    for (let i = 1; i < bs.length; i++) expect(bs[i].x).toBeGreaterThanOrEqual(bs[i - 1].x + bs[i - 1].width - 0.5);
  };

  test('all three tabs fit, normal and shrunk', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto('/posts');
    await expect(page.locator('main a[href^="/posts/"]').first()).toBeVisible();
    await check(page);
    for (let i = 0; i < 6; i++) {
      await page.evaluate(() => window.scrollBy(0, 60));
      await page.waitForTimeout(40);
    }
    await expect(nav(page)).toHaveAttribute('data-shrunk', '');
    await page.waitForTimeout(400);
    await check(page);
  });

  test('all three tabs fit on Growth, with Growth active', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto('/growth');
    await expect(page.getByRole('heading', { name: 'Growth' })).toBeVisible();
    await expect(nav(page).getByRole('link', { name: 'Growth', exact: true })).toHaveAttribute('aria-current', 'page');
    await check(page);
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
    for (const name of ['Home', 'Posts', 'Growth']) {
      const box = await nav(page).getByRole('link', { name, exact: true }).boundingBox();
      expect(box!.height).toBeGreaterThanOrEqual(44);
      expect(box!.width).toBeGreaterThanOrEqual(44);
    }
    await scrollBy(page, -60, 2);
    await expect(nav(page)).not.toHaveAttribute('data-shrunk');
  });

  // Safari resolves a percentage translate against the pre-transition width, so the pill drifted off-centre while
  // it resized. Sample the centre on every frame across both transitions.
  const sampleCentres = async (page: Page, dy: number, times: number) => {
    await page.evaluate(() => {
      const w = window as unknown as { __centres: number[]; __stop: boolean };
      w.__centres = [];
      w.__stop = false;
      const tick = () => {
        const r = document.querySelector('.pill-nav')!.getBoundingClientRect();
        w.__centres.push(r.left + r.width / 2);
        if (!w.__stop) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await scrollBy(page, dy, times);
    await page.waitForTimeout(500);
    return page.evaluate(() => {
      const w = window as unknown as { __centres: number[]; __stop: boolean };
      w.__stop = true;
      return { centres: w.__centres, mid: document.documentElement.clientWidth / 2 };
    });
  };

  test('pill stays centred on every frame while it shrinks', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/posts');
    await expect(page.locator('main a[href^="/posts/"]').first()).toBeVisible();
    const { centres, mid } = await sampleCentres(page, 60, 6);
    await expect(nav(page)).toHaveAttribute('data-shrunk', '');
    expect(centres.length).toBeGreaterThan(10);
    for (const c of centres) expect(Math.abs(c - mid)).toBeLessThanOrEqual(1);
  });

  test('pill stays centred on every frame while it grows back', async ({ page }) => {
    await shrink(page);
    await page.waitForTimeout(400);
    const { centres, mid } = await sampleCentres(page, -60, 2);
    await expect(nav(page)).not.toHaveAttribute('data-shrunk');
    expect(centres.length).toBeGreaterThan(10);
    for (const c of centres) expect(Math.abs(c - mid)).toBeLessThanOrEqual(1);
  });

  test('the pill box does not swallow taps beside it', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/posts');
    await expect(page.locator('main a[href^="/posts/"]').first()).toBeVisible();
    const insideNav = await page.evaluate(() => {
      const r = document.querySelector('.pill-nav')!.getBoundingClientRect();
      const el = document.elementFromPoint(r.left - 20, r.top + r.height / 2);
      return !!el?.closest('.pill-nav');
    });
    expect(insideNav).toBe(false);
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
  test('the first Tab focuses Home and Enter on Posts navigates', async ({ page }) => {
    await page.goto('/');
    const home = nav(page).getByRole('link', { name: 'Home', exact: true });
    await page.keyboard.press('Tab');
    await expect(home).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(nav(page).getByRole('link', { name: 'Posts', exact: true })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(nav(page).getByRole('link', { name: 'Growth', exact: true })).toBeFocused();
    await page.keyboard.press('Shift+Tab');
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
    const ring = await page.evaluate(() => {
      const probe = document.createElement('i');
      probe.style.color = 'var(--color-ink-2)';
      document.body.appendChild(probe);
      const ink2 = getComputedStyle(probe).color;
      probe.remove();
      const bubble = document.querySelector('.pill-bubble')!;
      const rest = getComputedStyle(bubble).boxShadow;
      document.querySelector('.pill-glass')!.setAttribute('data-lifted', '');
      const lifted = getComputedStyle(bubble, '::after').boxShadow;
      return { ink2, rest, lifted };
    });
    expect(ring.rest).toContain('1.5px');
    expect(ring.rest).toContain(ring.ink2);
    expect(ring.lifted).toContain('1.5px');
    expect(ring.lifted).toContain(ring.ink2);
  });
});

test.describe('glass blur at rest', () => {
  test('backdrop blur works: stripes under the pill are smoothed, and no ancestor breaks the backdrop', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await expect(nav(page)).toBeVisible();
    await page.evaluate(() => {
      const d = document.createElement('div');
      d.id = 'blur-stripes';
      d.style.cssText =
        'position:fixed;left:200px;top:0;width:1040px;height:90px;z-index:39;pointer-events:none;background:repeating-linear-gradient(90deg,#000 0 2px,#ffe600 2px 4px)';
      document.body.appendChild(d);
    });
    await page.mouse.move(5, 500);
    await page.waitForTimeout(500);
    const box = (await page.locator('.pill-glass').boundingBox())!;
    const inside = { x: box.x + 4, y: box.y + 4, width: box.width - 8, height: box.height - 8 };
    const outside = { ...inside, x: box.x - box.width - 10 };
    const spread = async (clip: typeof inside) => {
      const b64 = (await page.screenshot({ clip })).toString('base64');
      return page.evaluate(async (data) => {
        const img = new Image();
        img.src = `data:image/png;base64,${data}`;
        await img.decode();
        const c = document.createElement('canvas');
        c.width = img.width;
        c.height = img.height;
        const g = c.getContext('2d')!;
        g.drawImage(img, 0, 0);
        const px = g.getImageData(0, 0, c.width, c.height).data;
        const lum: number[] = [];
        for (let i = 0; i < px.length; i += 4) lum.push(0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]);
        const mean = lum.reduce((a, b) => a + b, 0) / lum.length;
        return Math.sqrt(lum.reduce((a, b) => a + (b - mean) ** 2, 0) / lum.length);
      }, b64);
    };
    const sdOutside = await spread(outside);
    const sdInside = await spread(inside);
    expect(sdOutside).toBeGreaterThan(60);
    expect(sdInside).toBeLessThan(sdOutside * 0.4);

    const bad = await page.evaluate(() => {
      const out: string[] = [];
      for (let el = document.querySelector('.pill-glass')!.parentElement; el && el !== document.documentElement; el = el.parentElement) {
        const s = getComputedStyle(el);
        const tag = `${el.tagName}.${el.className}`;
        if (s.viewTransitionName !== 'none') out.push(`${tag} view-transition-name ${s.viewTransitionName}`);
        if (s.opacity !== '1') out.push(`${tag} opacity ${s.opacity}`);
        if (s.filter !== 'none') out.push(`${tag} filter`);
        if (s.transform !== 'none') out.push(`${tag} transform`);
        if (s.maskImage !== 'none') out.push(`${tag} mask`);
        if (s.backdropFilter !== 'none') out.push(`${tag} backdrop-filter`);
      }
      return out;
    });
    expect(bad).toEqual([]);

    await page.screenshot({
      path: 'docs/superpowers/specs/assets/2026-12-09-floating-pill-nav/after/final-blur-stripes.png',
      clip: { x: 360, y: 0, width: 720, height: 100 },
    });
  });
});
