import { expect, test, type CDPSession, type Page } from '@playwright/test';

// Frozen frames on the phone profile (390x844, 4x CPU). A frozen frame is a frame longer than 25 ms.
// Evidence, traces and the documented exceptions: docs/perf/frames.md.
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 3 });

const SEED = 'demo-seed-1';
const TRACKED = '.stagger-panel a[href^="/posts/"]';
const FROZEN_MS = 25;
const WINDOW_MS = 1200;
const ATTEMPTS = 3;

/**
 * What is left after the fixes is the first frame of the destination (the browser's own capture, the screen's first
 * render and layout, and on chart screens the chart's first build, which can only be split so far). Each moment keeps
 * a ceiling on its worst frame and on how many frames may be frozen, so it cannot slide back to the baseline
 * (133 / 83 / 50 ms and up to 6 frozen frames). See "Documented exceptions" in docs/perf/frames.md.
 */
const EXCEPTION: Record<string, { worstMs: number; frozen: number }> = {
  toPosts: { worstMs: 67, frozen: 2 },
  openPost: { worstMs: 84, frozen: 2 },
  toGrowth: { worstMs: 51, frozen: 2 },
  toHome: { worstMs: 84, frozen: 3 },
  openTrackedPostFromHome: { worstMs: 67, frozen: 2 },
};

async function startFrames(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __f: number[]; __on: boolean; __gen: number };
    w.__gen = (w.__gen ?? 0) + 1;
    const gen = w.__gen;
    w.__f = [];
    let last = performance.now();
    const loop = (t: number) => {
      if (gen !== w.__gen) return;
      w.__f.push(t - last);
      last = t;
      if (w.__on) requestAnimationFrame(loop);
    };
    w.__on = true;
    requestAnimationFrame(loop);
  });
}

async function stopFrames(page: Page) {
  return page.evaluate(() => {
    const w = window as unknown as { __f: number[]; __on: boolean };
    w.__on = false;
    const f = w.__f.slice(1);
    return { worst: Math.round(Math.max(0, ...f)), frozen: f.filter((d) => d > 25).length };
  });
}

/** A real tap: the finger is down for a moment before it lifts, so the press feedback has its own frame. */
async function tap(page: Page, selector: string) {
  await page.locator(selector).first().hover();
  await page.mouse.down();
  await page.waitForTimeout(90);
}

async function measure(page: Page, cdp: CDPSession, selector: string, ready: () => Promise<unknown>) {
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await tap(page, selector);
  await startFrames(page);
  await page.mouse.up();
  await ready();
  await page.waitForTimeout(WINDOW_MS);
  const r = await stopFrames(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  return r;
}

const median = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];

async function moment(
  page: Page,
  name: string,
  setup: () => Promise<void>,
  selector: string,
  ready: () => Promise<unknown>,
) {
  const cdp = await page.context().newCDPSession(page);
  const worst: number[] = [];
  const frozen: number[] = [];
  for (let i = 0; i < ATTEMPTS; i++) {
    await setup();
    const r = await measure(page, cdp, selector, ready);
    worst.push(r.worst);
    frozen.push(r.frozen);
  }
  const w = median(worst);
  const n = median(frozen);
  console.log(`${name}: worst ${w} ms, frozen frames ${n} (attempts ${worst.join('/')})`);
  const limit = EXCEPTION[name];
  expect(w, `${name} worst frame`).toBeLessThanOrEqual(limit.worstMs);
  expect(n, `${name} frozen frames`).toBeLessThanOrEqual(limit.frozen);
  return { worst: w, frozen: n };
}

async function home(page: Page) {
  await page.goto('/');
  await page.locator(TRACKED).first().waitFor();
  await page.waitForTimeout(1500);
}

const PILL = (href: string) => `.pill-tab[href="${href}"], nav a[href="${href}"]`;

test.describe('frozen frames, phone profile, 4x CPU', () => {
  test.setTimeout(120_000);

  // Earlier specs leave any number of tracked posts in the demo DB, and Home draws one chart per tracked post, so
  // the frames would depend on test order. Pin Home to one tracked post, the first seeded one (a post simulated by an
  // earlier spec has no chart yet): every other post reads as complete.
  test.beforeEach(async ({ page }) => {
    await page.route('**/api/posts', async (route) => {
      if (route.request().method() !== 'GET') return route.continue();
      const res = await route.fetch();
      const posts = (await res.json()) as { id: string; status: string }[];
      await route.fulfill({ response: res, json: posts.map((p) => (p.id === SEED ? { ...p, status: 'tracking' } : { ...p, status: 'complete' })) });
    });
  });

  test('toPosts', async ({ page }) => {
    await moment(page, 'toPosts', () => home(page), PILL('/posts'), () => page.locator('main ul.stagger a[href^="/posts/"]').first().waitFor());
  });

  test('openPost', async ({ page }) => {
    await moment(
      page,
      'openPost',
      async () => {
        await page.goto('/posts');
        await page.locator('main ul.stagger a[href^="/posts/"]').first().waitFor();
        await page.waitForTimeout(1500);
      },
      `main a[href="/posts/${SEED}"]`,
      () => page.locator('main [role="tabpanel"] canvas').first().waitFor(),
    );
  });

  test('toGrowth', async ({ page }) => {
    await moment(page, 'toGrowth', () => home(page), PILL('/growth'), () => page.locator('main:has(h1:text-is("Growth")) canvas').first().waitFor());
  });

  test('toHome', async ({ page }) => {
    await moment(
      page,
      'toHome',
      async () => {
        await page.goto('/posts');
        await page.locator('main ul.stagger a[href^="/posts/"]').first().waitFor();
        await page.waitForTimeout(1500);
      },
      PILL('/'),
      () => page.locator(TRACKED).first().waitFor(),
    );
  });

  test('openTrackedPostFromHome', async ({ page }) => {
    await moment(page, 'openTrackedPostFromHome', () => home(page), TRACKED, () => page.locator('main [role="tabpanel"] canvas').first().waitFor());
  });
});
