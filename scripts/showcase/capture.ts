// Open one demo screen in Playwright, save a raw screenshot, and report where each callout's target sits.
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { scenarioError, type Callout, type Scheme, type Shot } from './scenes';

export const ROOT = path.resolve(import.meta.dirname, '../..');
const RAW_DIR = path.join(ROOT, '.showcase-raw');

export const VIEWPORTS = {
  desktop: { width: 1440, height: 900 },
  cover: { width: 1440, height: 680 },
  laptop: { width: 1100, height: 770 },
  mobile: { width: 390, height: 844 },
  phone: { width: 390, height: 960 },
  phoneShort: { width: 390, height: 620 },
} as const;

export type Captured = {
  png: string;
  /** One per callout: target point in CSS px of the viewport. */
  targets: { x: number; y: number }[];
  /** One per callout: the matched element's text, for callouts that read a value off the page. */
  texts: string[];
};

/** Fail fast when the running demo server was not seeded with the scenario this shot needs. */
async function assertScenario(shot: Shot, port: number): Promise<void> {
  const res = await fetch(`http://localhost:${port}/api/posts`);
  const posts = (await res.json()) as { id: string; postedAt: number }[];
  const problem = scenarioError(posts, shot.scenario);
  if (problem) throw new Error(`${problem} (shot ${shot.id}, port ${port})`);
}

export async function captureShot(shot: Shot, callouts: Callout[], port: number, scheme: Scheme): Promise<Captured> {
  await assertScenario(shot, port);
  mkdirSync(RAW_DIR, { recursive: true });
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({
      viewport: VIEWPORTS[shot.viewport],
      deviceScaleFactor: 2,
      colorScheme: scheme,
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    // Hide the "switch surface" tip toast before the app boots.
    await page.addInitScript(() => localStorage.setItem('gd-surface-hint', '1'));
    await page.goto(`http://localhost:${port}${shot.route}`, { waitUntil: 'networkidle' });

    for (const entry of shot.click ?? []) {
      const optional = entry.startsWith('?');
      const name = optional ? entry.slice(1) : entry;
      const button = page.getByRole('button', { name }).first();
      if (optional && !(await button.isVisible())) continue;
      await button.click({ timeout: 10_000 }).catch(() => {
        throw new Error(`Showcase: no button named "${name}" on ${shot.route}`);
      });
      await page.waitForTimeout(600);
    }
    if (shot.scrollY) await page.evaluate(`window.scrollTo(0, ${Number(shot.scrollY)})`);

    for (const sel of shot.hide ?? []) {
      await page.addStyleTag({ content: `${sel} { visibility: hidden !important; }` });
    }

    const targets: Captured['targets'] = [];
    const texts: string[] = [];
    for (const c of callouts) {
      const loc = page.locator(c.selector).first();
      try {
        await loc.waitFor({ state: 'visible', timeout: 10_000 });
      } catch {
        throw new Error(`Showcase: selector not found: ${c.selector} on ${shot.route}`);
      }
    }
    // Let entry animations and chart drawing settle before measuring and shooting.
    await page.waitForTimeout(2000);
    for (const c of callouts) {
      const loc = page.locator(c.selector).first();
      const box = await loc.boundingBox();
      if (!box) throw new Error(`Showcase: selector not found: ${c.selector} on ${shot.route}`);
      const [fx, fy] = c.at ?? [0.5, 0.5];
      targets.push({ x: box.x + box.width * fx + (c.offset?.[0] ?? 0), y: box.y + box.height * fy + (c.offset?.[1] ?? 0) });
      texts.push((await loc.innerText().catch(() => '')) ?? '');
    }
    const png = path.join(RAW_DIR, `${shot.id}-${scheme}.png`);
    await page.screenshot({ path: png });
    return { png, targets, texts };
  } finally {
    await browser.close();
  }
}
