// Turn a Scene into a PNG under docs/showcase/: capture the screens, build the template, screenshot it at 2x.
import { readFileSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { ROOT, captureShot } from './capture';
import { resolveCallout, type Scene, type Scheme } from './scenes';
import { COVER_SIZE, coverHtml, desktopPointOnCover } from './templates';

const OUT_DIR = path.join(ROOT, 'docs/showcase');
const MAX_BYTES = 400 * 1024;
const DESKTOP_WIDTH = 1440;

const dataUri = (file: string) => `data:image/png;base64,${readFileSync(file).toString('base64')}`;

async function renderCover(scene: Scene, port: number): Promise<{ html: string }> {
  const [desktop, mobile] = scene.shots;
  if (!desktop || !mobile) throw new Error('Showcase: cover needs a desktop and a mobile shot');
  const d = await captureShot(desktop, scene.callouts, port);
  const m = await captureShot(mobile, [], port);
  const pills = scene.callouts.map((c, i) => resolveCallout(c, d.texts[i] ?? ''));
  const targets = d.targets.map((t) => desktopPointOnCover(t, DESKTOP_WIDTH));
  return { html: coverHtml({ desktopImg: dataUri(d.png), mobileImg: dataUri(m.png), pills, targets }) };
}

/** Shrink a PNG in place when it is over the size budget (palette quantisation). */
async function fitBudget(file: string): Promise<void> {
  if (statSync(file).size <= MAX_BYTES) return;
  const sharp = (await import('sharp')).default;
  const buf = await sharp(file).png({ palette: true, quality: 95, effort: 10 }).toBuffer();
  writeFileSync(file, buf);
}

export async function renderScene(scene: Scene, scheme: Scheme, port: number): Promise<string> {
  if (!scene.schemes.includes(scheme)) throw new Error(`Showcase: scene ${scene.id} has no ${scheme} version`);
  const built = scene.kind === 'cover' ? await renderCover(scene, port) : null;
  if (!built) throw new Error(`Showcase: no template for scene kind "${scene.kind}" yet`);

  mkdirSync(OUT_DIR, { recursive: true });
  const out = path.join(OUT_DIR, scene.kind === 'cover' ? 'cover.png' : `${scene.id}-${scheme}.png`);
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: COVER_SIZE, deviceScaleFactor: 2 });
    await page.setContent(built.html, { waitUntil: 'load' });
    await page.screenshot({ path: out, clip: { x: 0, y: 0, ...COVER_SIZE } });
  } finally {
    await browser.close();
  }
  await fitBudget(out);
  return out;
}
