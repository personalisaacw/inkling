import { expect, test, type Page } from '@playwright/test';

/**
 * Phone shell: three mounted tab pages, pill-tap slide, scroll memory. Phone profile (390x844, touch) unless stated.
 * The pager's gestures are tested in swipe-gestures.spec.ts (Task 6); this file covers the layout and the pill.
 */

const nav = (page: Page) => page.getByRole('navigation', { name: 'Primary' });
const tab = (page: Page, name: string) => nav(page).getByRole('link', { name, exact: true });
const rows = (page: Page) => page.locator('.swipe-page[data-i="1"] ul > li a[href^="/posts/"]');
const pageEl = (page: Page, i: number) => page.locator(`.swipe-page[data-i="${i}"]`);

const scrollTo = async (page: Page, y: number) => {
  await page.evaluate((top) => window.scrollTo(0, top), y);
  await expect.poll(() => page.evaluate(() => Math.round(window.scrollY))).toBeGreaterThan(y - 2);
};

/** Wait until Growth (warmed at idle) is whole: its chart is mounted, not just the skeleton. */
const growthReady = (page: Page) => expect(pageEl(page, 2).getByRole('group', { name: /Chart values/ })).toBeAttached({ timeout: 15_000 });

async function countTransitions(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __vt: number };
    w.__vt = 0;
    const orig = document.startViewTransition?.bind(document);
    if (orig) document.startViewTransition = ((cb: never) => (w.__vt++, orig(cb))) as typeof document.startViewTransition;
  });
  return () => page.evaluate(() => (window as unknown as { __vt: number }).__vt);
}

const vtNames = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('body *')]
      .filter((e) => e.getClientRects().length > 0)
      .map((e) => getComputedStyle(e).viewTransitionName)
      .filter((n) => n && n !== 'none' && n !== 'pill-nav'),
  );

test.describe('swipe shell (phone)', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });

  test('renders all three tab pages without hiding any', async ({ page }) => {
    await page.goto('/');
    await expect(pageEl(page, 0)).toBeAttached();
    await growthReady(page);
    await expect(page.locator('.swipe-page')).toHaveCount(3);
    const info = await page.locator('.swipe-page').evaluateAll((els) =>
      els.map((e) => {
        const cs = getComputedStyle(e);
        const r = e.getBoundingClientRect();
        return { display: cs.display, visibility: cs.visibility, height: r.height, width: r.width };
      }),
    );
    for (const p of info) {
      expect(p.display).not.toBe('none');
      expect(p.visibility).not.toBe('hidden');
      expect(p.height).toBeGreaterThan(0);
      expect(Math.round(p.width)).toBe(390);
    }
  });

  test('a Growth chunk that fails to load shows an error panel in Growth only; Try again loads it', async ({ page }) => {
    let blocked = true;
    await page.route(/\/assets\/GrowthPage[^/]*\.js/, (r) => (blocked ? r.abort() : r.continue()));
    await page.goto('/growth');
    const panel = pageEl(page, 2).getByText("Can't load your data");
    await expect(panel).toBeVisible({ timeout: 15_000 });
    // The rest of the app is still there: header, pill and the other tabs.
    await expect(page.getByRole('navigation', { name: 'Primary' })).toBeVisible();
    await expect(pageEl(page, 0)).toBeAttached();
    blocked = false;
    await pageEl(page, 2).getByRole('button', { name: 'Try again' }).click();
    await expect(panel).toBeHidden();
    await expect(pageEl(page, 2).getByRole('group', { name: /Chart values/ })).toBeAttached({ timeout: 15_000 });
  });

  test('pill tap slides and keeps each tab\'s scroll', async ({ page }) => {
    const count = await countTransitions(page);
    await page.goto('/posts');
    await expect.poll(() => rows(page).count()).toBeGreaterThan(14);
    await growthReady(page);
    await scrollTo(page, 700);
    // Sample the track's computed transform on every frame so the slide itself is observable (rAF or Web Animations).
    await page.evaluate(() => {
      const w = window as unknown as { __s: { p: string; tr: string }[] };
      w.__s = [];
      const track = document.querySelector<HTMLElement>('.swipe-track')!;
      const tick = () => {
        w.__s.push({ p: location.pathname, tr: getComputedStyle(track).transform });
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await tab(page, 'Growth').tap();
    await expect(page).toHaveURL(/\/growth$/);
    const samples = await page.evaluate(() => (window as unknown as { __s: { p: string; tr: string }[] }).__s);
    // The page was sliding while the URL still said /posts.
    const sliding = samples.filter((s) => s.p === '/posts' && s.tr.startsWith('matrix'));
    expect(sliding.length).toBeGreaterThan(3);
    expect(new Set(sliding.map((s) => s.tr)).size).toBeGreaterThan(3);
    await tab(page, 'Posts').tap();
    await expect(page).toHaveURL(/\/posts$/);
    await expect.poll(() => page.evaluate(() => Math.round(window.scrollY))).toBeGreaterThan(697);
    expect(Math.abs((await page.evaluate(() => window.scrollY)) - 700)).toBeLessThanOrEqual(2);
    expect(await count()).toBe(0);
  });

  test('only the first screen plays the stagger entrance', async ({ page }) => {
    await page.addInitScript(() => {
      const log: string[] = [];
      (window as unknown as { __anim: string[] }).__anim = log;
      document.addEventListener(
        'animationstart',
        (e) => {
          if (e.animationName !== 'stagger-in') return;
          log.push((e.target as Element).closest('.swipe-page')?.getAttribute('data-i') ?? '?');
        },
        true,
      );
    });
    await page.goto('/');
    await growthReady(page);
    await expect(pageEl(page, 0).locator('.stagger').first()).toHaveAttribute('data-staggered', '', { timeout: 5000 });
    await expect.poll(() => page.evaluate(() => (window as unknown as { __anim: string[] }).__anim.length)).toBeGreaterThan(0);
    await tab(page, 'Posts').tap();
    await expect(page).toHaveURL(/\/posts$/);
    await tab(page, 'Growth').tap();
    await expect(page).toHaveURL(/\/growth$/);
    await page.waitForTimeout(700);
    const log = await page.evaluate(() => (window as unknown as { __anim: string[] }).__anim);
    expect(new Set(log)).toEqual(new Set(['0']));
  });

  test('post row still morphs and back link lands on the row', async ({ page }) => {
    const count = await countTransitions(page);
    await page.goto('/posts');
    await expect.poll(() => rows(page).count()).toBeGreaterThan(14);
    // Let the first screen's staggered entrance finish: while rows move, Playwright's tap retries and its forced
    // scroll-into-view can move the window, and the list would then remember that instead of 600.
    await expect(page.locator('.swipe-page[data-i="1"] ul.stagger[data-staggered]')).toHaveCount(1);
    await scrollTo(page, 600);
    const idx = await rows(page).evaluateAll((els) => els.findIndex((e) => e.getBoundingClientRect().top > 120));
    const href = (await rows(page).nth(idx).getAttribute('href'))!;
    const id = href.split('/').pop()!;
    const list = await vtNames(page);
    expect(list).toContain(`th-${id}`);
    expect(new Set(list).size).toBe(list.length);
    await rows(page).nth(idx).tap();
    await expect(page).toHaveURL(new RegExp(`${href}$`));
    await expect(page.getByTestId('views-over-time')).toBeVisible();
    expect(await count()).toBe(1);
    const detail = await vtNames(page);
    expect(detail).toContain(`vv-${id}`);
    expect(new Set(detail).size).toBe(detail.length);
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
    // The Posts list is back where the finger left it.
    await expect.poll(() => page.evaluate(() => Math.round(window.scrollY))).toBeGreaterThan(597);
    expect(Math.abs((await page.evaluate(() => window.scrollY)) - 600)).toBeLessThanOrEqual(2);
    expect(await count()).toBe(2);
  });

  // The URL changes at the tap, the router's matches only inside the view transition. The shell must wait for the
  // matches: switching on the URL put a second copy of the tab (the router's outlet, still on the old match) in the
  // post layer within the tap, and the transition captured that copy (perf-frames openPost, research/perf branch: docs/perf/swipe-results.md).
  async function watchOpen(page: Page) {
    await page.addInitScript(() => {
      const w = window as unknown as { __lists: number; __atCapture: string | null };
      w.__lists = 0;
      w.__atCapture = null;
      new MutationObserver(() => {
        w.__lists = Math.max(w.__lists, document.querySelectorAll('ul.stagger').length);
      }).observe(document, { childList: true, subtree: true });
      const hook = () => {
        const orig = document.startViewTransition?.bind(document);
        if (!orig) return;
        document.startViewTransition = ((arg: ViewTransitionUpdateCallback | StartViewTransitionOptions) => {
          const update = typeof arg === 'function' ? arg : arg?.update;
          const wrapped = () => {
            // The update runs after the old state was captured: the DOM is still what the capture saw.
            const named = [...document.querySelectorAll<HTMLElement>('body *')].find((e) => getComputedStyle(e).viewTransitionName.startsWith('th-'));
            w.__atCapture = `${document.querySelector('.swipe-post') ? 'post-layer' : 'no-post-layer'} ${named?.closest('.swipe-page')?.getAttribute('data-i') ?? 'outside-pages'}`;
            return update?.();
          };
          return orig(typeof arg === 'function' ? wrapped : { ...arg, update: wrapped });
        }) as typeof document.startViewTransition;
      };
      // Wrap after main.tsx's own wrapper; the router looks startViewTransition up at each call.
      addEventListener('load', () => setTimeout(hook, 0));
    });
    return () => page.evaluate(() => {
      const w = window as unknown as { __lists: number; __atCapture: string | null };
      return { lists: w.__lists, atCapture: w.__atCapture };
    });
  }

  test('opening a post from a row: the list is never mounted twice and the morph starts from the Posts page itself', async ({ page }) => {
    const seen = await watchOpen(page);
    await page.goto('/posts');
    await expect.poll(() => rows(page).count()).toBeGreaterThan(14);
    await page.waitForTimeout(300);
    await rows(page).first().tap();
    await expect(page.getByTestId('views-over-time')).toBeVisible();
    expect(await seen()).toEqual({ lists: 1, atCapture: 'no-post-layer 1' });
    // Under the post every tab page is inert and none is the active one.
    await expect.poll(() => page.locator('.swipe-page').evaluateAll((els) => els.map((e) => `${(e as HTMLElement).inert}:${e.hasAttribute('data-active')}`).join(' '))).toBe('true:false true:false true:false');
  });

  test('opening a post from the Home hero: the transition captures Home itself, with no post layer yet', async ({ page }) => {
    const seen = await watchOpen(page);
    await page.goto('/');
    const hero = pageEl(page, 0).locator('a[href^="/posts/"]').first();
    await expect(hero).toBeVisible();
    await page.waitForTimeout(300);
    await hero.tap();
    await expect(page.getByTestId('views-over-time')).toBeVisible();
    expect((await seen()).atCapture).toMatch(/^no-post-layer /);
  });

  test('"← Posts": the transition starts from the post itself and the row morphs back, as on main', async ({ page }) => {
    const seen = await watchOpen(page);
    await page.addInitScript(() => {
      // Moving groups of the most recent transition only: cleared when a transition starts, filled at its ready.
      const w = window as unknown as { __groups: string[] | null };
      w.__groups = null;
      addEventListener('load', () =>
        setTimeout(() => {
          const orig = document.startViewTransition.bind(document);
          document.startViewTransition = ((arg: never) => {
            w.__groups = null;
            const t = orig(arg);
            void t.ready.then(() => {
              // A group whose box moves: its first and last keyframes differ (old and new positions are not the same).
              w.__groups = document
                .getAnimations()
                .map((a) => a.effect as KeyframeEffect | null)
                .filter((e) => e?.pseudoElement?.startsWith('::view-transition-group('))
                .filter((e) => {
                  const k = e!.getKeyframes();
                  return k.length > 1 && (k[0].transform !== k[k.length - 1].transform || k[0].width !== k[k.length - 1].width);
                })
                .map((e) => e!.pseudoElement!);
            });
            return t;
          }) as typeof document.startViewTransition;
        }, 0),
      );
    });
    await page.goto('/posts');
    await expect.poll(() => rows(page).count()).toBeGreaterThan(14);
    await page.waitForTimeout(300);
    const href = (await rows(page).first().getAttribute('href'))!;
    const id = href.split('/').pop()!;
    await rows(page).first().tap();
    await expect(page.getByTestId('views-over-time')).toBeVisible();
    await expect(page.locator('html')).not.toHaveAttribute('data-vt', /.*/);
    const groups = () => page.evaluate(() => (window as unknown as { __groups: string[] | null }).__groups);
    await expect.poll(groups).not.toBeNull(); // the open transition's
    await page.getByRole('link', { name: '← Posts' }).tap();
    await expect(page).toHaveURL(/\/posts$/);
    await expect.poll(async () => (await seen()).atCapture).toBe('post-layer outside-pages');
    // The leave transition's own groups (null until its ready): the row's thumbnail moves from the post back to the row.
    await expect.poll(groups).toContain(`::view-transition-group(th-${id})`);
    await expect(pageEl(page, 1)).toHaveAttribute('data-active', '');
    await expect.poll(() => page.locator('.swipe-post').count()).toBe(0);
  });

  test('history back after a pill tap shows the previous tab', async ({ page }) => {
    await page.goto('/');
    await growthReady(page);
    await tab(page, 'Posts').tap();
    await expect(page).toHaveURL(/\/posts$/);
    await expect(pageEl(page, 1)).toHaveAttribute('data-active', '');
    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
    await expect(pageEl(page, 0)).toHaveAttribute('data-active', '');
    await expect.poll(async () => Math.round((await pageEl(page, 0).boundingBox())!.x)).toBe(0);
    await expect(tab(page, 'Home')).toHaveAttribute('data-status', 'active');
    await page.goForward();
    await expect(page).toHaveURL(/\/posts$/);
    await expect(pageEl(page, 1)).toHaveAttribute('data-active', '');
    await expect.poll(async () => Math.round((await pageEl(page, 1).boundingBox())!.x)).toBe(0);
  });

  test('a pop to a post shows the post, and back from it shows the tab it left', async ({ page }) => {
    await page.goto('/posts');
    await growthReady(page);
    const first = rows(page).first();
    await expect(first).toBeVisible();
    await first.tap();
    await expect(page.getByTestId('views-over-time')).toBeVisible();
    await tab(page, 'Growth').tap();
    await expect(page).toHaveURL(/\/growth$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/posts\/[^/]+$/);
    await expect(page.getByTestId('views-over-time')).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/posts$/);
    await expect(pageEl(page, 1)).toHaveAttribute('data-active', '');
    await expect(rows(page).first()).toBeVisible();
  });

  test('clamps a remembered offset to the page height', async ({ page }) => {
    await page.goto('/posts');
    await expect.poll(() => rows(page).count()).toBeGreaterThan(14);
    await growthReady(page);
    await scrollTo(page, 700);
    await tab(page, 'Home').tap();
    await expect(page).toHaveURL(/\/$/);
    // While Posts is a neighbour its list gets shorter than the remembered offset allows.
    await page.addStyleTag({ content: '.swipe-page[data-i="1"] ul > li:nth-child(n+11) { display: none; }' });
    await expect.poll(async () => (await pageEl(page, 1).boundingBox())!.height).toBeLessThan(1500);
    const top = async () => (await pageEl(page, 1).boundingBox())!.y;
    const before = await top();
    await tab(page, 'Posts').tap();
    await expect(page).toHaveURL(/\/posts$/);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollHeight - innerHeight - Math.round(scrollY))).toBeLessThanOrEqual(1);
    // The neighbour was already placed at the clamped offset: the swap moves nothing.
    expect(Math.abs((await top()) - before)).toBeLessThanOrEqual(1.5);
  });

  test('inactive pages do not re-render on navigation', async ({ page }) => {
    await page.goto('/?swipe-test=1');
    await growthReady(page);
    const renders = () => page.evaluate(() => ((window as unknown as { __renders?: Record<string, number> }).__renders ?? {}).home ?? 0);
    // Let the first data arrive and settle.
    await expect.poll(renders).toBeGreaterThan(0);
    let last = -1;
    await expect
      .poll(async () => {
        const n = await renders();
        const stable = n === last;
        last = n;
        await page.waitForTimeout(600);
        return stable;
      })
      .toBe(true);
    await tab(page, 'Posts').tap();
    await expect(page).toHaveURL(/\/posts$/);
    await page.waitForTimeout(500);
    const atPosts = await renders();
    await tab(page, 'Growth').tap();
    await expect(page).toHaveURL(/\/growth$/);
    await page.waitForTimeout(500);
    expect(await renders()).toBe(atPosts);
  });
});

test.describe('swipe shell (renders)', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });

  test('the active page does not re-render for a background refetch with unchanged data', async ({ page }) => {
    await page.goto('/?swipe-test=1');
    await growthReady(page);
    const renders = () => page.evaluate(() => ((window as unknown as { __renders?: Record<string, number> }).__renders ?? {}).home ?? 0);
    await expect.poll(renders).toBeGreaterThan(0);
    let last = -1;
    await expect
      .poll(async () => {
        const n = await renders();
        const stable = n === last;
        last = n;
        await page.waitForTimeout(600);
        return stable;
      })
      .toBe(true);
    const before = await renders();
    await page.evaluate(async () => {
      const qc = (window as unknown as { __queryClient: { refetchQueries(o: { predicate: (q: { queryKey: unknown[] }) => boolean }): Promise<void> } }).__queryClient;
      // Growth's payload changes on every fetch (it would legitimately render); the others are byte-identical.
      await qc.refetchQueries({ predicate: (q) => ['posts', 'health', 'account-overview', 'goal'].includes(String(q.queryKey[0])) });
    });
    await page.waitForTimeout(500);
    expect(await renders()).toBe(before);
  });
});

test.describe('swipe shell (layout switch)', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });

  test('switches layout across 640px without losing the route', async ({ page }) => {
    await page.goto('/growth');
    await growthReady(page);
    await expect(page.locator('.swipe-page')).toHaveCount(3);
    await page.setViewportSize({ width: 800, height: 900 });
    await expect(page.locator('.swipe-page')).toHaveCount(0);
    await expect(page).toHaveURL(/\/growth$/);
    await expect(page.getByRole('heading', { name: 'Growth' })).toBeVisible();
    expect(await page.locator('main [style*="transform"]').count()).toBe(0);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator('.swipe-page')).toHaveCount(3);
    await expect(page).toHaveURL(/\/growth$/);
    await expect(pageEl(page, 2)).toHaveAttribute('data-active', '');
    await expect.poll(async () => Math.round((await pageEl(page, 2).boundingBox())!.x)).toBe(0);
    await expect(tab(page, 'Growth')).toHaveAttribute('data-status', 'active');
  });
});
