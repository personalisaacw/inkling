// Composited layers at rest vs mid-drag (CDP LayerTree), for the tab pager (a) and the post back-swipe (d).
// Usage: node layers.mjs   (1x CPU; layer structure does not depend on throttling)
import fs from 'node:fs';
import path from 'node:path';
import { chromium, BASE, CONFIG, newPhone, gesture, safeY, sleep } from './lib.mjs';

const DIR = path.dirname(new URL(import.meta.url).pathname);
const OUT = process.env.OUT ?? path.join(DIR, 'results');
fs.mkdirSync(OUT, { recursive: true });
const DSF = 3;
const browser = await chromium.launch();

async function snapshot(cdp, latest, label) {
  const layers = latest.layers ?? [];
  const dom = await cdp.send('DOM.getDocument', { depth: 0 });
  const nodeFor = async (sel) => {
    const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: dom.root.nodeId, selector: sel });
    if (!nodeId) return null;
    const { node } = await cdp.send('DOM.describeNode', { nodeId });
    return node.backendNodeId;
  };
  const named = {};
  for (const [k, sel] of Object.entries({ track: '.swipe-track', wrap: '.swipe-wrap', post: '.swipe-post', dim: '.swipe-dim', page0: '.swipe-page:nth-child(1)', page1: '.swipe-page:nth-child(2)', page2: '.swipe-page:nth-child(3)' })) named[k] = await nodeFor(sel);
  const byBackend = new Map(Object.entries(named).map(([k, v]) => [v, k]));
  const drawing = layers.filter((l) => l.drawsContent);
  const area = drawing.reduce((a, l) => a + l.width * l.height, 0);
  const top = [];
  for (const l of [...drawing].sort((a, b) => b.width * b.height - a.width * a.height).slice(0, 8)) {
    let reasons = [];
    try {
      reasons = (await cdp.send('LayerTree.compositingReasons', { layerId: l.layerId })).compositingReasonIds ?? [];
    } catch {}
    top.push({ who: byBackend.get(l.backendNodeId) ?? (l.backendNodeId ? `node ${l.backendNodeId}` : '(no node)'), w: Math.round(l.width), h: Math.round(l.height), paintCount: l.paintCount, reasons: reasons.join(',') });
  }
  const swipeLayers = layers.filter((l) => byBackend.has(l.backendNodeId)).map((l) => `${byBackend.get(l.backendNodeId)}${l.drawsContent ? '' : '(no content)'} ${Math.round(l.width)}x${Math.round(l.height)} paints ${l.paintCount}`);
  return {
    label,
    layers: layers.length,
    drawing: drawing.length,
    // Upper bound: every content layer fully rasterised at DSF 3, RGBA. Real GPU memory is tile-limited to the area near
    // the viewport, so actual use is lower for the 1170 px-wide track.
    memUpperBoundMB: +((area * DSF * DSF * 4) / 1048576).toFixed(1),
    swipeLayers,
    top,
  };
}

async function run(key, url, ready, g) {
  const { ctx, page, cdp } = await newPhone(browser);
  await page.goto(BASE + url);
  await page.waitForSelector(ready);
  await page.waitForSelector(CONFIG.ready.growthMounted, { state: 'attached', timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(1500);
  const latest = {};
  cdp.on('LayerTree.layerTreeDidChange', (e) => {
    if (e.layers) latest.layers = e.layers;
  });
  await cdp.send('DOM.enable');
  await cdp.send('LayerTree.enable');
  await sleep(500);
  const rest = await snapshot(cdp, latest, 'rest');
  let mid = null;
  const gg = await g(page);
  await gesture(cdp, {
    ...gg,
    onMid: async () => {
      await sleep(120);
      mid = await snapshot(cdp, latest, 'mid-drag');
    },
  });
  await sleep(1500);
  const after = await snapshot(cdp, latest, 'after settle');
  await ctx.close();
  return { key, rest, mid, after };
}

const out = [];
out.push(await run('a (tabs, Home -> Posts)', '/', CONFIG.ready.home, async (page) => ({ x0: 300, y0: await safeY(page, 300), dx: -0.6 * 390, ms: 900 })));
out.push(await run('d (post back-swipe)', `/posts/${CONFIG.postId}`, CONFIG.ready.post, async (page) => ({ x0: 6, y0: await safeY(page, 30), dx: 0.6 * 390, ms: 900 })));
for (const r of out) {
  console.log(`\n== ${r.key}`);
  for (const s of [r.rest, r.mid, r.after]) {
    if (!s) continue;
    console.log(`${s.label}: layers ${s.layers} (drawing ${s.drawing}), mem upper bound ${s.memUpperBoundMB} MB; swipe layers: ${s.swipeLayers.join(' | ') || 'none'}`);
    for (const t of s.top.slice(0, 5)) console.log(`   ${t.who} ${t.w}x${t.h} paints ${t.paintCount} [${t.reasons}]`);
  }
}
fs.writeFileSync(path.join(OUT, 'layers.json'), JSON.stringify(out, null, 1));
await browser.close();
