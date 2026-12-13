import { expect, test, type Page } from '@playwright/test';
import { Touches, type Pt } from './helpers/touch';

/**
 * Back-swipe on post detail (phone, 390x844, real CDP touch). The post sits over the Posts list: it follows the
 * finger, the list underneath moves from -30% to 0 with a dim, and a commit does what "← Posts" does.
 * Edge zones are ours only in the home-screen app, so edge tests stub display-mode: standalone.
 */

const W = 390;
const rows = (page: Page) => page.locator('.swipe-page[data-i="1"] ul > li a[href^="/posts/"]');
const pageEl = (page: Page, i: number) => page.locator(`.swipe-page[data-i="${i}"]`);
/** The list-to-post view transition has finished (touches during it hit <html>). */
const vtDone = (page: Page) => expect(page.locator('html')).not.toHaveAttribute('data-vt', /.*/);
const path = (page: Page) => page.evaluate(() => location.pathname);
const histLen = (page: Page) => page.evaluate(() => history.length);

const standalone = (page: Page) =>
  page.addInitScript(() => {
    const orig = window.matchMedia.bind(window);
    window.matchMedia = (q: string) =>
      /display-mode:\s*standalone/.test(q)
        ? ({ ...orig('(min-width: 0px)'), matches: true, media: q } as MediaQueryList)
        : orig(q);
  });

const tx = (page: Page, sel: string) =>
  page.evaluate((s) => {
    const el = document.querySelector<HTMLElement>(s);
    return el ? new DOMMatrix(getComputedStyle(el).transform).m41 : NaN;
  }, sel);
const postX = (page: Page) => tx(page, '.swipe-post');
const trackX = (page: Page) => tx(page, '.swipe-track');
const dimOpacity = (page: Page) =>
  page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.swipe-dim')!).opacity));

/** Opens the first post of the list. Returns its path. */
async function openPost(page: Page, scrollY = 0, withChart = false): Promise<string> {
  await page.goto('/posts');
  await expect.poll(() => rows(page).count()).toBeGreaterThan(14);
  // The first screen's staggered entrance moves the rows: Playwright's tap then retries, and its forced
  // scroll-into-view can move the window, which the list would remember instead of scrollY.
  await expect(page.locator('.swipe-page[data-i="1"] ul.stagger[data-staggered]')).toHaveCount(1);
  if (scrollY) {
    await page.evaluate((y) => window.scrollTo(0, y), scrollY);
    await expect.poll(() => page.evaluate(() => Math.round(window.scrollY))).toBeGreaterThan(scrollY - 2);
  }
  let row = rows(page).nth(await rows(page).evaluateAll((els) => els.findIndex((e) => e.getBoundingClientRect().top > 120)));
  if (withChart) {
    // The newest post can be one the demo just simulated (earlier specs do): no data yet, so no chart to drag over.
    const done = ((await (await page.request.get('/api/posts')).json()) as { id: string; status: string }[]).find((p) => p.status === 'complete');
    row = page.locator(`.swipe-page[data-i="1"] ul > li a[href="/posts/${done!.id}"]`);
    await row.scrollIntoViewIfNeeded();
  }
  const href = (await row.getAttribute('href'))!;
  await row.tap();
  await expect(page).toHaveURL(new RegExp(`${href}$`));
  await expect(page.getByTestId('views-over-time')).toBeVisible();
  await vtDone(page);
  return href;
}

/** A point on the post's title: content, not a control, chart or scroller. */
const titlePoint = async (page: Page): Promise<Pt> => {
  const b = (await page.locator('.swipe-post h1').boundingBox())!;
  return { x: b.x + 40, y: b.y + b.height / 2 };
};

test.describe('back-swipe on a post (phone)', () => {
  test.use({ viewport: { width: W, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });

  test('edge swipe right commits to /posts at the remembered row', async ({ page }) => {
    await standalone(page);
    const href = await openPost(page, 600);
    const f = await Touches.on(page);
    await f.down({ x: 5, y: 400 });
    await f.drag({ x: 5 + 0.6 * W, y: 400 }, 40);
    expect(await postX(page)).toBeGreaterThan(150);
    await f.pause(150);
    await f.up();
    await expect(page).toHaveURL(/\/posts$/);
    const row = page.locator(`.swipe-page[data-i="1"] ul > li a[href="${href}"]`);
    await expect
      .poll(async () => {
        const b = await row.boundingBox();
        return !!b && b.y >= 0 && b.y + b.height <= 844;
      })
      .toBe(true);
    expect(Math.abs((await page.evaluate(() => window.scrollY)) - 600)).toBeLessThanOrEqual(2);
    await expect(pageEl(page, 1)).toHaveAttribute('data-active', '');
    await expect.poll(() => page.locator('.swipe-post').count()).toBe(0);
  });

  test('a touch on the content prepares nothing (a scroll is the usual touch there); an edge touch prepares at once', async ({ page }) => {
    await standalone(page);
    await openPost(page, 0);
    const f = await Touches.on(page);
    const wc = () => page.locator('.swipe-track').evaluate((t) => (t as HTMLElement).style.willChange);
    const listOpacity = () => page.locator('.swipe-track').evaluate((t) => (t as HTMLElement).style.opacity);
    const p = await titlePoint(page);
    await f.down(p);
    expect(await wc()).toBe('');
    expect(await listOpacity()).toBe('');
    await f.drag({ x: p.x, y: p.y - 50 }, 5);
    expect(await wc()).toBe('');
    await f.up();
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(200);
    const p2 = await titlePoint(page);
    await f.down(p2);
    expect(await wc()).toBe('');
    await f.drag({ x: p2.x + 250, y: p2.y }, 12);
    expect(await wc()).toBe('transform');
    await f.pause(150);
    await f.up();
    await expect.poll(() => path(page)).toBe('/posts');
    await openPost(page, 0);
    await f.down({ x: 5, y: 400 });
    expect(await wc()).toBe('transform');
    expect(await listOpacity()).toBe('1');
    await f.up();
    await expect.poll(wc).toBe('');
    expect(await listOpacity()).toBe('');
  });

  test('a route change while an edge touch is held on a post leaves the pages on screen', async ({ page }) => {
    await standalone(page);
    await openPost(page, 0);
    const f = await Touches.on(page);
    await f.down({ x: 5, y: 400 });
    await expect.poll(() => page.locator('.swipe-track').evaluate((t) => (t as HTMLElement).style.opacity)).toBe('1');
    await page.locator('.swipe-post a', { hasText: '← Posts' }).first().evaluate((a) => (a as HTMLElement).click());
    await expect.poll(() => path(page)).toBe('/posts');
    // The shell leaves the post at the router's commit, after the URL: lift only once it has, so the cleanup under test
    // is routeChanged's (a finger lifted earlier is cleared by unprepare instead).
    await expect(page.locator('.swipe-clip')).toHaveAttribute('data-mode', 'tabs');
    expect(await page.locator('.swipe-track').evaluate((t) => (t as HTMLElement).style.opacity)).toBe('');
    expect(await page.locator('.swipe-reveal').evaluate((t) => (t as HTMLElement).style.transform)).toBe('');
    await f.up();
    await page.waitForTimeout(300);
    expect(await page.locator('.swipe-reveal').evaluate((t) => (t as HTMLElement).style.transform)).toBe('');
    expect(await page.locator('.swipe-track').evaluate((t) => (t as HTMLElement).style.opacity)).toBe('');
    expect(Math.round(await pageEl(page, 1).evaluate((e) => e.getBoundingClientRect().left))).toBe(0);
  });

  // Leaving a post by any route change (a link, a pill tap, history back) while an edge touch is held: the target page is
  // on screen, nothing of the pre-paint is left, and the post layer is gone. ("← Posts" is the test above.)
  for (const how of ['brand link to Home', 'pill tap to Growth', 'history back'] as const) {
    test(`leaving a post by ${how} while an edge touch is held leaves the target page on screen`, async ({ page }) => {
      await standalone(page);
      await openPost(page, 0);
      const f = await Touches.on(page);
      await f.down({ x: 5, y: 400 });
      await expect.poll(() => page.locator('.swipe-track').evaluate((t) => (t as HTMLElement).style.opacity)).toBe('1');
      let target: number;
      if (how === 'brand link to Home') {
        await page.locator('header a[href="/"]').first().evaluate((a) => (a as HTMLElement).click());
        target = 0;
      } else if (how === 'pill tap to Growth') {
        await page.getByRole('navigation', { name: 'Primary' }).getByRole('link', { name: 'Growth', exact: true }).evaluate((a) => (a as HTMLElement).click());
        target = 2;
      } else {
        await page.evaluate(() => history.back());
        target = 1;
      }
      await expect.poll(() => path(page)).toBe(['/', '/posts', '/growth'][target]);
      // The shell leaves the post at the router's commit, after the URL: lift only once it has, so the cleanup under test
      // is routeChanged's (a finger lifted earlier is cleared by unprepare instead).
      await expect(page.locator('.swipe-clip')).toHaveAttribute('data-mode', 'tabs');
      expect(await page.locator('.swipe-track').evaluate((t) => (t as HTMLElement).style.opacity)).toBe('');
      expect(await page.locator('.swipe-reveal').evaluate((t) => (t as HTMLElement).style.transform)).toBe('');
      await f.up();
      await expect.poll(() => page.locator('.swipe-post').count()).toBe(0);
      await expect(pageEl(page, target)).toHaveAttribute('data-active', '');
      await page.waitForTimeout(300);
      expect(await page.locator('.swipe-reveal').evaluate((t) => (t as HTMLElement).style.transform)).toBe('');
      expect(await page.locator('.swipe-track').evaluate((t) => (t as HTMLElement).style.opacity)).toBe('');
      expect(Math.round(await pageEl(page, target).evaluate((e) => e.getBoundingClientRect().left))).toBe(0);
      expect(await pageEl(page, target).evaluate((e) => (e as HTMLElement).inert)).toBe(false);
    });
  }

  test('full-width swipe right from content commits', async ({ page }) => {
    await openPost(page);
    const f = await Touches.on(page);
    const p = await titlePoint(page);
    await f.down(p);
    await f.drag({ x: p.x + 0.6 * W, y: p.y }, 40);
    await f.pause(150);
    await f.up();
    await expect(page).toHaveURL(/\/posts$/);
    await expect(pageEl(page, 1)).toHaveAttribute('data-active', '');
  });

  test('short back drag cancels', async ({ page }) => {
    await standalone(page);
    const href = await openPost(page);
    const f = await Touches.on(page);
    await f.down({ x: 5, y: 400 });
    await f.drag({ x: 5 + 0.2 * W, y: 400 }, 30);
    expect(await postX(page)).toBeGreaterThan(40);
    await f.pause(150);
    await f.up();
    await expect.poll(async () => Math.abs(await postX(page)) < 0.6, { timeout: 5000 }).toBe(true);
    expect(await path(page)).toBe(href);
    await expect.poll(() => trackX(page)).toBeCloseTo(-W, 0);
    await expect.poll(() => page.evaluate(() => getComputedStyle(document.querySelector('.swipe-track')!).opacity)).toBe('0');
  });

  test('leftward drag on a post rubber-bands', async ({ page }) => {
    const href = await openPost(page);
    const f = await Touches.on(page);
    const p = await titlePoint(page);
    // Starting leftward is not ours: native scroll, the post stays put.
    await f.down(p);
    await f.drag({ x: p.x - 120, y: p.y }, 12);
    expect(await postX(page)).toBe(0);
    await f.up();
    // Right first (locks the back-swipe), then back past the start: the post is held and stretched, not dragged.
    await f.down(p);
    await f.drag({ x: p.x + 100, y: p.y }, 12);
    await f.drag({ x: p.x - 150, y: p.y }, 20);
    const x = await postX(page);
    expect(x).toBeLessThan(-20);
    expect(x).toBeGreaterThan(-120);
    // The strip revealed on the right is the page background: the list (and the Growth page parked beside it) is clipped away.
    const rev = await page.evaluate(() => document.querySelector('.swipe-reveal')!.getBoundingClientRect().right);
    expect(rev).toBeLessThanOrEqual(0.5);
    const g = await pageEl(page, 2).boundingBox();
    const clip = await page.evaluate(() => document.querySelector('.swipe-reveal')!.getBoundingClientRect().toJSON());
    expect(g!.x >= clip.right || g!.x + g!.width <= clip.left).toBe(true);
    await f.pause(150);
    await f.up();
    await expect.poll(async () => Math.abs(await postX(page)) < 0.6, { timeout: 5000 }).toBe(true);
    expect(await path(page)).toBe(href);
  });

  test('mid-swipe shows the list at -30% parallax with dim', async ({ page }) => {
    await openPost(page);
    const before = await page.evaluate(() => getComputedStyle(document.querySelector('.swipe-post')!).backgroundColor);
    const f = await Touches.on(page);
    const p = await titlePoint(page);
    await f.down(p);
    await f.drag({ x: p.x + 0.5 * W, y: p.y }, 30);
    await f.pause(100);
    const x = await postX(page);
    const prog = x / W;
    expect(prog).toBeGreaterThan(0.4);
    expect(prog).toBeLessThan(0.6);
    expect((await trackX(page)) + (await tx(page, '.swipe-reveal'))).toBeCloseTo(-W - 0.3 * W * (1 - prog), 0);
    expect(await dimOpacity(page)).toBeCloseTo(0.1 * (1 - prog), 2);
    // The list is on screen under the post, the other tabs are not.
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('.swipe-track')!).opacity)).toBe('1');
    const under = await pageEl(page, 1).boundingBox();
    expect(Math.round(under!.x)).toBe(Math.round(-0.3 * W * (1 - prog)));
    // The post is painted exactly as at rest (no opaque fill: the glass surface keeps its backdrop behind it); the list
    // is hidden behind it by a clip that ends at the post's left edge.
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('.swipe-post')!).backgroundColor)).toBe(before);
    const reveal = await page.evaluate(() => {
      const r = document.querySelector('.swipe-reveal')!.getBoundingClientRect();
      const post = document.querySelector('.swipe-post')!.getBoundingClientRect();
      return { right: r.right, postLeft: post.left };
    });
    expect(Math.abs(reveal.right - reveal.postLeft)).toBeLessThan(1);
    // Dim and shadow are their own layers moved by opacity only.
    const will = await page.evaluate(() => ({
      post: getComputedStyle(document.querySelector('.swipe-post')!).willChange,
      dim: getComputedStyle(document.querySelector('.swipe-dim')!).willChange,
      shadow: getComputedStyle(document.querySelector('.swipe-shadow')!).willChange,
      home: getComputedStyle(document.querySelector('.swipe-page[data-i="0"]')!).willChange,
      growth: getComputedStyle(document.querySelector('.swipe-page[data-i="2"]')!).willChange,
    }));
    expect(will).toEqual({ post: 'transform', dim: 'opacity', shadow: 'opacity', home: 'auto', growth: 'auto' });
    await f.up();
    await expect(page).toHaveURL(/\/posts$|\/posts\/[^/]+$/);
    await f.pause(600);
  });

  test('back-swipe history equals tapping ← Posts', async ({ page }) => {
    const href = await openPost(page);
    const l0 = await histLen(page);
    await page.getByRole('link', { name: '← Posts' }).tap();
    await expect(page).toHaveURL(/\/posts$/);
    const tapDelta = (await histLen(page)) - l0;
    await rows(page).first().waitFor();
    await page.locator(`.swipe-page[data-i="1"] ul > li a[href="${href}"]`).tap();
    await expect(page).toHaveURL(new RegExp(`${href}$`));
    await expect(page.getByTestId('views-over-time')).toBeVisible();
    await vtDone(page);
    const l1 = await histLen(page);
    const f = await Touches.on(page);
    const p = await titlePoint(page);
    await f.down(p);
    await f.drag({ x: p.x + 0.6 * W, y: p.y }, 30);
    await f.pause(150);
    await f.up();
    await expect(page).toHaveURL(/\/posts$/);
    expect((await histLen(page)) - l1).toBe(tapDelta);
    // The next Back is the post, as after the tap.
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`${href}$`));
    await expect(page.getByTestId('views-over-time')).toBeVisible();
  });

  test('cold deep link back-swipe shows the skeleton underlay then the list', async ({ page }) => {
    const first = await (await page.request.get('/api/posts')).json();
    const id = (first as { id: string }[])[0].id;
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    await page.route(/\/api\/posts$/, async (route) => {
      await held;
      await route.continue();
    });
    await page.goto(`/posts/${id}`);
    await expect(page.locator('.swipe-post')).toBeVisible();
    await vtDone(page);
    const f = await Touches.on(page);
    const p: Pt = { x: 150, y: 500 };
    await f.down(p);
    await f.drag({ x: p.x + 0.6 * W, y: p.y }, 30);
    await f.pause(100);
    // The list is not ready: its skeleton is what shows underneath.
    await expect(pageEl(page, 1).getByRole('status')).toBeVisible();
    await f.pause(100);
    await f.up();
    // The route waits for the list like a tap on "← Posts" would; meanwhile the skeleton is what is left on screen.
    await page.waitForTimeout(700);
    await expect(pageEl(page, 1).getByRole('status')).toBeVisible();
    release();
    await expect(page).toHaveURL(/\/posts$/);
    await expect(pageEl(page, 1)).toHaveAttribute('data-active', '');
    await expect.poll(() => rows(page).count()).toBeGreaterThan(14);
    await expect(pageEl(page, 1).getByRole('status')).toHaveCount(0);
  });

  for (const mode of ['standalone', 'safari'] as const) {
    test(`edge drag over the chart on a post: ${mode === 'standalone' ? 'goes back and does not scrub' : 'scrubs (Safari keeps the edge)'}`, async ({ page }) => {
      if (mode === 'standalone') await standalone(page);
      await openPost(page, 0, true);
      const chart = page.getByTestId('views-over-time').locator('[data-swipe-ignore]').first();
      await expect(chart).toBeVisible();
      // On phones the chart card sits inside the page padding; widen it so its plot reaches the screen edge.
      await page.addStyleTag({ content: '.swipe-post [data-swipe-ignore] { margin-left: -30px; }' });
      await page.waitForTimeout(500);
      await chart.scrollIntoViewIfNeeded();
      const b = (await chart.boundingBox())!;
      expect(b.x).toBeLessThan(19);
      const knob = page.locator('.swipe-post [data-knob]').first();
      const f = await Touches.on(page);
      const p = { x: 18, y: b.y + b.height / 2 };
      await f.down(p);
      await f.drag({ x: p.x + 120, y: p.y }, 15);
      if (mode === 'standalone') {
        expect(await postX(page)).toBeGreaterThan(60);
        await expect(knob).toHaveCount(0);
        await f.drag({ x: p.x + 230, y: p.y }, 10);
        await expect(knob).toHaveCount(0);
        await f.pause(150);
        await f.up();
        await expect(page).toHaveURL(/\/posts$/);
      } else {
        await expect(knob).toBeVisible();
        expect(await postX(page)).toBe(0);
        await f.up();
        expect(await path(page)).toMatch(/^\/posts\/[^/]+$/);
      }
    });
  }

  test('standalone left-edge touchstart is default-prevented; Safari tab is not', async ({ page }) => {
    const probe = async () => {
      await page.evaluate(() => {
        const w = window as unknown as { __ts: boolean[] };
        w.__ts = [];
        window.addEventListener('touchstart', (e) => w.__ts.push(e.defaultPrevented), { passive: true });
      });
      const f = await Touches.on(page);
      await f.down({ x: 5, y: 600 });
      await f.up();
      await f.down({ x: 200, y: 600 });
      await f.up();
      return page.evaluate(() => (window as unknown as { __ts: boolean[] }).__ts);
    };
    await standalone(page);
    await openPost(page);
    expect(await probe()).toEqual([true, false]);
    // A Safari tab: same page, display-mode not standalone.
    const tab = await page.context().newPage();
    await tab.goto('/posts');
    await expect.poll(() => tab.locator('.swipe-page[data-i="1"] ul > li a[href^="/posts/"]').count()).toBeGreaterThan(14);
    await tab.locator('.swipe-page[data-i="1"] ul > li a[href^="/posts/"]').first().tap();
    await expect(tab.getByTestId('views-over-time')).toBeVisible();
    await tab.evaluate(() => {
      const w = window as unknown as { __ts: boolean[] };
      w.__ts = [];
      window.addEventListener('touchstart', (e) => w.__ts.push(e.defaultPrevented), { passive: true });
    });
    const t2 = await Touches.on(tab);
    await t2.down({ x: 5, y: 600 });
    await t2.up();
    expect(await tab.evaluate(() => (window as unknown as { __ts: boolean[] }).__ts)).toEqual([false]);
    await tab.close();
  });

  test('reduced motion settles without overshoot', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openPost(page);
    const f = await Touches.on(page);
    const p = await titlePoint(page);
    await f.down(p);
    await f.drag({ x: p.x + 160, y: p.y }, 20);
    // A fast leftward flick on release: with ζ 0.85 the spring would cross zero; with reduced motion it must not.
    await f.drag({ x: p.x + 100, y: p.y }, 3);
    expect(await postX(page)).toBeGreaterThan(80);
    await page.evaluate(() => {
      const w = window as unknown as { __min: number; __stop: boolean };
      w.__min = Infinity;
      w.__stop = false;
      const tick = () => {
        const el = document.querySelector<HTMLElement>('.swipe-post');
        if (el) w.__min = Math.min(w.__min, new DOMMatrix(getComputedStyle(el).transform).m41);
        if (!w.__stop) requestAnimationFrame(tick);
      };
      tick();
    });
    await f.up();
    await expect.poll(async () => Math.abs(await postX(page)) < 0.6, { timeout: 5000 }).toBe(true);
    await page.evaluate(() => ((window as unknown as { __stop: boolean }).__stop = true));
    expect(await page.evaluate(() => (window as unknown as { __min: number }).__min)).toBeGreaterThanOrEqual(-0.5);
  });

  test('the queue stays paused through a back slide and 300 ms after it', async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { __q: [number, boolean, boolean][] };
      w.__q = [];
      const tick = (t: number) => {
        const q = (window as unknown as { __queue?: { paused: boolean } }).__queue;
        const post = document.querySelector<HTMLElement>('.swipe-post');
        if (q) w.__q.push([t, q.paused, !!post && post.style.transform.includes('translate3d')]);
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await page.goto('/posts?swipe-test=1');
    await expect.poll(() => rows(page).count()).toBeGreaterThan(14);
    await rows(page).first().tap();
    await expect(page.getByTestId('views-over-time')).toBeVisible();
    await page.waitForTimeout(600);
    const f = await Touches.on(page);
    const p = await titlePoint(page);
    await f.down(p);
    await f.drag({ x: p.x + 80, y: p.y }, 8);
    await f.pause(120); // a slow release: springs back
    const up = await page.evaluate(() => performance.now());
    await f.up();
    await page.waitForTimeout(1200);
    const q = await page.evaluate(() => (window as unknown as { __q: [number, boolean, boolean][] }).__q);
    const after = q.filter(([t]) => t >= up);
    const rest = after.find(([, , moving], i) => !moving && after.slice(i).every(([, , m]) => !m))![0];
    const slide = after.filter(([t]) => t < rest);
    expect(slide.length).toBeGreaterThan(5);
    expect(slide.every(([, paused]) => paused)).toBe(true);
    const held = after.filter(([t]) => t >= rest && t < rest + 285);
    expect(held.length).toBeGreaterThan(10);
    expect(held.every(([, paused]) => paused)).toBe(true);
    expect(after.some(([t, paused]) => t > rest + 300 && !paused)).toBe(true);
  });
});
