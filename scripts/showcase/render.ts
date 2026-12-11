// Turn a Scene into a PNG under docs/showcase/: capture the screens, build the template, screenshot it at 2x.
import { readFileSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { ROOT, VIEWPORTS, captureShot } from './capture';
import { resolveCallout, type Scene, type Scheme } from './scenes';
import { canvasSize, coverHtml, desktopPointOnCover, tourHtml } from './templates';

const OUT_DIR = path.join(ROOT, 'docs/showcase');
const MAX_BYTES = 400 * 1024;
const DESKTOP_WIDTH = 1440;

const dataUri = (file: string) => `data:image/png;base64,${readFileSync(file).toString('base64')}`;

async function renderCover(scene: Scene, scheme: Scheme, port: number): Promise<{ html: string }> {
  const [desktop, mobile] = scene.shots;
  if (!desktop || !mobile) throw new Error('Showcase: cover needs a desktop and a mobile shot');
  const d = await captureShot(desktop, scene.callouts, port, scheme);
  const m = await captureShot(mobile, [], port, scheme);
  const pills = scene.callouts.map((c, i) => resolveCallout(c, d.texts[i] ?? ''));
  const targets = d.targets.map((t) => desktopPointOnCover(t, DESKTOP_WIDTH));
  return { html: coverHtml({ desktopImg: dataUri(d.png), mobileImg: dataUri(m.png), pills, targets }) };
}

async function renderTour(scene: Scene, scheme: Scheme, port: number): Promise<{ html: string }> {
  const shot = scene.shots[0];
  if (!shot || (scene.kind !== 'phone' && scene.kind !== 'laptop')) throw new Error(`Showcase: scene ${scene.id} is not a tour scene`);
  const c = await captureShot(shot, scene.callouts, port, scheme);
  const pills = scene.callouts.map((co, i) => resolveCallout(co, c.texts[i] ?? ''));
  const html = tourHtml({
    kind: scene.kind,
    scheme,
    img: dataUri(c.png),
    imgSize: VIEWPORTS[shot.viewport],
    pills,
    targets: c.targets,
    pillShifts: scene.callouts.map((co) => co.pillShift ?? 0),
    title: scene.title ?? '',
    caption: scene.caption ?? '',
  });
  return { html };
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
  const built = scene.kind === 'cover' ? await renderCover(scene, scheme, port) : await renderTour(scene, scheme, port);
  const size = canvasSize(scene.kind);

  mkdirSync(OUT_DIR, { recursive: true });
  const out = path.join(OUT_DIR, scene.kind === 'cover' ? 'cover.png' : `${scene.id}-${scheme}.png`);
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: size, deviceScaleFactor: 2 });
    await page.setContent(built.html, { waitUntil: 'load' });
    await page.screenshot({ path: out, clip: { x: 0, y: 0, ...size } });
  } finally {
    await browser.close();
  }
  await fitBudget(out);
  return out;
}
