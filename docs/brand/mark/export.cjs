// Writes the Inkling mark files for both directions. Run: node docs/brand/mark/export.cjs
// With --app, writes only the app icons (direction 'now', ink and teal) into public/icons/.
const vm = require('vm'), fs = require('fs'), path = require('path');
const m = { exports: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'mark.js'), 'utf8'), { module: m, globalThis: {} });
const I = m.exports;
const C = { ink: '#1c191a', dink: '#f4edf0', acc: '#c13584', dacc: '#f06ba8', paper: '#fbf7f9', dsurf: '#1b1819' };
const APP = process.argv.includes('--app');
// acc and dacc are the logo drop colour: keep in step with --mark-drop in src/web/styles.css
const A = { ink: '#131A2A', dink: '#EEF2F8', acc: '#2DD4BF', dacc: '#2DD4BF', paper: '#F5F7FA' };
const files = d => ({
  'mark.svg': I.svg(d, { size: 64, tier: 'full', ink: C.ink }),
  'mark-small.svg': I.svg(d, { size: 32, tier: 'small', ink: C.ink }),
  'mark-accent.svg': I.svg(d, { size: 64, tier: 'full', ink: C.ink, drop: C.acc }),
  // favicon follows the OS theme
  'favicon.svg': I.svg(d, { size: 16, tier: 'fav', ink: C.ink, drop: C.acc })
     .replace('<path', `<style>path{stroke:${C.ink}}path[fill]:not([fill=none]){fill:${C.acc};stroke:none}@media (prefers-color-scheme:dark){path{stroke:${C.dink}}path[fill]:not([fill=none]){fill:${C.dacc}}}</style><path`),
  'icon-paper.svg': I.svg(d, { size: 512, tier: 'full', tile: C.paper, ink: C.ink, drop: C.acc, tileRadius: 0 }),
  'icon-dark.svg': I.svg(d, { size: 512, tier: 'full', tile: C.dsurf, ink: C.dink, drop: C.dacc, tileRadius: 0 }),
  'icon-accent.svg': I.svg(d, { size: 512, tier: 'full', tile: C.acc, ink: '#fff', tileRadius: 0 }),
});
(async () => {
  const { chromium } = require(require.resolve('@playwright/test', { paths: [process.cwd()] }));
  const b = await chromium.launch();
  const targets = APP ? [[path.join(__dirname, '..', '..', '..', 'public', 'icons'), 'now']] : [['usual', 'usual'], ['now', 'now']].map(([dir, d]) => [path.join(__dirname, dir), d]);
  for (const [out, d] of targets) {
    fs.mkdirSync(out, { recursive: true });
    if (APP) {
      const fav = I.svg(d, { size: 16, tier: 'fav', ink: A.ink, drop: A.acc })
        .replace('<path', `<style>path{stroke:${A.ink}}path[fill]:not([fill=none]){fill:${A.acc};stroke:none}@media (prefers-color-scheme:dark){path{stroke:${A.dink}}path[fill]:not([fill=none]){fill:${A.dacc}}}</style><path`);
      fs.writeFileSync(path.join(out, 'favicon.svg'), fav);
    } else for (const [n, s] of Object.entries(files(d))) fs.writeFileSync(path.join(out, n), s);
    // PNGs: square, full-bleed tiles (iOS and Android apply their own corner masks)
    const png = [['icon-512.png', 512, 0.66], ['icon-192.png', 192, 0.66], ['apple-touch-icon.png', 1024, 0.66], ['icon-maskable-512.png', 512, 0.58]];
    for (const [n, px, inset] of png) {
      const p = await b.newPage({ viewport: { width: px, height: px } });
      await p.setContent(`<body style="margin:0">${I.svg(d, { size: px, tier: 'full', tile: (APP ? A : C).paper, ink: (APP ? A : C).ink, drop: (APP ? A : C).acc, tileRadius: 0, inset })}</body>`);
      await p.screenshot({ path: path.join(out, n), clip: { x: 0, y: 0, width: px, height: px } });
      await p.close();
    }
  }
  await b.close();
  console.log('done');
})();
