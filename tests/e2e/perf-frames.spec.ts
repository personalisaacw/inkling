import { expect, test, type CDPSession, type Page } from '@playwright/test';

// Frozen frames on the phone profile (390x844, 4x CPU). A frozen frame is a frame longer than 25 ms.
// Evidence, traces and the documented exceptions: research/perf branch: docs/perf/frames.md.
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 3 });

const SEED = 'demo-seed-1';
const TRACKED = '.stagger-panel a[href^="/posts/"]';
const FROZEN_MS = 25;
const WINDOW_MS = 1200;
const ATTEMPTS = 5;

/**
 * What is left after the fixes is the first frame of the destination (see "Documented exceptions" in
 * research/perf branch: docs/perf/frames.md). Ceilings come from this spec's own numbers (median of 5 attempts, three runs each) on the code
 * before this task (dc36daf, "base") and after it, and sit between the two so the spec fails on the old code:
 *
 *   moment                    base worst ms / frozen   after worst ms / frozen   ceiling
 *   toPosts                   50-67 / 7-8              33-50 / 1                 frozen <= 3
 *   openPost                  100 / 1                  50-67 / 1                 worst <= 84
 *   toGrowth                  50 / 1                   33 / 1                    worst <= 33
 *   toHome                    117 / 2-3                50-67 / 2-3               worst <= 84
 *   openTrackedPostFromHome   50 / 1                   33-50 / 1                 none: base and after cannot be told apart
 *
 * (Three runs of each; the numbers are the spec's own printed medians of five attempts. Frame times come in steps of
 * 16.7 ms, so toGrowth's ceiling has no room above 33 by design: the next step is 50, which is the base value.)
 * Run against dc36daf the spec fails 4 of 5; on this branch it passes 5 of 5 (commands and output: task-11-report.md).
 *
 * Tagged @perf, so the default run skips it. Opt in with `PERF=1 E2E_PORT=8799 npx playwright test tests/e2e/perf-frames.spec.ts`; each moment prints its numbers.
 * It is timing-based: on a loaded machine rerun it before trusting a failure.
 */
const EXCEPTION: Record<string, { worstMs?: number; frozen?: number }> = {
  toPosts: { frozen: 3 },
  openPost: { worstMs: 84 },
  toGrowth: { worstMs: 33 },
  toHome: { worstMs: 84 },
  openTrackedPostFromHome: {},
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
  if (limit.worstMs !== undefined) expect(w, `${name} worst frame`).toBeLessThanOrEqual(limit.worstMs);
  if (limit.frozen !== undefined) expect(n, `${name} frozen frames`).toBeLessThanOrEqual(limit.frozen);
  return { worst: w, frozen: n };
}

async function home(page: Page) {
  await page.goto('/');
  await page.locator(TRACKED).first().waitFor();
  await page.waitForTimeout(1500);
}

const PILL = (href: string) => `.pill-tab[href="${href}"], nav a[href="${href}"]`;

test.describe('frozen frames, phone profile, 4x CPU @perf', () => {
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
      // The Posts row, not Home's hero link: on a phone the shell keeps Home mounted (off screen) before Posts in the DOM.
      `main ul.stagger a[href="/posts/${SEED}"]`,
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
