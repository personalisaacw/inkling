import { expect, test } from '@playwright/test';

const hero = 'section[aria-labelledby^="latest-heading "]';

test.describe('weekly goal: console', () => {
  test('no console errors or warnings on Home and /goal', async ({ page }) => {
    const logs: string[] = [];
    page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && logs.push(m.text()));
    page.on('pageerror', (e) => logs.push(e.message));
    await page.goto('/');
    await expect(page.locator('[data-goal-tile]')).toBeVisible();
    await expect(page.locator('.stagger[data-staggered]')).toBeAttached();
    await page.goto('/goal');
    await expect(page.getByText(/of \d+ finished/)).toBeVisible();
    expect(logs).toEqual([]);
  });
});

test.describe('weekly goal: Home tile', () => {
  test('desktop: first tile in the sticky right column, top aligned with the first post card', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    const tile = page.locator('[data-goal-tile]');
    await expect(tile).toBeVisible();
    await expect(page.locator('.stagger[data-staggered]')).toBeAttached();
    const t = (await tile.boundingBox())!;
    const h = (await page.locator(hero).boundingBox())!;
    expect(Math.abs(t.y - h.y)).toBeLessThanOrEqual(1);
    expect(t.x).toBeGreaterThan(h.x + h.width);
    const column = page.locator('[data-support-column]');
    expect(await column.evaluate((el) => getComputedStyle(el).position)).toBe('sticky');
    expect(await column.evaluate((el) => el.firstElementChild?.hasAttribute('data-goal-tile'))).toBe(true);
    await expect(tile).toContainText('Posts this week');
    await expect(tile.getByRole('link', { name: /^Posts this week:/ })).toBeVisible();
  });

  test('phone: pinned above the first post card', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    const tile = page.locator('[data-goal-tile]');
    await expect(tile).toBeVisible();
    await expect(page.locator('.stagger[data-staggered]')).toBeAttached();
    const t = (await tile.boundingBox())!;
    const h = (await page.locator(hero).boundingBox())!;
    expect(t.y).toBeLessThan(h.y);
  });

  test('copy guard: no streak wording or exclamation marks', async ({ page }) => {
    await page.goto('/');
    const tile = page.locator('[data-goal-tile]');
    await expect(tile).toBeVisible();
    expect(await tile.innerText()).not.toMatch(/streak|!/i);
  });

  test('editing: the sheet saves and the pending change shows in the tile', async ({ page }) => {
    await page.goto('/');
    const tile = page.locator('[data-goal-tile]');
    await tile.getByRole('button', { name: 'Edit goal' }).click();
    const dialog = page.getByRole('dialog', { name: 'Weekly posting goal' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Increase goal' }).click();
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog).toBeHidden();
    await expect(tile.getByText(/^\d+ from Mon \d+ \w+$/)).toBeVisible();
  });

  test('editing: opening the sheet shows the pending target and Save keeps it', async ({ page }) => {
    await page.goto('/');
    const tile = page.locator('[data-goal-tile]');
    const dialog = page.getByRole('dialog', { name: 'Weekly posting goal' });
    const pending = tile.getByText(/^\d+ from Mon \d+ \w+$/);
    if (!(await pending.isVisible())) {
      await tile.getByRole('button', { name: 'Edit goal' }).click();
      await dialog.getByRole('button', { name: 'Increase goal' }).click();
      await dialog.getByRole('button', { name: 'Save' }).click();
      await expect(dialog).toBeHidden();
    }
    await expect(pending).toBeVisible();
    const before = await pending.innerText();
    await tile.getByRole('button', { name: 'Edit goal' }).click();
    await expect(dialog.getByLabel('Posts per week')).toHaveValue(before.split(' ')[0]);
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog).toBeHidden();
    await expect(pending).toHaveText(before);
  });

  test('navigation: the tile body opens the calendar', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    const tile = page.locator('[data-goal-tile]');
    await expect(page.locator('.stagger[data-staggered]')).toBeAttached();
    const b = (await tile.boundingBox())!;
    await page.mouse.click(b.x + b.width / 2, b.y + b.height - 12);
    await expect(page).toHaveURL(/\/goal$/);
  });

  test('press feedback: pressing the tile body scales it, pressing Edit goal does not', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    const tile = page.locator('[data-goal-tile]');
    await expect(page.locator('.stagger[data-staggered]')).toBeAttached();
    const scale = () => tile.evaluate((el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).a);
    const b = (await tile.boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + b.height - 12);
    await page.mouse.down();
    await expect.poll(scale).toBeCloseTo(0.97, 2);
    await page.mouse.move(0, 0);
    await page.mouse.up();
    await expect.poll(scale).toBe(1);
    const e = (await tile.getByRole('button', { name: 'Edit goal' }).boundingBox())!;
    await page.mouse.move(e.x + e.width / 2, e.y + e.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(400);
    expect(await scale()).toBe(1);
    await page.mouse.up();
  });

  test('reduced motion: pressing the tile does not scale or transition it', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    const tile = page.locator('[data-goal-tile]');
    await expect(tile).toBeVisible();
    await expect(page.locator('.stagger[data-staggered]')).toBeAttached();
    const b = (await tile.boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + b.height - 12);
    await page.mouse.down();
    await page.waitForTimeout(400);
    expect(await tile.evaluate((el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).a)).toBe(1);
    expect(await tile.evaluate((el) => getComputedStyle(el).transitionDuration)).toBe('0s');
    await page.mouse.up();
  });
});

function monthKey(offset = 0): string {
  const d = new Date();
  const t = new Date(d.getFullYear(), d.getMonth() + offset, 1);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}`;
}
const titleOf = (key: string) => {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
};

test.describe('weekly goal: calendar', () => {
  test('default month: heading is the current month, next is disabled', async ({ page }) => {
    await page.goto('/goal');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(titleOf(monthKey()));
    await expect(page.getByRole('button', { name: 'Next month' })).toBeDisabled();
    await expect(page.getByRole('link', { name: 'Home', exact: true }).first()).toBeVisible();
  });

  test('nav pill keeps Home selected', async ({ page }) => {
    await page.goto('/goal');
    await expect(page.getByRole('navigation', { name: 'Primary' }).getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
  });

  test('header goal button and summary row', async ({ page }) => {
    await page.goto('/goal');
    await expect(page.getByRole('button', { name: /^Goal \d+ a week/ })).toBeVisible();
    await expect(page.getByText('Weeks met in a row')).toBeVisible();
    await expect(page.getByText('Posts this month')).toBeVisible();
    await expect(page.getByText('Weeks met this month')).toBeVisible();
    await expect(page.getByText(/of \d+ finished/)).toBeVisible();
  });

  test('header goal button opens the edit sheet', async ({ page }) => {
    await page.goto('/goal');
    await page.getByRole('button', { name: /^Goal \d+ a week/ }).click();
    await expect(page.getByRole('dialog', { name: 'Weekly posting goal' })).toBeVisible();
  });

  test('previous month updates the URL', async ({ page }) => {
    await page.goto('/goal');
    await page.getByRole('button', { name: 'Previous month' }).click();
    await expect(page).toHaveURL(new RegExp(`m=${monthKey(-1)}`));
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(titleOf(monthKey(-1)));
  });

  test('not tracked: weeks before capture read Not tracked with a dashed outline', async ({ page }) => {
    const g = (await (await page.request.get('/api/goal?tz=America/Toronto')).json()) as { firstTrackedWeek: string };
    const [y, m, d] = g.firstTrackedWeek.split('-').map(Number);
    const before = new Date(Date.UTC(y, m - 1, d - 7));
    const key = `${before.getUTCFullYear()}-${String(before.getUTCMonth() + 1).padStart(2, '0')}`;
    await page.goto(`/goal?m=${key}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(titleOf(key));
    await expect(page.getByRole('cell', { name: /^Week of \d+ \w+: not tracked$/ }).first()).toBeVisible();
    const cell = page.locator('td[data-tracked="false"]').first();
    await expect(cell).toBeVisible();
    const style = await cell.evaluate((el) => `${getComputedStyle(el).outlineStyle} ${getComputedStyle(el).borderStyle}`);
    expect(style).toContain('dashed');
  });

  test('show as table: one row per week with the status in words', async ({ page }) => {
    await page.goto('/goal');
    await expect(page.locator('table[data-view="grid"] tbody tr').first()).toBeVisible();
    const weeks = await page.locator('table[data-view="grid"] tbody tr').count();
    await page.getByRole('button', { name: 'Show as table' }).click();
    const rows = page.locator('table[data-view="table"] tbody tr');
    await expect(rows).toHaveCount(weeks);
    await expect(page.locator('table[data-view="table"]')).toContainText(/Met|In progress|Missed|Upcoming|No goal|Not tracked/);
    await page.getByRole('button', { name: 'Show as calendar' }).click();
    await expect(page.locator('table[data-view="grid"]')).toBeVisible();
  });

  test('accessible names: day cells and week results', async ({ page }) => {
    await page.goto('/goal?m=' + monthKey());
    await expect(page.getByRole('cell', { name: /^\w+day \d+ \w+, \d+ posts?$/ }).first()).toBeVisible();
    await expect(page.getByRole('cell', { name: /^Week of \d+ \w+: /, exact: false }).first()).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'Monday' })).toBeVisible();
  });

  test('bad month: shows the error with a retry, not a crash', async ({ page }) => {
    await page.goto('/goal?m=2026-13');
    await expect(page.getByRole('button', { name: /retry|try again/i })).toBeVisible({ timeout: 15_000 });
  });

  test('copy guard: no streak wording or exclamation marks', async ({ page }) => {
    await page.goto('/goal');
    await expect(page.getByText(/of \d+ finished/)).toBeVisible();
    expect(await page.locator('main').innerText()).not.toMatch(/streak|!/i);
  });

  test('phone: pill above N/T, no horizontal overflow in grid or table', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/goal');
    await expect(page.getByText(/of \d+ finished/)).toBeVisible();
    const res = page.locator('[data-week-result]:has(.cal-pill:not(:empty)):has(.cal-short:not(:empty))').first();
    const pill = (await res.locator('.cal-pill').boundingBox())!;
    const short = (await res.locator('.cal-short').boundingBox())!;
    expect(pill.y + pill.height).toBeLessThanOrEqual(short.y + 1);
    const fits = (sel: string) => page.locator(sel).evaluate((el) => el.scrollWidth <= el.clientWidth);
    expect(await fits('table[data-view="grid"]')).toBe(true);
    await page.getByRole('button', { name: 'Show as table' }).click();
    expect(await fits('table[data-view="table"]')).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });

  test('no goal ever set: grid shows No goal and the header says Set goal', async ({ page }) => {
    const base = (await (await page.request.get('/api/goal/month?tz=America/Toronto')).json()) as { weeks: { total: number; target: number | null; status: string }[] };
    const weeks = base.weeks.map((w) => ({ ...w, target: null, status: w.status === 'not_tracked' || w.status === 'future' ? w.status : 'no_goal' }));
    await page.route('**/api/goal/month*', (r) => r.fulfill({ json: { ...base, weeks, summary: { posts: 0, weeksMet: 0, weeksCounted: 0 }, streak: 0 } }));
    const goal = (await (await page.request.get('/api/goal?tz=America/Toronto')).json()) as object;
    await page.route('**/api/goal?*', (r) => r.fulfill({ json: { ...goal, target: null, pending: null, streak: 0 } }));
    await page.goto('/goal');
    await expect(page.getByRole('button', { name: 'Set goal' })).toBeVisible();
    await expect(page.getByRole('cell', { name: /: no goal$/ }).first()).toBeVisible();
  });

  test('no goal ever set: the Home tile body still opens the calendar, Set goal opens the sheet', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const goal = (await (await page.request.get('/api/goal?tz=America/Toronto')).json()) as object;
    await page.route('**/api/goal?*', (r) => r.fulfill({ json: { ...goal, target: null, pending: null, streak: 0 } }));
    await page.goto('/');
    const tile = page.locator('[data-goal-tile]');
    await expect(tile.getByRole('link', { name: /Open calendar$/ })).toBeVisible();
    await expect(page.locator('.stagger[data-staggered]')).toBeAttached();
    await tile.getByRole('button', { name: 'Set goal' }).click();
    await expect(page.getByRole('dialog', { name: 'Weekly posting goal' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Weekly posting goal' })).toBeHidden();
    const b = (await tile.boundingBox())!;
    await page.mouse.click(b.x + b.width / 2, b.y + b.height - 8);
    await expect(page).toHaveURL(/\/goal$/);
  });

  test('loading: a skeleton shows while the month loads', async ({ page }) => {
    await page.route('**/api/goal/month*', async (r) => {
      await new Promise((res) => setTimeout(res, 1500));
      await r.continue();
    });
    await page.goto('/goal');
    await expect(page.getByRole('status').getByText('Loading')).toBeAttached();
    await expect(page.getByText(/of \d+ finished/)).toBeVisible({ timeout: 10_000 });
  });
});

test.describe('weekly goal: phone mini capsule', () => {
  const capsule = '[data-goal-capsule]';
  const tileBottom = (page: import('@playwright/test').Page) =>
    page.locator('[data-goal-tile]').evaluate((el) => el.getBoundingClientRect().bottom + window.scrollY);
  const shown = (page: import('@playwright/test').Page) =>
    page.locator(capsule).evaluate((el) => Number(getComputedStyle(el).opacity));

  test('hidden at the top, shown after the tile leaves, hidden again at the top', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await expect(page.locator('.stagger[data-staggered]')).toBeAttached();
    const c = page.locator(capsule);
    await expect(c).toHaveClass(/is-hidden/);
    expect(await shown(page)).toBe(0);
    await expect(c).toHaveAttribute('aria-hidden', 'true');
    expect(await c.evaluate((el) => el.hasAttribute('inert'))).toBe(true);

    const y = await tileBottom(page);
    await page.evaluate((v) => window.scrollTo(0, v + 10), y);
    await expect(c).toHaveClass(/is-shown/);
    await expect.poll(() => shown(page), { timeout: 500 }).toBe(1);
    expect(await c.evaluate((el) => el.hasAttribute('inert'))).toBe(false);
    await expect(c).not.toHaveAttribute('aria-hidden', 'true');
    const b = (await c.boundingBox())!;
    expect(Math.abs(b.x - (390 - (b.x + b.width)))).toBeLessThanOrEqual(1);
    expect(b.y).toBeLessThanOrEqual(10 + 1 + 1);
    expect(b.y).toBeGreaterThanOrEqual(0);

    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(c).toHaveClass(/is-hidden/);
    await expect.poll(() => shown(page)).toBe(0);
  });

  test('glass surface on phones: the capsule has no glass of its own', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('gd-surface', 'glass'));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await expect(page.locator('.stagger[data-staggered]')).toBeAttached();
    await page.evaluate((v) => window.scrollTo(0, v + 10), await tileBottom(page));
    await expect(page.locator(capsule)).toHaveClass(/is-shown/);
    expect(await page.locator(capsule).evaluate((el) => getComputedStyle(el).backdropFilter)).toBe('none');
  });

  test('glass surface on a 320px phone: the capsule clears the wordmark', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('gd-surface', 'glass'));
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto('/');
    await expect(page.locator('.stagger[data-staggered]')).toBeAttached();
    await page.evaluate((v) => window.scrollTo(0, v + 10), await tileBottom(page));
    await expect(page.locator(capsule)).toHaveClass(/is-shown/);
    await expect.poll(() => shown(page)).toBe(1);
    await expect(page.locator(`${capsule} .goal-capsule-label`)).toBeHidden();
    const c = (await page.locator(capsule).boundingBox())!;
    const l = (await page.locator('header a[href="/"]').boundingBox())!;
    const overlap = c.x < l.x + l.width && l.x < c.x + c.width && c.y < l.y + l.height && l.y < c.y + c.height;
    expect(overlap).toBe(false);
  });

  test('clicking it opens the calendar', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await expect(page.locator('.stagger[data-staggered]')).toBeAttached();
    await page.evaluate((v) => window.scrollTo(0, v + 10), await tileBottom(page));
    await expect.poll(() => shown(page)).toBe(1);
    await page.locator(capsule).click();
    await expect(page).toHaveURL(/\/goal$/);
  });

  test('short page: never shows', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 4000 });
    await page.goto('/');
    await expect(page.locator('.stagger[data-staggered]')).toBeAttached();
    // Home grows with every tracked post, so size the viewport to the page: it must not scroll at all.
    const full = await page.evaluate(() => document.documentElement.scrollHeight);
    await page.setViewportSize({ width: 390, height: full + 200 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight)).toBe(true);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.waitForTimeout(500);
    expect(await shown(page)).toBe(0);
  });

  test('wide screen: not shown', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await expect(page.locator('.stagger[data-staggered]')).toBeAttached();
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.waitForTimeout(500);
    expect(await page.locator(capsule).count()).toBe(0);
  });

  test('no goal: never shows', async ({ page }) => {
    const goal = (await (await page.request.get('/api/goal?tz=America/Toronto')).json()) as object;
    await page.route('**/api/goal?*', (r) => r.fulfill({ json: { ...goal, target: null, pending: null, streak: 0 } }));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await expect(page.locator('.stagger[data-staggered]')).toBeAttached();
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.waitForTimeout(500);
    expect(await page.locator(capsule).count()).toBe(0);
  });

  test('leaving Home removes it', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await expect(page.locator(capsule)).toBeAttached();
    await page.goto('/posts');
    await expect(page.locator(capsule)).toHaveCount(0);
  });

  test('reduced motion: the transition is instant', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await expect(page.locator('.stagger[data-staggered]')).toBeAttached();
    await page.evaluate((v) => window.scrollTo(0, v + 10), await tileBottom(page));
    await expect(page.locator(capsule)).toHaveClass(/is-shown/);
    expect(await page.locator(capsule).evaluate((el) => getComputedStyle(el).transitionDuration)).toBe('0s');
  });
});
