// Open one demo screen in Playwright, save a raw screenshot, and report where each callout's target sits.
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';
import type { Callout, Shot } from './scenes';

export const ROOT = path.resolve(import.meta.dirname, '../..');
const RAW_DIR = path.join(ROOT, '.showcase-raw');

const VIEWPORTS = { desktop: { width: 1440, height: 900 }, mobile: { width: 390, height: 844 } } as const;

export type Captured = {
  png: string;
  /** One per callout: target point in CSS px of the viewport. */
  targets: { x: number; y: number }[];
  /** One per callout: the matched element's text, for callouts that read a value off the page. */
  texts: string[];
};

export async function captureShot(shot: Shot, callouts: Callout[], port: number): Promise<Captured> {
  mkdirSync(RAW_DIR, { recursive: true });
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({
      viewport: VIEWPORTS[shot.viewport],
      deviceScaleFactor: 2,
      colorScheme: shot.scheme,
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    // Hide the "switch surface" tip toast before the app boots.
    await page.addInitScript(() => localStorage.setItem('gd-surface-hint', '1'));
    await page.goto(`http://localhost:${port}${shot.route}`, { waitUntil: 'networkidle' });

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
      targets.push({ x: box.x + box.width * fx, y: box.y + box.height * fy });
      texts.push((await loc.innerText().catch(() => '')) ?? '');
    }
    const png = path.join(RAW_DIR, `${shot.id}.png`);
    await page.screenshot({ path: png, fullPage: shot.fullPage ?? false });
    return { png, targets, texts };
  } finally {
    await browser.close();
  }
}
