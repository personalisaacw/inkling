import { expect, test, type CDPSession, type Page } from '@playwright/test';

/**
 * Keep regression gate for the swipe-navigation feature: behaviour that must survive it, recorded green on the code
 * before the feature. Phone profile unless stated. Touch is real CDP touch (one move per frame) so pointer events fire
 * the way they do on a phone.
 */

const FRAME = 17;
const nav = (page: Page) => page.getByRole('navigation', { name: 'Primary' });
const tab = (page: Page, name: string) => nav(page).getByRole('link', { name, exact: true });
const rows = (page: Page) => page.locator('.swipe-page[data-i="1"] ul > li a[href^="/posts/"]');
/** Desktop has no pager: the list is in <main>. */
const deskRows = (page: Page) => page.locator('main ul > li a[href^="/posts/"]');

type Pt = { x: number; y: number };
const centre = async (loc: ReturnType<Page['locator']>): Promise<Pt> => {
  const b = (await loc.boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};

/** A finger on the screen: down, a series of moves a frame apart, up. */
class Finger {
  private constructor(private cdp: CDPSession) {}
  static async on(page: Page) {
    return new Finger(await page.context().newCDPSession(page));
  }
  private send(type: 'touchStart' | 'touchMove' | 'touchEnd', p?: Pt) {
    return this.cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: p!.x, y: p!.y, id: 1 }] });
  }
  down(p: Pt) {
    return this.send('touchStart', p);
  }
  async moveTo(from: Pt, to: Pt, steps: number) {
    for (let i = 1; i <= steps; i++) {
      await this.send('touchMove', { x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps });
      await new Promise((r) => setTimeout(r, FRAME));
    }
  }
  up() {
    return this.send('touchEnd');
  }
}

/** Count document.startViewTransition calls (the router's switch for view transitions). */
async function countTransitions(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __vt: number };
    w.__vt = 0;
    const orig = document.startViewTransition?.bind(document);
    if (orig) document.startViewTransition = ((cb: never) => (w.__vt++, orig(cb))) as typeof document.startViewTransition;
  });
  return () => page.evaluate(() => (window as unknown as { __vt: number }).__vt);
}

/** Every non-`none` view-transition-name among rendered elements. */
const vtNames = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('body *')]
      .filter((e) => e.getClientRects().length > 0)
      .map((e) => getComputedStyle(e).viewTransitionName)
      .filter((n) => n && n !== 'none' && n !== 'pill-nav'),
  );

/**
 * A point inside main with nothing interactive within 24px (touch hit-testing is fuzzy: a finger lands on the nearest
 * link or button, even a hidden one, when one is close).
 */
const emptySpot = (page: Page) =>
  page.evaluate(() => {
    const main = document.querySelector('main')!;
    const r = main.getBoundingClientRect();
    const free = (x: number, y: number) => {
      const el = document.elementFromPoint(x, y);
      return !!el && main.contains(el) && !el.closest('.tile, a, button, [role=group], svg, canvas, [tabindex]');
    };
    const ring = [[0, 0], [24, 0], [-24, 0], [0, 24], [0, -24], [17, 17], [-17, 17], [17, -17], [-17, -17]];
    for (let y = Math.max(r.top, 0) + 30; y < Math.min(r.bottom, innerHeight) - 30; y += 12) {
      for (let x = 30; x < innerWidth - 30; x += 12) {
        if (ring.every(([dx, dy]) => free(x + dx, y + dy))) return { x, y };
      }
    }
    return null;
  });

const scrollTo = async (page: Page, y: number) => {
  await page.evaluate((top) => window.scrollTo(0, top), y);
  await expect.poll(() => page.evaluate(() => Math.round(window.scrollY))).toBeGreaterThan(y - 2);
};

test.describe('swipe keep (phone)', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });

  test('pill hold-drag moves the bubble and navigates', async ({ page }) => {
    await page.goto('/');
    await expect(tab(page, 'Home')).toHaveAttribute('data-status', 'active');
    const finger = await Finger.on(page);
    const home = await centre(tab(page, 'Home'));
    const growth = await centre(tab(page, 'Growth'));
    const bubbleX = async () => (await page.locator('.pill-bubble').boundingBox())!.x;
    const before = await bubbleX();
    await finger.down(home);
    // Hold: the pill lifts once the hold time has passed (wait on the DOM state, not a timer).
    await expect(page.locator('.pill-glass')).toHaveAttribute('data-lifted', '');
    await finger.moveTo(home, growth, 8);
    await expect.poll(bubbleX).toBeGreaterThan(before + 40);
    await finger.up();
    await expect(page).toHaveURL(/\/growth$/);
    await expect(tab(page, 'Growth')).toHaveAttribute('data-status', 'active');
    await expect(page.locator('.pill-glass')).not.toHaveAttribute('data-lifted', /.*/);
  });

  test('opening a post from a list row morphs', async ({ page }) => {
    const count = await countTransitions(page);
    await page.goto('/posts');
    const link = rows(page).first();
    await expect(link).toBeVisible();
    const id = (await link.getAttribute('href'))!.split('/').pop()!;
    // The row carries the shared names before the click.
    const listNames = await vtNames(page);
    expect(listNames).toContain(`th-${id}`);
    expect(listNames).toContain(`tt-${id}`);
    expect(await count()).toBe(0);
    await link.tap();
    await expect(page.getByTestId('views-over-time')).toBeVisible();
    // And so does the post page, plus the views block.
    const postNames = await vtNames(page);
    expect(postNames).toContain(`th-${id}`);
    expect(postNames).toContain(`tt-${id}`);
    expect(postNames).toContain(`vv-${id}`);
    expect(await count()).toBe(1);
  });

  test('back link returns to the list at the row', async ({ page }) => {
    await page.goto('/posts');
    await expect.poll(() => rows(page).count()).toBeGreaterThan(14);
    await scrollTo(page, 600);
    // The first row whose top is in the visible part of the screen.
    const idx = await rows(page).evaluateAll((els) => els.findIndex((e) => e.getBoundingClientRect().top > 120));
    expect(idx).toBeGreaterThanOrEqual(0);
    const href = (await rows(page).nth(idx).getAttribute('href'))!;
    await rows(page).nth(idx).tap();
    await expect(page).toHaveURL(new RegExp(`${href}$`));
    await expect(page.getByTestId('views-over-time')).toBeVisible();
    await page.getByRole('link', { name: '← Posts' }).tap();
    await expect(page).toHaveURL(/\/posts$/);
    const row = page.locator(`.swipe-page[data-i="1"] ul > li a[href="${href}"]`);
    await expect(row).toBeVisible();
    await expect
      .poll(async () => {
        const b = await row.boundingBox();
        return !!b && b.y >= 0 && b.y + b.height <= 844;
      })
      .toBe(true);
  });

  test('tapping the tab you are already on scrolls to top with a view transition', async ({ page }) => {
    const count = await countTransitions(page);
    await page.goto('/posts');
    await expect.poll(() => rows(page).count()).toBeGreaterThan(14);
    await scrollTo(page, 700);
    const before = await count();
    await tab(page, 'Posts').tap();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
    await expect(page).toHaveURL(/\/posts$/);
    expect(await count()).toBeGreaterThan(before);
  });

  test('long-press on the background opens the style gallery', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.tile').first()).toBeVisible();
    const spot = (await emptySpot(page))!;
    expect(spot).not.toBeNull();
    const finger = await Finger.on(page);
    await finger.down(spot);
    await expect(page.getByRole('dialog', { name: 'Surface style' })).toBeVisible();
    await finger.up();
    await expect(page.getByRole('dialog', { name: 'Surface style' })).toBeVisible();
  });

  test('chart drag scrubs the readout', async ({ page }) => {
    await page.goto('/growth');
    // The phone shell mounts all three tab pages: look inside the one on screen (structure only, behaviour unchanged).
    const screen = page.locator('.swipe-page[data-active]');
    const chart = screen.getByRole('group', { name: /Chart values/ });
    await expect(chart).toBeVisible();
    await chart.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await page.waitForTimeout(800); // the chart's draw-in
    const b = (await chart.boundingBox())!;
    const readout = screen.locator('span.num.text-ink-2').first();
    const start = { x: b.x + b.width * 0.5, y: b.y + b.height / 2 };
    const finger = await Finger.on(page);
    await finger.down(start);
    await expect(readout).toBeVisible();
    const first = await readout.innerText();
    await finger.moveTo(start, { x: b.x + b.width * 0.85, y: start.y }, 10);
    await expect.poll(() => readout.innerText()).not.toBe(first);
    await finger.up();
    await expect(readout).toHaveCount(0); // lifting the finger returns to the idle text
  });

  test('segmented control thumb drag changes the value', async ({ page }) => {
    await page.goto('/growth');
    const group = page.getByRole('group', { name: 'Time range' });
    await expect(group).toBeVisible();
    // Chromium gives a touch pointer implicit capture on the button it landed on; the control's own capture then fires
    // a lostpointercapture that cancels its press. iOS Safari has no implicit capture, so drop it, as Safari would.
    await page.evaluate(() =>
      window.addEventListener('pointerdown', (e) => (e.target as Element).hasPointerCapture?.(e.pointerId) && (e.target as Element).releasePointerCapture(e.pointerId), true),
    );
    const buttons = group.getByRole('button');
    const pressed = () => group.locator('button[aria-pressed="true"]').innerText();
    const from = await pressed();
    // Drag from the active option to the nearest other enabled option.
    const all = await buttons.all();
    const states = await Promise.all(all.map(async (l) => ({ l, on: (await l.getAttribute('aria-pressed')) === 'true', off: await l.isDisabled() })));
    const at = states.findIndex((s) => s.on);
    const target = states.find((s, i) => i !== at && !s.off)!;
    const a = await centre(states[at].l);
    const z = await centre(target.l);
    const finger = await Finger.on(page);
    await finger.down(a);
    await finger.moveTo(a, z, 8);
    await finger.up();
    await expect.poll(pressed).not.toBe(from);
    expect(await pressed()).toBe(await target.l.innerText());
  });

  test('pill shrinks after scrolling down 120px and returns on scroll up', async ({ page }) => {
    await page.goto('/posts');
    await expect(rows(page).first()).toBeVisible();
    for (let i = 0; i < 2; i++) {
      await page.evaluate(() => window.scrollBy(0, 60));
      await page.waitForTimeout(40);
    }
    await expect(nav(page)).toHaveAttribute('data-shrunk', '');
    for (let i = 0; i < 2; i++) {
      await page.evaluate(() => window.scrollBy(0, -60));
      await page.waitForTimeout(40);
    }
    await expect(nav(page)).not.toHaveAttribute('data-shrunk');
  });

  test('stagger entrance plays on first load', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('main .stagger').first()).toHaveAttribute('data-staggered', '', { timeout: 5000 });
  });
});

test.describe('swipe keep (desktop)', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('desktop tab click crossfades and resets scroll to top', async ({ page }) => {
    const count = await countTransitions(page);
    await page.goto('/posts');
    await expect.poll(() => deskRows(page).count()).toBeGreaterThan(14);
    await scrollTo(page, 600);
    const before = await count();
    await tab(page, 'Home').click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.locator('section[aria-labelledby^="latest-heading"]')).toBeVisible();
    await tab(page, 'Posts').click();
    await expect(page).toHaveURL(/\/posts$/);
    await expect(deskRows(page).first()).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
    expect(await count()).toBeGreaterThan(before);
  });
});
