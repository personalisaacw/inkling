// Usage: node scripts/perf/frames-montage.mjs <stillsDir> <beforeLabel> <afterLabel> <outDir> [prefix]
// Writes one before|after JPEG per pair of stills, named <prefix>-<width>-<scheme>-<moment>-<ms>.jpg. Small on purpose: they are committed.
import { readdirSync } from 'node:fs';
import sharp from 'sharp';
const [dir, a, b, out, prefix = 'sbs'] = process.argv.slice(2);
for (const f of readdirSync(dir).filter((x) => x.startsWith(a + '-') && x.endsWith('.png')).sort()) {
  const g = f.replace(a + '-', b + '-');
  const name = `${prefix}-${f.slice(a.length + 1).replace(/\.png$/, '')}.jpg`;
  const scale = f.slice(a.length + 1).startsWith('1440') ? 0.4 : 0.5;
  const meta = await sharp(`${dir}/${f}`).metadata();
  const w = Math.round(meta.width * scale), h = Math.round(meta.height * scale);
  const one = (p) => sharp(`${dir}/${p}`).resize(w, h).toBuffer();
  await sharp({ create: { width: w * 2 + 8, height: h, channels: 3, background: '#e5484d' } })
    .composite([{ input: await one(f), left: 0, top: 0 }, { input: await one(g), left: w + 8, top: 0 }])
    .jpeg({ quality: 62, mozjpeg: true }).toFile(`${out}/${name}`);
}
