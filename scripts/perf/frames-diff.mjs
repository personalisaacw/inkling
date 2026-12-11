// Usage: node scripts/perf/frames-diff.mjs <dir> <beforeLabel> <afterLabel> [--side]   Pixel diff of paired stills; --side writes before|after|diff montages.
import { readdirSync, readFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import sharp from 'sharp';
const [dir, a, b] = process.argv.slice(2);
const side = process.argv.includes('--side');
for (const f of readdirSync(dir).filter((x) => x.startsWith(a + '-')).sort()) {
  const g = f.replace(a + '-', b + '-');
  let A, B;
  try { A = PNG.sync.read(readFileSync(`${dir}/${f}`)); B = PNG.sync.read(readFileSync(`${dir}/${g}`)); } catch { console.log('missing', g); continue; }
  let n = 0, max = 0;
  const diff = Buffer.alloc(A.data.length);
  // The first-run style tip (a toast that fades on its own clock) sits in the bottom band on phones: ignore it.
  for (let i = 0; i < A.data.length; i += 4) {
    if (A.width < 1000 && Math.floor(i / 4 / A.width) > A.height * 0.8) { diff[i] = diff[i + 1] = diff[i + 2] = 255; diff[i + 3] = 255; continue; }
    const d = Math.max(Math.abs(A.data[i] - B.data[i]), Math.abs(A.data[i + 1] - B.data[i + 1]), Math.abs(A.data[i + 2] - B.data[i + 2]));
    if (d > 8) n++;
    if (d > max) max = d;
    diff[i] = diff[i + 1] = diff[i + 2] = 255 - Math.min(255, d * 8); diff[i + 3] = 255;
  }
  console.log(f.replace(a + '-', ''), `pixels differing >8: ${n} (${(100 * n / (A.width * A.height)).toFixed(3)}%) maxdelta ${max}`);
  if (side && n > 0) {
    const out = `${dir}/side-${g.replace(b + '-', '')}`;
    await sharp({ create: { width: A.width * 3 + 20, height: A.height, channels: 3, background: '#888' } }).composite([
      { input: `${dir}/${f}`, left: 0, top: 0 }, { input: `${dir}/${g}`, left: A.width + 10, top: 0 },
      { input: await sharp(diff, { raw: { width: A.width, height: A.height, channels: 4 } }).png().toBuffer(), left: 2 * (A.width + 10), top: 0 }]).png().toFile(out);
  }
}
