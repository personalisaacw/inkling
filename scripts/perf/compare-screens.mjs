// Usage: node scripts/perf/compare-screens.mjs <beforeDir> <afterDir>
// Pairs same-named PNGs, prints how many pixels differ (>8 on any channel) and the bands of rows where they sit,
// and writes side-<name>.jpg (before | after | diff, each half size) into <afterDir>.
import { readdirSync, readFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import sharp from 'sharp';
const [bd, ad] = process.argv.slice(2);
for (const f of readdirSync(bd).filter((x) => x.endsWith('.png')).sort()) {
  const A = PNG.sync.read(readFileSync(`${bd}/${f}`));
  const B = PNG.sync.read(readFileSync(`${ad}/${f}`));
  if (A.width !== B.width || A.height !== B.height) { console.log(f, `SIZE ${A.width}x${A.height} vs ${B.width}x${B.height}`); continue; }
  let n = 0;
  const rows = new Uint8Array(A.height);
  const diff = Buffer.alloc(A.data.length);
  for (let i = 0; i < A.data.length; i += 4) {
    const d = Math.max(Math.abs(A.data[i] - B.data[i]), Math.abs(A.data[i + 1] - B.data[i + 1]), Math.abs(A.data[i + 2] - B.data[i + 2]));
    if (d > 8) { n++; rows[Math.floor(i / 4 / A.width)] = 1; }
    diff[i] = diff[i + 1] = diff[i + 2] = 255 - Math.min(255, d * 8); diff[i + 3] = 255;
  }
  const bands = [];
  for (let y = 0; y < A.height; y++) if (rows[y]) { const l = bands[bands.length - 1]; if (l && y - l[1] <= 12) l[1] = y; else bands.push([y, y]); }
  const scale = A.width === 1440 ? 1 : 3; // CSS px
  console.log(f.replace('.png', ''), `${(100 * n / (A.width * A.height)).toFixed(3)}%`, 'rows(css px):', bands.map(([a, b]) => `${Math.round(a / scale)}-${Math.round(b / scale)}`).join(' ') || 'none');
  const w = Math.round(A.width / 2), h = Math.round(A.height / 2);
  const half = (input) => sharp(input).resize(w, h).toBuffer();
  const dbuf = await sharp(diff, { raw: { width: A.width, height: A.height, channels: 4 } }).png().toBuffer();
  await sharp({ create: { width: w * 3 + 20, height: h, channels: 3, background: '#888' } })
    .composite([{ input: await half(`${bd}/${f}`), left: 0, top: 0 }, { input: await half(`${ad}/${f}`), left: w + 10, top: 0 }, { input: await half(dbuf), left: 2 * (w + 10), top: 0 }])
    .jpeg({ quality: 70 }).toFile(`${ad}/side-${f.replace('.png', '.jpg')}`);
}
