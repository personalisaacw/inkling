import { expect, test, type Page } from '@playwright/test';
import { Touches, type Pt } from './helpers/touch';

/**
 * Tab pager gestures (phone, 390x844, real CDP touch). Pages at rest: Home 0, Posts -390, Growth -780.
 * Edge zones are ours only in the home-screen app, so edge tests pretend to be standalone.
 */

const W = 390;
const nav = (page: Page) => page.getByRole('navigation', { name: 'Primary' });
const tab = (page: Page, name: string) => nav(page).getByRole('link', { name, exact: true });
const pageEl = (page: Page, i: number) => page.locator(`.swipe-page[data-i="${i}"]`);

const standalone = (page: Page) =>
  page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { get: () => true }));

/** Opens the path with all three pages ready. */
async function ready(page: Page, path: string) {
  await page.goto(path);
  await expect(pageEl(page, 0)).toBeAttached();
  // Warm means the chart is mounted, not just the skeleton's heading.
  await expect(pageEl(page, 2).getByRole('group', { name: /Chart values/ })).toBeAttached({ timeout: 15_000 });
  await expect(page.locator('.swipe-track')).toBeAttached();
  await page.waitForTimeout(400);
}

/** The track's current x in px (0 when untransformed), and whether it is at rest on a tab. */
const trackX = (page: Page) =>
  page.evaluate(() => {
    const t = document.querySelector<HTMLElement>('.swipe-track')!;
    return new DOMMatrix(getComputedStyle(t).transform).m41;
  });
const atRest = (page: Page, i: number) =>
  expect.poll(async () => Math.abs((await trackX(page)) + i * W) < 0.6, { timeout: 5000 }).toBe(true);
const path = (page: Page) => page.evaluate(() => location.pathname);
/** A y on the left edge strip that is not on a control. */
const safeEdgeY = (page: Page) => page.evaluate(() => { for (let y = 300; y < 760; y += 10) { const el = document.elementFromPoint(5, y); if (el && !el.closest('button, a, input, .pill-nav')) return y; } return 400; });
const histLen = (page: Page) => page.evaluate(() => history.length);

/** A point on the active page that is content (not a control, chart, scroller or the pill), found by looking. */
const body = (page: Page): Promise<Pt> =>
  page.evaluate(() => {
    const active = document.querySelector('.swipe-page[data-active]')!;
    const bad = 'button, input, textarea, select, svg, canvas, [role=group], [data-swipe-ignore], [data-swipe-seg], .pill-nav';
    const ok = (x: number, y: number) => {
      const el = document.elementFromPoint(x, y);
      if (!el || !active.contains(el) || el.closest(bad)) return false;
      for (let e: Element | null = el; e && e !== document.body; e = e.parentElement) {
        if (e.scrollWidth > e.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(e).overflowX)) return false;
      }
      return true;
    };
    for (let y = 240; y < 700; y += 20) {
      for (let x = 60; x < 340; x += 20) if (ok(x, y)) return { x, y };
    }
    throw new Error('no body point');
  });

const chartBox = async (page: Page) => {
  const b = (await pageEl(page, 2).getByRole('group', { name: /Chart values/ }).boundingBox())!;
  return b;
};

test.describe('swipe tabs (phone)', () => {
  test.use({ viewport: { width: W, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });

  test('slow 60% left drag on Home commits to Posts', async ({ page }) => {
    await ready(page, '/');
    const f = await Touches.on(page);
    const p = await body(page);
    await f.down(p);
    await f.drag({ x: p.x - 0.6 * W, y: p.y }, 40);
    expect(await trackX(page)).toBeLessThan(-200);
    await f.pause(150);
    await f.up();
    await expect(page).toHaveURL(/\/posts$/);
    await atRest(page, 1);
    await expect(tab(page, 'Posts')).toHaveAttribute('data-status', 'active');
  });

  test('30% drag springs back', async ({ page }) => {
    await ready(page, '/');
    const f = await Touches.on(page);
    const p = await body(page);
    const before = await histLen(page);
    await f.down(p);
    await f.drag({ x: p.x - 0.3 * W, y: p.y }, 30);
    expect(await trackX(page)).toBeLessThan(-80);
    await f.pause(150);
    await f.up();
    await atRest(page, 0);
    expect(await path(page)).toBe('/');
    expect(await histLen(page)).toBe(before);
  });

  test('the goal capsule is not left fixed over the moving pages: gone mid-swipe from a scrolled Home, back after a cancel', async ({ page }, info) => {
    await ready(page, '/');
    const cap = page.locator('[data-goal-capsule]');
    const op = () => cap.evaluate((el) => Number(getComputedStyle(el).opacity));
    const y = await page.locator('[data-goal-tile]').evaluate((el) => el.getBoundingClientRect().bottom + window.scrollY);
    await page.evaluate((v) => window.scrollTo(0, v + 10), y);
    await expect.poll(op).toBe(1);
    const f = await Touches.on(page);
    const p = await body(page);
    await f.down(p);
    await f.drag({ x: p.x - 0.3 * W, y: p.y }, 30);
    await f.pause(150);
    expect(await trackX(page)).toBeLessThan(-80);
    await expect.poll(op).toBe(0);
    await page.screenshot({ path: info.outputPath('capsule-mid-swipe-390.png') });
    await f.up();
    await atRest(page, 0);
    await expect.poll(op).toBe(1);
  });

  test('every chart box is built exactly once, after the warm-up and after swiping through the tabs', async ({ page }) => {
    await ready(page, '/?swipe-test=1');
    const inits = () => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[role=img][data-scheme]')].map((e) => e.dataset.chartInits ?? '0'));
    await expect.poll(async () => (await inits()).filter((n) => n !== '0').length, { timeout: 15_000 }).toBeGreaterThan(1);
    const f = await Touches.on(page);
    for (const dir of [-1, -1, 1, 1]) {
      const p = await body(page);
      await f.down(p);
      await f.drag({ x: p.x + dir * 0.6 * W, y: p.y }, 12);
      await f.up();
      await page.waitForTimeout(500);
    }
    await page.waitForTimeout(500);
    const after = await inits();
    expect(after.filter((n) => n !== '0').length).toBeGreaterThan(1);
    expect(after.filter((n) => n !== '0' && n !== '1'), `ECharts instances per chart box: ${after.join(',')}`).toEqual([]);
  });

  test('a slow Growth chunk does not hold the gesture open: the queue is running again after rest + 300 ms', async ({ page }) => {
    let release: () => void = () => {};
    const held = new Promise<void>((r) => (release = r));
    await page.route(/\/assets\/GrowthPage[^/]*\.js/, async (r) => {
      await held;
      await r.continue();
    });
    await page.goto('/posts?swipe-test=1');
    await expect(pageEl(page, 1)).toBeAttached();
    await page.waitForTimeout(800);
    const f = await Touches.on(page);
    const p = await body(page);
    await f.down(p);
    await f.drag({ x: p.x - 0.6 * W, y: p.y }, 12);
    await f.up();
    await atRest(page, 2);
    const paused = () => page.evaluate(() => (window as unknown as { __queue: { paused: boolean } }).__queue.paused);
    // Rest + the queue's own 300 ms quiet period, with margin; the chunk is still held back.
    await expect.poll(paused, { timeout: 3000 }).toBe(false);
    release();
  });

  test('short fast flick commits', async ({ page }) => {
    await ready(page, '/');
    const f = await Touches.on(page);
    const p = await body(page);
    await f.down(p);
    await f.drag({ x: p.x - 130, y: p.y }, 4);
    await f.up();
    await expect(page).toHaveURL(/\/posts$/);
    await atRest(page, 1);
  });

  test('cannot page past Growth (rubber band, springs back)', async ({ page }) => {
    await ready(page, '/growth');
    const f = await Touches.on(page);
    const p = await body(page);
    await f.down(p);
    await f.drag({ x: p.x - 220, y: p.y }, 30);
    const x = await trackX(page);
    // 220 px of finger past the end shows as ~93 px, not 220.
    expect(x).toBeLessThan(-2 * W - 40);
    expect(x).toBeGreaterThan(-2 * W - 130);
    await f.pause(150);
    await f.up();
    await atRest(page, 2);
    expect(await path(page)).toBe('/growth');
  });

  test('cannot page before Home (rubber band)', async ({ page }) => {
    await ready(page, '/');
    const f = await Touches.on(page);
    const p = await body(page);
    await f.down(p);
    await f.drag({ x: p.x + 220, y: p.y }, 30);
    const x = await trackX(page);
    expect(x).toBeGreaterThan(40);
    expect(x).toBeLessThan(130);
    await f.pause(150);
    await f.up();
    await atRest(page, 0);
  });

  test('vertical drag scrolls and never pages', async ({ page }) => {
    await ready(page, '/posts');
    await expect.poll(() => page.locator('.swipe-page[data-i="1"] a[href^="/posts/"]').count()).toBeGreaterThan(14);
    const f = await Touches.on(page);
    const p = await body(page);
    await f.down(p);
    await f.drag({ x: p.x + 6, y: p.y - 300 }, 18);
    await f.up();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
    await atRest(page, 1);
    expect(await path(page)).toBe('/posts');
  });

  test('diagonal 1.5:1 drag scrolls', async ({ page }) => {
    await ready(page, '/posts');
    await expect.poll(() => page.locator('.swipe-page[data-i="1"] a[href^="/posts/"]').count()).toBeGreaterThan(14);
    const f = await Touches.on(page);
    const p = await body(page);
    await f.down(p);
    await f.drag({ x: p.x - 90, y: p.y - 60 }, 15);
    await f.up();
    await page.waitForTimeout(300);
    expect(await path(page)).toBe('/posts');
    await atRest(page, 1);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(10);
  });

  test('13px move does nothing, 15px horizontal starts the drag', async ({ page }) => {
    await ready(page, '/');
    const f = await Touches.on(page);
    const p = await body(page);
    await f.down(p);
    await f.drag({ x: p.x - 13, y: p.y }, 4);
    // A touch on the content prepares nothing (a scroll is the usual touch there), and nothing moves below the slop.
    expect(await page.locator('.swipe-track').evaluate((t) => (t as HTMLElement).style.willChange)).toBe('');
    expect(await page.locator('.swipe-track').evaluate((t) => (t as HTMLElement).style.transform)).not.toContain('translate3d');
    expect(Math.abs(await trackX(page))).toBeLessThan(0.5);
    await f.drag({ x: p.x - 15, y: p.y }, 1);
    await f.drag({ x: p.x - 40, y: p.y }, 8);
    expect(await trackX(page)).toBeLessThan(-15);
    expect(await trackX(page)).toBeGreaterThan(-35);
    await f.pause(150);
    await f.up();
    await atRest(page, 0);
  });

  test('a touch on the content prepares nothing; an edge touch prepares at once and a tap or scroll there hands the layer back', async ({ page }) => {
    await standalone(page);
    await ready(page, '/posts');
    const f = await Touches.on(page);
    const p = await body(page);
    const wc = () => page.locator('.swipe-track').evaluate((t) => (t as HTMLElement).style.willChange);
    await f.down(p);
    expect(await wc()).toBe('');
    await f.drag({ x: p.x, y: p.y - 60 }, 6);
    expect(await wc()).toBe('');
    await f.up();
    const y = await safeEdgeY(page);
    await f.down({ x: 5, y });
    expect(await wc()).toBe('transform');
    await f.up();
    await expect.poll(wc).toBe('');
    await f.down({ x: 5, y });
    await f.drag({ x: 5, y: y - 60 }, 6);
    await expect.poll(wc).toBe('');
    await f.up();
  });

  test('drag mid-chart scrubs and does not page', async ({ page }) => {
    await ready(page, '/growth');
    await expect(pageEl(page, 2).getByRole('group', { name: /Chart values/ })).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(800);
    const b = await chartBox(page);
    const f = await Touches.on(page);
    const p = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    await f.down(p);
    await f.drag({ x: p.x + 90, y: p.y }, 12);
    await expect(pageEl(page, 2).locator('[data-knob]')).toBeVisible();
    expect(Math.abs((await trackX(page)) + 2 * W)).toBeLessThan(0.6);
    await f.up();
    await page.waitForTimeout(300);
    expect(await path(page)).toBe('/growth');
    await atRest(page, 2);
  });

  test('drag from the 20px edge over a chart pages and does not scrub', async ({ page }) => {
    await standalone(page);
    await ready(page, '/growth');
    await expect(pageEl(page, 2).getByRole('group', { name: /Chart values/ })).toBeVisible({ timeout: 15_000 });
    // On phones the chart card sits inside the page padding; widen it so its plot reaches the screen edge.
    await page.addStyleTag({ content: '.swipe-page [data-swipe-ignore] { margin-left: -30px; }' });
    await page.waitForTimeout(800);
    const b = await chartBox(page);
    expect(b.x).toBeLessThan(19);
    const f = await Touches.on(page);
    const p = { x: 18, y: b.y + b.height / 2 };
    await f.down(p);
    await f.drag({ x: p.x + 120, y: p.y }, 15);
    expect(await trackX(page)).toBeGreaterThan(-2 * W + 60);
    await f.drag({ x: p.x + 230, y: p.y }, 10);
    await expect(pageEl(page, 2).locator('[data-knob]')).toHaveCount(0);
    await f.pause(150);
    await f.up();
    await expect(page).toHaveURL(/\/posts$/);
    await atRest(page, 1);
  });

  test('slow-start edge drag pages once past slop', async ({ page }) => {
    await standalone(page);
    await ready(page, '/posts');
    const f = await Touches.on(page);
    await f.down({ x: 5, y: 500 });
    await f.creep(3.5, 0, 20);
    expect(await trackX(page)).toBeGreaterThan(-W + 30);
    await f.pause(150);
    await f.up();
    await atRest(page, 1);
  });

  test('drag starting on the selected segment moves the thumb; on an unselected one it pages', async ({ page }) => {
    await ready(page, '/growth');
    const group = pageEl(page, 2).locator('[data-swipe-seg]').first();
    await expect(group).toBeVisible({ timeout: 15_000 });
    const btns = group.locator('button');
    const n = await btns.count();
    expect(n).toBeGreaterThan(2);
    const sel = await group.locator('button[aria-pressed="true"]').boundingBox();
    const f = await Touches.on(page);
    const s = { x: sel!.x + sel!.width / 2, y: sel!.y + sel!.height / 2 };
    await f.down(s);
    await f.drag({ x: s.x - 70, y: s.y }, 10);
    expect(Math.abs((await trackX(page)) + 2 * W)).toBeLessThan(0.6);
    await f.up();
    await page.waitForTimeout(300);
    expect(await path(page)).toBe('/growth');
    // An unselected segment starts a page swipe (rightward: back to Posts).
    const other = await group.locator('button[aria-pressed="false"]').first().boundingBox();
    const o = { x: other!.x + other!.width / 2, y: other!.y + other!.height / 2 };
    await f.down(o);
    await f.drag({ x: o.x + 0.6 * W > W - 5 ? W - 5 : o.x + 0.6 * W, y: o.y }, 30);
    await f.pause(150);
    expect(await trackX(page)).toBeGreaterThan(-2 * W + 40);
    await f.up();
    await expect(page).toHaveURL(/\/posts$/);
  });

  test('pill area never starts a page swipe', async ({ page }) => {
    await ready(page, '/');
    const f = await Touches.on(page);
    const b = (await nav(page).boundingBox())!;
    const p = { x: b.x + 20, y: b.y + b.height / 2 };
    await f.down(p);
    await f.pause(50);
    await f.drag({ x: p.x + 4, y: p.y }, 2);
    await f.drag({ x: p.x - 4, y: p.y - 3 }, 2);
    expect(await page.locator('.swipe-track').evaluate((t) => (t as HTMLElement).style.willChange)).toBe('');
    await f.up();
    expect(Math.abs(await trackX(page))).toBeLessThan(0.5);
  });

  test('ignores a second finger', async ({ page }) => {
    await ready(page, '/');
    const f = await Touches.on(page);
    const p = await body(page);
    await f.down(p);
    await f.drag({ x: p.x - 100, y: p.y }, 10);
    const x1 = await trackX(page);
    await f.down({ x: 60, y: 300 }, 2);
    await f.drag({ x: 300, y: 300 }, 10, 2);
    await f.drag({ x: p.x - 120, y: p.y }, 3, 1);
    // Still following finger 1 only (20 px further), not finger 2.
    expect(Math.abs((await trackX(page)) - (x1 - 20))).toBeLessThan(4);
    await f.up(2);
    await f.drag({ x: p.x - 240, y: p.y }, 12, 1);
    await f.pause(150);
    await f.up(1);
    await expect(page).toHaveURL(/\/posts$/);
    await atRest(page, 1);
  });

  test('touchcancel springs back', async ({ page }) => {
    await ready(page, '/');
    const f = await Touches.on(page);
    const p = await body(page);
    const before = await histLen(page);
    await f.down(p);
    await f.drag({ x: p.x - 0.7 * W, y: p.y }, 30);
    expect(await trackX(page)).toBeLessThan(-200);
    await f.pause(150);
    await f.cancel();
    await atRest(page, 0);
    await page.waitForTimeout(300);
    expect(await path(page)).toBe('/');
    expect(await histLen(page)).toBe(before);
  });

  test('interrupts and retargets without double navigation', async ({ page }) => {
    await ready(page, '/');
    const before = await histLen(page);
    // Flick, touch again mid-settle and drag back: the drag continues from where the page is.
    const f = await Touches.on(page);
    const p = await body(page);
    await f.down(p);
    await f.drag({ x: p.x - 120, y: p.y }, 6);
    await f.up();
    await page.waitForTimeout(90);
    const mid = await trackX(page);
    expect(mid).toBeLessThan(-100);
    expect(mid).toBeGreaterThan(-W + 5);
    await f.down({ x: p.x - 120, y: p.y });
    expect(Math.abs((await trackX(page)) - mid)).toBeLessThan(40);
    await f.drag({ x: p.x - 120 + 150, y: p.y }, 12);
    await f.pause(150);
    await f.up();
    await page.waitForTimeout(900);
    const at = await path(page);
    const idx = at === '/' ? 0 : at === '/posts' ? 1 : 2;
    await atRest(page, idx);
    await expect(nav(page).locator('[data-status="active"]')).toHaveCount(1);
    expect((await histLen(page)) - before).toBeLessThanOrEqual(1);
  });

  test('two quick pill taps end on the second tab with the route caught up', async ({ page }) => {
    await ready(page, '/');
    const before = await histLen(page);
    // Two taps two frames apart: the first slide is still in flight when the second lands.
    await page.evaluate(async () => {
      const link = (name: string) =>
        [...document.querySelectorAll<HTMLAnchorElement>('.pill-nav a')].find((a) => a.textContent?.trim() === name)!;
      const frame = () => new Promise((r) => requestAnimationFrame(r));
      link('Posts').click();
      await frame();
      await frame();
      link('Growth').click();
    });
    await expect(page).toHaveURL(/\/growth$/);
    await atRest(page, 2);
    await page.waitForTimeout(500);
    expect(await path(page)).toBe('/growth');
    await atRest(page, 2);
    await expect(tab(page, 'Growth')).toHaveAttribute('data-status', 'active');
    expect((await histLen(page)) - before).toBe(1);
  });

  test('a tap landing while the previous slide is navigating is not undone', async ({ page }) => {
    await ready(page, '/');
    const before = await histLen(page);
    // Tap Growth in the very frame Posts comes to rest: its navigate() is still resolving.
    await page.evaluate(async () => {
      const link = (name: string) =>
        [...document.querySelectorAll<HTMLAnchorElement>('.pill-nav a')].find((a) => a.textContent?.trim() === name)!;
      const track = document.querySelector<HTMLElement>('.swipe-track')!;
      link('Posts').click();
      // A mutation observer runs right after the frame that settled Posts, before its navigate() has resolved.
      await new Promise<void>((res) => {
        const mo = new MutationObserver(() => {
          if (track.style.transform === 'translateX(-100%)') {
            mo.disconnect();
            res();
          }
        });
        mo.observe(track, { attributes: true, attributeFilter: ['style'] });
      });
      link('Growth').click();
    });
    await expect(page).toHaveURL(/\/growth$/);
    await page.waitForTimeout(900);
    expect(await path(page)).toBe('/growth');
    await atRest(page, 2);
    await expect(tab(page, 'Growth')).toHaveAttribute('data-status', 'active');
    expect((await histLen(page)) - before).toBe(2);
  });

  test('history entry per committed swipe equals a pill tap', async ({ page }) => {
    // Each delta is measured on a fresh load, before any goBack can replace a forward entry.
    await ready(page, '/');
    const h0 = await histLen(page);
    await tab(page, 'Posts').tap();
    await expect(page).toHaveURL(/\/posts$/);
    await atRest(page, 1);
    await page.waitForTimeout(400);
    const tapDelta = (await histLen(page)) - h0;
    await ready(page, '/');
    const h1 = await histLen(page);
    const f = await Touches.on(page);
    const p = await body(page);
    await f.down(p);
    await f.drag({ x: p.x - 0.6 * W, y: p.y }, 30);
    await f.pause(150);
    await f.up();
    await expect(page).toHaveURL(/\/posts$/);
    await atRest(page, 1);
    await page.waitForTimeout(400);
    const swipeDelta = (await histLen(page)) - h1;
    expect(tapDelta).toBe(1);
    expect(swipeDelta).toBe(tapDelta);
  });

  test('flick, then a pill tap within 50 ms, ends on the tapped tab with one history entry', async ({ page }) => {
    await ready(page, '/');
    const before = await histLen(page);
    const f = await Touches.on(page);
    const p = await body(page);
    await f.down(p);
    await f.drag({ x: p.x - 130, y: p.y }, 4);
    await f.up();
    // The drag fires no click; the next real tap (a touchstart first) must not be swallowed.
    await tab(page, 'Growth').tap();
    await expect(page).toHaveURL(/\/growth$/);
    await atRest(page, 2);
    await page.waitForTimeout(500);
    expect(await path(page)).toBe('/growth');
    expect((await histLen(page)) - before).toBe(1);
  });

  test('touch scroll still shrinks the pill (touchmove never blocks a vertical scroll)', async ({ page }) => {
    await ready(page, '/');
    const f = await Touches.on(page);
    const p = await body(page);
    await f.down({ x: p.x, y: 700 });
    await f.drag({ x: p.x, y: 700 - 300 }, 18);
    await f.up();
    await expect(nav(page)).toHaveAttribute('data-shrunk', '');
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(120);
  });

  // ---- Task 8: staged warm-up ----
  const chart = (page: Page) => pageEl(page, 2).getByRole('group', { name: /Chart values/ });
  const growthSkeleton = (page: Page) => pageEl(page, 2).getByRole('status');
  /** Records every animation frame (a slow one is a dropped frame) and the queue's pause flag from the first frame on. */
  const record = (page: Page) =>
    page.addInitScript(() => {
      const w = window as unknown as { __f: number[]; __q: [number, boolean, boolean][] };
      w.__f = [];
      w.__q = [];
      const tick = (t: number) => {
        w.__f.push(t);
        const q = (window as unknown as { __queue?: { paused: boolean } }).__queue;
        const tr = document.querySelector<HTMLElement>('.swipe-track')?.style.transform ?? '';
        if (q) w.__q.push([t, q.paused, tr.includes('translate3d')]);
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  const frames = (page: Page) => page.evaluate(() => (window as unknown as { __f: number[] }).__f);
  const gaps = (f: number[], from: number, to: number) => {
    const w = f.filter((t) => t >= from && t <= to);
    return w.slice(1).map((t, i) => t - w[i]);
  };
  const now = (page: Page) => page.evaluate(() => performance.now());
  const MAX_FRAME = 16.8;

  test('a swipe during warm-up drops no frames and finishes warm-up after', async ({ page }) => {
    await record(page);
    await page.goto('/?swipe-test=1');
    await expect(pageEl(page, 0).locator('h1')).toBeVisible();
    await page.waitForTimeout(50);
    const f = await Touches.on(page);
    const p = await body(page);
    const from = await now(page);
    await f.down(p);
    await f.drag({ x: p.x - 200, y: p.y }, 14);
    await f.up();
    await atRest(page, 1);
    const to = await now(page);
    const g = gaps(await frames(page), from, to);
    const worst = Math.max(...g);
    console.log(`warm-up swipe: ${g.length} frames, max interval ${worst.toFixed(1)} ms`);
    expect(g.length).toBeGreaterThan(10);
    expect(worst).toBeLessThanOrEqual(MAX_FRAME + 0.01); // timestamps carry float noise (16.8000000001)
    // The queue woke 300 ms after the slide and finished the job: Growth is whole.
    await expect(chart(page)).toBeVisible({ timeout: 15_000 });
    await expect(growthSkeleton(page)).toHaveCount(0);
  });

  test('a swipe to a cold Growth shows its skeleton, mounts nothing mid-slide, and fills in after settle', async ({ page }) => {
    // Hold Growth's data back so the warm-up cannot have finished by the time the finger is down.
    await page.route('**/api/growth*', async (route) => {
      await new Promise((r) => setTimeout(r, 1500));
      await route.continue();
    });
    await record(page);
    await page.goto('/?swipe-test=1');
    await expect(pageEl(page, 0).locator('h1')).toBeVisible();
    await page.waitForTimeout(50);
    const f = await Touches.on(page);
    const p = await body(page);
    // A long drag from Home: Growth is two pages away, so it is on screen before the finger lifts.
    await f.down(p);
    await f.drag({ x: p.x - 300, y: p.y }, 12);
    await f.up();
    await atRest(page, 1);
    // The roles flip a frame or two after the settle: wait for Posts to hold the window before looking for a point on it.
    await expect(pageEl(page, 1)).toHaveAttribute('data-active', '');
    // Both Growth and its chart are absent (the skeleton stands in) while the track moved.
    await expect(growthSkeleton(page)).toHaveCount(1);
    await expect(chart(page)).toHaveCount(0);
    const f2 = await Touches.on(page);
    const p2 = await body(page);
    await f2.down(p2);
    await f2.drag({ x: p2.x - 300, y: p2.y }, 12);
    await expect(growthSkeleton(page)).toHaveCount(1);
    await expect(chart(page)).toHaveCount(0);
    await f2.up();
    await atRest(page, 2);
    await expect(page).toHaveURL(/\/growth$/);
    await expect(growthSkeleton(page)).toHaveCount(1);
    await expect(chart(page)).toBeVisible({ timeout: 15_000 });
    await expect(growthSkeleton(page)).toHaveCount(0);
  });

  test('the queue stays paused through a release slide and 300 ms after it', async ({ page }) => {
    await record(page);
    await page.goto('/?swipe-test=1');
    await expect(pageEl(page, 0).locator('h1')).toBeVisible();
    await page.waitForTimeout(600);
    const f = await Touches.on(page);
    const p = await body(page);
    await f.down(p);
    await f.drag({ x: p.x - 250, y: p.y }, 12);
    const up = await now(page);
    await f.up();
    await atRest(page, 1);
    await page.waitForTimeout(600);
    const q = await page.evaluate(() => (window as unknown as { __q: [number, boolean, boolean][] }).__q);
    // The slide runs from the release until the track drops its drag transform (written per frame) for good.
    const after = q.filter(([t]) => t >= up);
    const rest = after.find(([, , moving], i) => !moving && after.slice(i).every(([, , m]) => !m))![0];
    const slide = after.filter(([t]) => t < rest);
    console.log(`slide ${(rest - up).toFixed(0)} ms, ${slide.length} frames; first unpaused ${(after.find(([t, p]) => t >= rest && !p)![0] - rest).toFixed(0)} ms after rest`);
    expect(slide.length).toBeGreaterThan(5);
    expect(slide.every(([, paused]) => paused)).toBe(true);
    const held = after.filter(([t]) => t >= rest && t < rest + 285);
    expect(held.length).toBeGreaterThan(10);
    expect(held.every(([, paused]) => paused)).toBe(true);
    expect(after.some(([t, paused]) => t > rest + 300 && !paused)).toBe(true);
  });

  test('the tree and the chart mount in separate jobs, and the chart arrives in the placeholder box without a shift', async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { __seen?: { chartWithTree: boolean; h: number; doc: number } };
      new MutationObserver(() => {
        if (w.__seen) return;
        const sec = document.querySelector<HTMLElement>('.swipe-page[data-i="2"] section[aria-label="Followers over time"]');
        if (!sec) return;
        w.__seen = {
          chartWithTree: !!sec.querySelector('[role=group]'),
          h: sec.getBoundingClientRect().height,
          doc: document.querySelector<HTMLElement>('.swipe-page[data-i="2"]')!.offsetHeight,
        };
      }).observe(document, { childList: true, subtree: true });
    });
    await page.goto('/?swipe-test=1');
    await expect(chart(page)).toBeAttached({ timeout: 15_000 });
    await page.waitForTimeout(500);
    const seen = await page.evaluate(() => (window as unknown as { __seen: { chartWithTree: boolean; h: number; doc: number } }).__seen);
    expect(seen.chartWithTree).toBe(false);
    const after = await page.evaluate(() => ({
      h: document.querySelector<HTMLElement>('.swipe-page[data-i="2"] section[aria-label="Followers over time"]')!.getBoundingClientRect().height,
      doc: document.querySelector<HTMLElement>('.swipe-page[data-i="2"]')!.offsetHeight,
    }));
    console.log(`chart section ${seen.h} -> ${after.h}; Growth page ${seen.doc} -> ${after.doc}`);
    expect(Math.abs(after.h - seen.h)).toBeLessThanOrEqual(1);
    expect(Math.abs(after.doc - seen.doc)).toBeLessThanOrEqual(1);
  });
});
