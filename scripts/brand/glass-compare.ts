// Dev tool (not run by `npm run brand`): renders the glass comparison panels to
// docs/brand/previews/l5-glass-00..04.png at a 430 px phone viewport, 2x.
import path from "node:path";
import { chromium } from "@playwright/test";
import { brand } from "../../src/brand/brand";
import { glassIconSvg, iconHtml, type GlassStrength } from "./pure";

const root = path.resolve(import.meta.dirname, "../..");
const outDir = path.join(root, "docs/brand/previews");
const STRENGTHS: GlassStrength[] = ["subtle", "medium", "strong"];

let n = 0;
const uid = () => `u${n++}`;

/** Flat L5 tile as an inline svg (the body wrapper removed). */
const flatSvg = (px: number) =>
  iconHtml(brand, px, 0.66).replace(/<body[^>]*>/, "").replace("</body>", "");
const glassSvg = (px: number, s: GlassStrength) => glassIconSvg(brand, px, s, uid());

/** Reference tiles: generic shapes in our own colours, same recipe ideas. Not Apple artwork. */
function refSvg(kind: "compass" | "gear", px: number): string {
  const p = uid();
  const id = (s: string) => `${p}-${s}`;
  const u = (s: string) => `url(#${id(s)})`;
  const tileTop = kind === "compass" ? "#FFFFFF" : "#B9BFCA";
  const tileBot = kind === "compass" ? "#DDE3EC" : "#7C8493";
  let shape: string;
  let shapeDef: string;
  if (kind === "compass") {
    shapeDef = `<circle id="${id("shape")}" cx="32" cy="32" r="21"/>`;
    shape = `<use href="#${id("shape")}" fill="${u("body")}"/>
<circle cx="32" cy="32" r="17.5" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width=".8"/>
<path d="M32 17 L36.5 32 L32 32 Z" fill="#F2F4F8"/><path d="M32 17 L27.5 32 L32 32 Z" fill="#CBD2DE"/>
<path d="M32 47 L27.5 32 L32 32 Z" fill="#FF9A5C"/><path d="M32 47 L36.5 32 L32 32 Z" fill="#E8743A"/>`;
  } else {
    const teeth = 8, ro = 22, ri = 17;
    let d = "";
    for (let i = 0; i < teeth * 2; i++) {
      // 2 points per half tooth for flat tops
      const a0 = (i / (teeth * 2)) * Math.PI * 2 - Math.PI / 16;
      const a1 = ((i + 1) / (teeth * 2)) * Math.PI * 2 - Math.PI / 16 - 0.12;
      const rr = i % 2 === 0 ? ro : ri;
      const pt = (a: number) => `${(32 + rr * Math.cos(a)).toFixed(2)} ${(32 + rr * Math.sin(a)).toFixed(2)}`;
      d += `${i === 0 ? "M" : "L"}${pt(a0)} L${pt(a1)} `;
    }
    d += "Z M32 24 a8 8 0 1 0 .001 0 Z";
    shapeDef = `<path id="${id("shape")}" fill-rule="evenodd" d="${d}"/>`;
    shape = `<use href="#${id("shape")}" fill="${u("body")}" fill-rule="evenodd"/>`;
  }
  const bodyTop = kind === "compass" ? "#8CC4FF" : "#F4F6F9";
  const bodyBot = kind === "compass" ? "#2F78E6" : "#C3C9D4";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 64 64">
<defs>${shapeDef.replace(`id="${id("shape")}"`, `id="${id("shape")}"`)}
<linearGradient id="${id("tile")}" x1="0" y1="0" x2="0" y2="64" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${tileTop}"/><stop offset="1" stop-color="${tileBot}"/></linearGradient>
<linearGradient id="${id("band")}" x1="0" y1="0" x2="0" y2="22" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff" stop-opacity=".45"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
<linearGradient id="${id("body")}" x1="0" y1="10" x2="0" y2="54" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${bodyTop}"/><stop offset="1" stop-color="${bodyBot}"/></linearGradient>
<linearGradient id="${id("rimfade")}" x1="0" y1="10" x2="0" y2="32" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff" stop-opacity=".9"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
<mask id="${id("rimmask")}" maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="64"><rect width="64" height="64" fill="${u("rimfade")}"/></mask>
<clipPath id="${id("clip")}"><use href="#${id("shape")}" clip-rule="evenodd"/></clipPath>
<filter id="${id("blur")}" filterUnits="userSpaceOnUse" x="0" y="0" width="64" height="64"><feGaussianBlur stdDeviation="1.4"/></filter>
</defs>
<rect width="64" height="64" fill="${u("tile")}"/><rect width="64" height="22" fill="${u("band")}"/>
<use href="#${id("shape")}" fill="#1B2A44" fill-opacity=".28" fill-rule="evenodd" transform="translate(0 1.5)" filter="${u("blur")}"/>
${shape}
<g clip-path="${u("clip")}"><g mask="${u("rimmask")}"><use href="#${id("shape")}" fill="none" stroke="#fff" stroke-width="2.2"/></g></g>
</svg>`;
}

/** A tile scaled by the browser from the large source, with the iOS-style corner mask (approx). */
const tile = (svg: string, px: number) =>
  `<div class="tile" style="width:${px}px;height:${px}px">${svg}</div>`;
const scaled = (svg: string) => svg.replace(/width="\d+" height="\d+"/, 'width="100%" height="100%"');

const CSS = `
*{box-sizing:border-box}
body{margin:0;width:430px;background:#D9DFE8;color:#1b2230;font:15px/1.45 -apple-system,"Segoe UI",Helvetica,Arial,sans-serif;overflow-x:hidden}
.wrap{padding:20px 16px 24px}
h1{font-size:20px;margin:0 0 6px;letter-spacing:-.01em}
p{margin:0 0 14px;color:#3a4352}
.tile{border-radius:22.37%;overflow:hidden;flex:none}
.tile svg{display:block}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:18px 14px;justify-items:center}
.cell{text-align:center;font-size:13px;color:#3a4352}
.cell b{display:block;color:#1b2230;font-size:14px}
.cell .tile{margin:0 auto 6px}
.wall{border-radius:18px;padding:18px 10px 12px;margin-bottom:14px}
.row{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;justify-items:center;margin-bottom:14px}
.row:last-child{margin-bottom:0}
.lab{font-size:11px;text-align:center;margin-top:5px;line-height:1.2}
.light{background:linear-gradient(160deg,#E9EEF7,#C9D6EA)}.light .lab{color:#1b2230}
.dark{background:linear-gradient(160deg,#1c2433,#0b0f17)}.dark .lab{color:#e8edf5}
.small{font-size:12.5px}
`;

const page = (inner: string) => `<!doctype html><meta name="viewport" content="width=430"><style>${CSS}</style><div class="wrap">${inner}</div>`;
const cell = (label: string, sub: string, svg: string, px: number) =>
  `<div class="cell">${tile(svg, px)}<b>${label}</b>${sub}</div>`;

const panels: string[] = [];

// 00: big tiles
panels.push(page(`
<h1>Glass icon: three strengths</h1>
<p>The home-screen icon, flat and with three strengths of baked glass. Rounded corners are CSS <code>22.37%</code>, an approximation of iOS's mask.</p>
<div class="grid">
${cell("Flat", "what ships today", scaled(flatSvg(1024)), 180)}
${cell("Subtle", "quietest light", scaled(glassSvg(1024, "subtle")), 180)}
${cell("Medium", "in between", scaled(glassSvg(1024, "medium")), 180)}
${cell("Strong", "most light and depth", scaled(glassSvg(1024, "strong")), 180)}
</div>`));

// 01: home screen size
const wallRow = (cls: string) => {
  const t = (label: string, svg: string) => `<div>${tile(svg, 60)}<div class="lab">${label}</div></div>`;
  return `<div class="wall ${cls}">
<div class="row">${t("Flat", scaled(flatSvg(1024)))}${t("Subtle", scaled(glassSvg(1024, "subtle")))}${t("Medium", scaled(glassSvg(1024, "medium")))}${t("Strong", scaled(glassSvg(1024, "strong")))}</div>
<div class="row">${t("Compass-style", scaled(refSvg("compass", 1024)))}${t("Gear-style", scaled(refSvg("gear", 1024)))}${t("Medium", scaled(glassSvg(1024, "medium")))}${t("Strong", scaled(glassSvg(1024, "strong")))}</div>
</div>`;
};
panels.push(page(`
<h1>At home-screen size</h1>
<p>About 60 pt, drawn from the 1024 source and scaled down by the browser, as iOS does. Top row is ours; second row puts the style references next to medium and strong. Light wallpaper, then dark.</p>
${wallRow("light")}${wallRow("dark")}`));

// 02: reference tiles
panels.push(page(`
<h1>The look we are imitating</h1>
<p>Generic compass and gear tiles drawn with the same recipe: top-lit tile, a crisp light edge on the shape, a small soft shadow. They are in our own neutral colours: style reference, not Apple's artwork.</p>
<div class="grid">
${cell("Compass-style", "disc, two-tone needle", scaled(refSvg("compass", 1024)), 180)}
${cell("Gear-style", "grey tile, light gear", scaled(refSvg("gear", 1024)), 180)}
${cell("Our medium", "same recipe", scaled(glassSvg(1024, "medium")), 180)}
${cell("Our flat", "no glass", scaled(flatSvg(1024)), 180)}
</div>`));

// 03: 1024 detail
panels.push(page(`
<h1>Close up, full size</h1>
<p>Each strength drawn at 1024 and scaled to fit, so the light edge and the shadow can be judged. Look for: a thin bright edge on the drop's upper left, a small soft shadow under it, and no gloss, glow or bevel.</p>
${STRENGTHS.map((s) => `<div class="cell" style="margin-bottom:16px">${tile(scaled(glassSvg(1024, s)), 398)}<b>${s[0].toUpperCase() + s.slice(1)}</b></div>`).join("")}`));

// 04: crisp light
const crispWall = (cls: string) => {
  const t = (label: string, svg: string) => `<div>${tile(svg, 60)}<div class="lab">${label}</div></div>`;
  return `<div class="wall ${cls}"><div class="row">${t("Flat", scaled(flatSvg(1024)))}${t("Medium", scaled(glassSvg(1024, "medium")))}${t("Crisp", scaled(glassSvg(1024, "crisp")))}${t("Compass-style", scaled(refSvg("compass", 1024)))}</div></div>`;
};
// close-up: the mark region of the 1024 render, magnified (crop shows x 14..50, y 6..52 of the 64 grid)
const CROP_UNITS = 36;
const CROP_PX = 398;
const k = CROP_PX / CROP_UNITS;
const crop = `<div style="width:${CROP_PX}px;height:${Math.round(46 * k)}px;border-radius:12px;overflow:hidden;position:relative"><div style="position:absolute;left:${-14 * k}px;top:${-6 * k}px;width:${64 * k}px;height:${64 * k}px">${scaled(glassSvg(1024, "crisp"))}</div></div>`;
panels.push(page(`
<h1>Crisp light (iOS 27 style)</h1>
<p>A thin, bright line on the top and bottom edges of each shape, fading out on the sides, instead of soft light spread across the edge. The shadows are tighter too. The line over the drop's upper edge also gets a hairline.</p>
<div class="grid">
${cell("Medium (soft)", "soft light", scaled(glassSvg(1024, "medium")), 180)}
${cell("Crisp", "thin bright line", scaled(glassSvg(1024, "crisp")), 180)}
</div>
<h1 style="margin-top:18px">At 60 pt</h1>
${crispWall("light")}${crispWall("dark")}
<h1>Close up</h1>
<p>The mark magnified from the 1024 render, so the hairlines on the drop and the line are visible.</p>
${crop}`));

const browser = await chromium.launch();
try {
  for (let i = 0; i < panels.length; i++) {
    const pg = await browser.newPage({ viewport: { width: 430, height: 100 }, deviceScaleFactor: 2 });
    await pg.setContent(panels[i]);
    const sw = await pg.evaluate("document.documentElement.scrollWidth") as number;
    if (sw !== 430) throw new Error(`panel ${i}: scrollWidth ${sw} != 430`);
    await pg.screenshot({ path: path.join(outDir, `l5-glass-0${i}.png`), fullPage: true });
    await pg.close();
  }
} finally {
  await browser.close();
}
console.log("wrote l5-glass-00..04.png");
