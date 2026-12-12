import { expect, test, type Page } from '@playwright/test';
import { Touches } from './helpers/touch';

test('surface set before paint', async ({ page }) => {
  // Record the first data-surface value seen from the earliest moment the document exists.
  await page.addInitScript(() => {
    localStorage.setItem('gd-surface', 'glass');
    const w = window as unknown as { __first?: string | null };
    const grab = () => {
      if (w.__first === undefined && document.documentElement.hasAttribute('data-surface'))
        w.__first = document.documentElement.getAttribute('data-surface');
    };
    new MutationObserver(grab).observe(document, { attributes: true, subtree: true, childList: true });
  });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  // Module scripts are deferred, so at DOMContentLoaded only the inline head script has run.
  expect(await page.evaluate(() => document.documentElement.dataset.surface)).toBe('glass');
  expect(await page.evaluate(() => (window as unknown as { __first?: string }).__first)).toBe('glass');
});

test('invalid stored surface falls back to depth', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('gd-surface', 'neon'));
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-surface', 'depth');
});

async function mockFirstPost(page: Page, thumbnailUrl: string | null) {
  const seen: unknown[] = [];
  await page.route('**/api/posts', async (route) => {
    const res = await route.fetch();
    const posts = (await res.json()) as Array<Record<string, unknown>>;
    if (posts[0]) posts[0].thumbnailUrl = thumbnailUrl;
    seen.push(posts[0]?.thumbnailUrl);
    await route.fulfill({ response: res, json: posts });
  });
  return seen;
}

test('glass backdrop falls back without a thumbnail', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('gd-surface', 'glass'));
  const seen = await mockFirstPost(page, null);
  await page.goto('/');
  // The fallback shows while posts are still loading, so wait for the mocked response to be handled.
  await expect.poll(() => seen.length).toBeGreaterThan(0);
  const backdrop = page.locator('.backdrop-fallback');
  await expect(backdrop).toBeVisible();
  await expect(backdrop).toHaveAttribute('aria-hidden', 'true');
  // The mock really served a null thumbnail for the first post.
  expect(seen.every((u) => u === null)).toBe(true);
  await expect(page.locator('.glass-backdrop img')).toHaveCount(0);
});

test('glass backdrop falls back when the thumbnail 404s', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('gd-surface', 'glass'));
  const seen = await mockFirstPost(page, '/missing-thumb.png');
  await page.route('**/missing-thumb.png', (route) => route.fulfill({ status: 404, body: 'nope' }));
  await page.goto('/');
  // Wait for the mocked posts response to be handled (the fallback is also visible while loading).
  await expect.poll(() => seen[0]).toBe('/missing-thumb.png');
  await expect(page.locator('.backdrop-fallback')).toBeVisible();
  await expect(page.locator('.glass-backdrop img')).toHaveCount(0);
});

test('reduced transparency makes glass solid', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('gd-surface', 'glass'));
  await page.goto('/');
  const tile = page.locator('.tile').first();
  await expect(tile).toBeVisible();
  expect(await tile.evaluate((e) => getComputedStyle(e).backdropFilter)).not.toBe('none');
  await page.emulateMedia({ contrast: 'more' });
  expect(await tile.evaluate((e) => getComputedStyle(e).backdropFilter)).toBe('none');
});

// ---------- Switcher (Task 17) ----------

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

test('long-press opens the gallery and Glass persists', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.locator('.tile').first()).toBeVisible();
  const spot = await emptySpot(page);
  expect(spot).not.toBeNull();
  await page.mouse.move(spot!.x, spot!.y);
  await page.mouse.down();
  await page.waitForTimeout(600);
  await page.mouse.up();
  const dialog = page.getByRole('dialog', { name: 'Surface style' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('radio')).toHaveCount(3);
  await dialog.getByRole('radio', { name: 'Frosted glass' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-surface', 'glass');
  await expect(dialog).toBeHidden();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-surface', 'glass');
});

test('long-press on a button does nothing', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  const refresh = page.getByRole('button', { name: /Refresh/ });
  const box = (await refresh.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(600);
  await page.mouse.up();
  await expect(page.getByRole('dialog', { name: 'Surface style' })).toHaveCount(0);
});

test('a short press and a drag do not open the gallery', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.locator('.tile').first()).toBeVisible();
  const spot = (await emptySpot(page))!;
  await page.mouse.move(spot.x, spot.y);
  await page.mouse.down();
  await page.waitForTimeout(200);
  await page.mouse.up();
  await page.mouse.down();
  await page.mouse.move(spot.x + 30, spot.y, { steps: 3 });
  await page.waitForTimeout(600);
  await page.mouse.up();
  await expect(page.getByRole('dialog', { name: 'Surface style' })).toHaveCount(0);
});

test('Style… opens from the keyboard and Escape returns focus', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  const opener = page.getByRole('button', { name: 'Display options' });
  await opener.focus();
  await expect(opener).toBeFocused();
  await expect(opener).toHaveAttribute('aria-expanded', 'false');
  await page.keyboard.press('Enter');
  await expect(opener).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('menu')).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('menuitem', { name: 'Style…' })).toBeFocused();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Surface style' });
  await expect(dialog).toBeVisible();
  expect(await page.evaluate(() => !!document.activeElement?.closest('[role=dialog]'))).toBe(true);
  // Focus stays trapped on Tab.
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => !!document.activeElement?.closest('[role=dialog]'))).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test('hint shows once', async ({ page }) => {
  await page.goto('/');
  const hint = page.getByRole('status').filter({ hasText: 'press and hold the background' });
  await expect(hint).toBeVisible();
  await expect(hint).toContainText('Tip: press and hold the background to change the style.');
  await hint.getByRole('button', { name: 'Dismiss' }).click();
  await expect(hint).toHaveCount(0);
  await page.reload();
  await expect(page.locator('.tile').first()).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'press and hold the background' })).toHaveCount(0);
});

test('switching away from spotlight clears the light and applies live', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => localStorage.setItem('gd-surface', 'spotlight'));
  await page.goto('/');
  const tile = page.locator('.tile').first();
  await expect(tile).toBeVisible();
  // Re-aim on every attempt: the tile can still be laying out when first measured.
  await expect
    .poll(async () => {
      const box = await tile.boundingBox();
      if (!box) return '';
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 4 });
      return tile.evaluate((el) => (el as HTMLElement).style.getPropertyValue('--edge'));
    })
    .not.toBe('');
  await page.getByRole('button', { name: 'Display options' }).click();
  await page.getByRole('menuitem', { name: 'Style…' }).click();
  await page.getByRole('radio', { name: 'Soft depth' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-surface', 'depth');
  const n = await page.locator('.tile').count();
  await expect
    .poll(() => page.locator('.tile').evaluateAll((els) => els.map((e) => (e as HTMLElement).style.getPropertyValue('--edge'))))
    .toEqual(Array(n).fill(''));
});

test('mouse hold: selection and context menu are suppressed only around a press', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.locator('.tile').first()).toBeVisible();
  const ctxMenu = () =>
    page.evaluate(() => {
      const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
      document.querySelector('main')!.dispatchEvent(e);
      return e.defaultPrevented;
    });
  const sel = () => page.evaluate(() => getComputedStyle(document.querySelector('main')!).userSelect);
  // Idle: normal behaviour.
  expect(await ctxMenu()).toBe(false);
  expect(await sel()).not.toBe('none');
  // Pending press: no selection, context menu prevented.
  const spot = (await emptySpot(page))!;
  await page.mouse.move(spot.x, spot.y);
  await page.mouse.down();
  await page.waitForTimeout(150);
  expect(await sel()).toBe('none');
  expect(await ctxMenu()).toBe(true);
  // After the hold fired (still pressed): still prevented.
  await page.waitForTimeout(450);
  await expect(page.getByRole('dialog', { name: 'Surface style' })).toBeVisible();
  expect(await ctxMenu()).toBe(true);
  await page.mouse.up();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Surface style' })).toHaveCount(0);
  await page.waitForTimeout(500);
  // Released: back to normal.
  expect(await ctxMenu()).toBe(false);
  expect(await sel()).not.toBe('none');
});

test.describe('touch hold (phone)', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });

  test('a touch hold on the empty background blocks a selection start; selection works with no press pending', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.tile').first()).toBeVisible();
    await page.waitForTimeout(1500);
    // The documented long-press spot: empty page background, here a container with a big subtree (more than the
    // 40 descendants that still get the scoped no-select style), so only the selectstart guard can stop a selection.
    const find = () =>
      page.evaluate(() => {
        const main = document.querySelector('main')!;
        const r = main.getBoundingClientRect();
        for (let y = Math.max(r.top, 0) + 4; y < Math.min(r.bottom, innerHeight) - 120; y += 8) {
          for (let x = 40; x < innerWidth - 40; x += 8) {
            const el = document.elementFromPoint(x, y);
            // Clear of anything interactive within 12 px: Chromium's touch adjustment snaps a touch to a nearby link.
            const clear = [-12, 0, 12].every((dx) => [-12, 0, 12].every((dy) => {
              const n = document.elementFromPoint(x + dx, y + dy);
              return !!n && main.contains(n) && !n.closest('.tile, a, button, [role=group], svg, canvas, input, header');
            }));
            if (el && clear && el.getElementsByTagName('*').length > 40) return { x, y };
          }
        }
        return null;
      });
    // The page settles (data, entrance) before the spot is trusted: the same spot twice, 500 ms apart.
    let spot: { x: number; y: number } | null = null;
    await expect
      .poll(async () => {
        const a = await find();
        await page.waitForTimeout(500);
        const b = await find();
        spot = b;
        return a !== null && b !== null && a.x === b.x && a.y === b.y;
      })
      .toBe(true);
    expect(spot, 'an empty background spot on a big container').not.toBeNull();
    // Record every selectstart and whether it was prevented (listener on window, after the app's own on the root).
    await page.evaluate(() => {
      const w = window as unknown as { __ss: string[] };
      w.__ss = [];
      window.addEventListener('selectstart', (e) => {
        if (e.isTrusted) w.__ss.push(`${e.defaultPrevented} ${(e.target as Node).nodeName} inRoot=${!!document.querySelector('.page-root')?.contains(e.target as Node)}`);
      });
    });
    // A selectstart on the element under the finger (once the gallery covers it, on the page's main).
    const synthetic = (onMain = false) =>
      page.evaluate(({ x, y, onMain }) => {
        const e = new Event('selectstart', { bubbles: true, cancelable: true });
        (onMain ? document.querySelector('main')! : document.elementFromPoint(x, y)!).dispatchEvent(e);
        return e.defaultPrevented;
      }, { ...spot!, onMain });
    const collapsed = () => page.evaluate(() => getSelection()?.isCollapsed ?? true);
    expect(await synthetic(), 'idle: a selection start is not blocked').toBe(false);

    const t = await Touches.on(page);
    await t.down(spot!);
    await t.pause(150);
    await expect(page.locator('.page-root')).toHaveAttribute('data-pressing', 'true');
    expect(await synthetic(), 'pending touch press on a big container: selectstart is prevented').toBe(true);
    await t.pause(600);
    await expect(page.getByRole('dialog', { name: 'Surface style' })).toBeVisible();
    expect(await synthetic(true), 'after the hold fired, finger still down: still prevented on the page').toBe(true);
    expect(await collapsed(), 'no selection was made by the hold').toBe(true);
    await t.up();
    // Any real selectstart the browser fired during the hold was prevented too.
    const real = await page.evaluate(() => (window as unknown as { __ss: string[] }).__ss);
    expect(real.filter((r) => r.startsWith('false')), `real selectstart events during the hold: ${real.join(', ')}`).toEqual([]);
    expect(await collapsed()).toBe(true);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Surface style' })).toHaveCount(0);
    await page.waitForTimeout(600);

    // No press pending: selection is not blocked, by a selectstart or programmatically.
    expect(await synthetic(), 'released: a selection start is not blocked').toBe(false);
    const selected = await page.evaluate(() => {
      const el = [...document.querySelectorAll('main p, main h1, main h2, main span')].find((e) => (e.textContent ?? '').trim().length > 3)!;
      getSelection()!.selectAllChildren(el);
      return getSelection()!.toString().length;
    });
    expect(selected).toBeGreaterThan(0);
    await page.waitForTimeout(100);
    expect(await collapsed(), 'a programmatic selection stays').toBe(false);
  });
});

test('hint: live region is mounted empty first, pauses on hover, focus moves on dismiss', async ({ page }) => {
  await page.addInitScript(() => {
    // Record whether a status node ever existed without text before the tip text arrived.
    const w = window as unknown as { __emptyStatus?: boolean };
    const wasEmpty = new WeakSet<Element>();
    new MutationObserver(() => {
      for (const el of document.querySelectorAll('[role=status]')) {
        if (!el.textContent) wasEmpty.add(el);
        else if (el.textContent.includes('press and hold') && wasEmpty.has(el)) w.__emptyStatus = true;
      }
    }).observe(document, { childList: true, subtree: true, characterData: true });
  });
  await page.goto('/');
  const hint = page.getByRole('status').filter({ hasText: 'press and hold the background' });
  await expect(hint).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __emptyStatus?: boolean }).__emptyStatus)).toBe(true);
  // Hovering holds the timer: still there after the 8s window.
  await hint.hover();
  await page.waitForTimeout(8600);
  await expect(hint).toBeVisible();
  // Leaving resumes it.
  await page.mouse.move(700, 300);
  await expect(hint).toHaveCount(0, { timeout: 10000 });
  // Dismiss with focus on the button sends focus to main, not body.
  await page.evaluate(() => localStorage.removeItem('gd-surface-hint'));
  await page.reload();
  const again = page.getByRole('status').filter({ hasText: 'press and hold the background' });
  await expect(again).toBeVisible();
  await again.getByRole('button', { name: 'Dismiss' }).focus();
  await page.keyboard.press('Enter');
  await expect(again).toHaveCount(0);
  expect(await page.evaluate(() => document.activeElement?.tagName)).toBe('MAIN');
});
