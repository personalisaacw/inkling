// HTML builders for the showcase images. Pure string functions: no browser, no file access.
import { MARK_PATHS } from '../../src/web/components/brand/markPaths';

export const COVER_SIZE = { width: 1200, height: 630 } as const;
export const TOUR_SIZE = { width: 1200, height: 750 } as const;

export type SceneKind = 'cover' | 'phone' | 'laptop';

/** Canvas size in CSS px (rendered at 2x) for each kind of image. */
export function canvasSize(kind: SceneKind): { width: number; height: number } {
  return kind === 'cover' ? COVER_SIZE : TOUR_SIZE;
}

export type Pill = { text: string; emphasis?: string };
export type Point = { x: number; y: number };

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function pillHtml(p: Pill, style: string, extraClass = ''): string {
  const em = p.emphasis ? `<b>${esc(p.emphasis)}</b> ` : '';
  return `<div class="pill ${extraClass}" style="${style}">${em}${esc(p.text)}</div>`;
}

/** Shared by every template: the brand tokens from DESIGN.md as CSS variables, plus the pill look. */
export const BASE_CSS = `
  * { box-sizing: border-box; }
  html, body { margin: 0; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif; -webkit-font-smoothing: antialiased; }
  :root { --pill-bg: #0E2F2E; --pill-line: #2DD4BF; --pill-ink: #EEF2F8; --pill-em: #5EEAD4; --pill-shadow: rgba(0,0,0,.4); }
  .pill { position: absolute; background: var(--pill-bg); border: 1.5px solid var(--pill-line); color: var(--pill-ink);
          border-radius: 999px; padding: 9px 18px; font-size: 21px; font-weight: 600; white-space: nowrap;
          box-shadow: 0 8px 24px var(--pill-shadow); }
  .pill b { color: var(--pill-em); font-weight: 700; }
`;

// Where each cover pill sits (CSS px on the 1200x630 canvas). Leader lines run from the pill to the captured target.
// Pills sit in the dark margins around the browser frame, each close to its target: two above, one below.
const COVER_PILL_POS = ['left:555px;top:22px', 'left:915px;top:22px', 'left:690px;top:446px'];

const BROWSER = { left: 540, top: 96, width: 620, bar: 26 };
const PHONE = { left: 488, top: 250, width: 172, bezel: 7 };

/** Map a point in the 1440-wide desktop viewport onto the browser frame of the cover. */
export function desktopPointOnCover(p: Point, viewportWidth: number): Point {
  const s = BROWSER.width / viewportWidth;
  return { x: BROWSER.left + p.x * s, y: BROWSER.top + BROWSER.bar + p.y * s };
}

export function coverHtml(opts: { desktopImg: string; mobileImg: string; pills: Pill[]; targets: Point[] }): string {
  const { line, drop, lineWidth } = MARK_PATHS.full;
  const pills = opts.pills.map((p, i) => pillHtml(p, COVER_PILL_POS[i] ?? '', `cv-pill`)).join('');
  const dots = opts.targets.map((t) => `<circle cx="${t.x.toFixed(1)}" cy="${t.y.toFixed(1)}" r="6"/>`).join('');
  return `<!doctype html><meta charset="utf-8"><style>${BASE_CSS}
  .cv { position: relative; width: ${COVER_SIZE.width}px; height: ${COVER_SIZE.height}px; overflow: hidden;
        background: radial-gradient(circle at 78% 32%, rgba(45,212,191,.20), transparent 55%), #0B101B; color: #EEF2F8; }
  .brand { position: absolute; display: flex; align-items: center; gap: 12px; font-weight: 700; color: #EEF2F8; }
  .h { position: absolute; font-weight: 700; letter-spacing: -.02em; line-height: 1.08; color: #EEF2F8; }
  .sub { position: absolute; color: #AAB4C5; line-height: 1.4; }
  .browser { position: absolute; border-radius: 12px; overflow: hidden; background: #141B29;
             box-shadow: 0 30px 80px rgba(0,0,0,.55), 0 0 0 1px #253046; }
  .browser .bar { height: ${BROWSER.bar}px; display: flex; gap: 7px; align-items: center; padding-left: 12px; background: #182031; }
  .browser .bar i { width: 10px; height: 10px; border-radius: 50%; background: #2a3448; display: block; }
  .browser img, .phone img { display: block; }
  .phone { position: absolute; border-radius: 34px; padding: ${PHONE.bezel}px; background: #05070c;
           box-shadow: 0 30px 70px rgba(0,0,0,.6), 0 0 0 1.5px #3a4560; overflow: hidden; }
  .phone img { border-radius: 27px; }
  .lines { position: absolute; inset: 0; pointer-events: none; }
  .chips { position: absolute; display: flex; gap: 10px; }
  .chips span { border: 1px solid #253046; border-radius: 999px; padding: 7px 14px; font-size: 17px; color: #AAB4C5; }
</style>
<div class="cv" id="cover">
  <div class="brand" style="left:64px;top:70px;font-size:40px">
    <svg width="54" height="54" viewBox="0 0 64 64"><path d="${line}" fill="none" stroke="#EEF2F8" stroke-width="${lineWidth}" stroke-linecap="round"/><path d="${drop}" fill="#2DD4BF"/></svg>Inkling</div>
  <div class="h" style="left:64px;top:170px;width:440px;font-size:46px">Know in the first hour whether a post is taking off.</div>
  <div class="sub" style="left:64px;top:345px;width:420px;font-size:21px">A private Instagram dashboard that watches every new post minute by minute.</div>
  <div class="chips" style="left:64px;top:520px"><span>Cloudflare free tier</span><span>Installable on iPhone</span></div>
  <div class="browser" style="left:${BROWSER.left}px;top:${BROWSER.top}px;width:${BROWSER.width}px"><div class="bar"><i></i><i></i><i></i></div>
    <img src="${opts.desktopImg}" style="width:${BROWSER.width}px"></div>
  <div class="phone" style="left:${PHONE.left}px;top:${PHONE.top}px;width:${PHONE.width}px"><img src="${opts.mobileImg}" style="width:${PHONE.width - PHONE.bezel * 2}px"></div>
  <svg class="lines" id="lines" viewBox="0 0 ${COVER_SIZE.width} ${COVER_SIZE.height}"><g stroke="#2DD4BF" stroke-width="2" fill="#2DD4BF" id="lg">${dots}</g></svg>
  ${pills}
</div>
<script>
  // Draw each leader line from the pill edge nearest its target (the pill is painted on top) to the target.
  const targets = ${JSON.stringify(opts.targets)};
  const g = document.getElementById('lg');
  document.querySelectorAll('.cv-pill').forEach((el, i) => {
    const r = el.getBoundingClientRect(), t = targets[i], k = 23;
    const cx = Math.min(Math.max(t.x, r.left + k), r.right - k), cy = Math.min(Math.max(t.y, r.top + k), r.bottom - k);
    const x1 = t.y > r.bottom || t.y < r.top ? cx : (t.x > r.right ? r.right : r.left);
    const y1 = t.y > r.bottom ? r.bottom : t.y < r.top ? r.top : cy;
    const l = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    l.setAttribute('x1', x1); l.setAttribute('y1', y1);
    l.setAttribute('x2', t.x); l.setAttribute('y2', t.y);
    g.prepend(l);
  });
</script>`;
}

// ---------------------------------------------------------------------------------------------
// Feature tour images (phone and laptop): a screenshot with pills on the right, each joined to its
// target by a leader line. The line is drawn from the pill's left edge, level with the target.

const PILL_H = 46;
const EDGE = 16;

/**
 * Top edge for each pill: as close to level with its target as possible, never closer than `height + gap` to its
 * neighbour (a crowded group is spread evenly around its targets), kept inside the canvas. Order is preserved.
 */
export function stackPills(targetYs: number[], o: { height: number; gap: number; min: number; max: number }): number[] {
  const step = o.height + o.gap;
  // Isotonic fit: u_i = wanted_i - i*step must be non-decreasing; pooling violators averages them.
  const blocks: { sum: number; n: number }[] = [];
  targetYs.forEach((y, i) => {
    blocks.push({ sum: y - o.height / 2 - i * step, n: 1 });
    while (blocks.length > 1) {
      const b = blocks[blocks.length - 1]!;
      const a = blocks[blocks.length - 2]!;
      if (a.sum / a.n <= b.sum / b.n) break;
      blocks.splice(-2, 2, { sum: a.sum + b.sum, n: a.n + b.n });
    }
  });
  const tops = blocks.flatMap((b) => Array.from({ length: b.n }, () => b.sum / b.n)).map((u, i) => u + i * step);
  const lift = Math.max(0, o.min - (tops[0] ?? o.min));
  const drop = Math.max(0, (tops[tops.length - 1] ?? 0) + lift + o.height - o.max);
  return tops.map((t) => t + lift - drop);
}

const THEME = {
  dark: {
    bg: '#0B101B', glow: 'rgba(45,212,191,.18)', ink: '#EEF2F8', ink2: '#AAB4C5', line: '#253046', signal: '#2DD4BF',
    pillBg: '#0E2F2E', pillLine: '#2DD4BF', pillInk: '#EEF2F8', pillEm: '#5EEAD4', pillShadow: 'rgba(0,0,0,.4)',
    frameShadow: '0 30px 70px rgba(0,0,0,.6), 0 0 0 1.5px #3a4560', barBg: '#182031', barDot: '#2a3448', ring: '#0B101B',
  },
  light: {
    bg: '#F5F7FA', glow: 'rgba(10,132,120,.13)', ink: '#131A2A', ink2: '#4A5468', line: '#E2E7EE', signal: '#0A8478',
    pillBg: '#DDF3F0', pillLine: '#0A8478', pillInk: '#131A2A', pillEm: '#08675E', pillShadow: 'rgba(19,26,42,.16)',
    frameShadow: '0 28px 60px rgba(19,26,42,.22), 0 0 0 1.5px #2a3347', barBg: '#E9EDF3', barDot: '#C9D1DD', ring: '#F5F7FA',
  },
} as const;

const PHONE_FRAME = { left: 450, width: 264, bezel: 7, pillX: 770 };
const LAPTOP_FRAME = { left: 56, top: 204, width: 690, bar: 26, pillX: 800 };

export type TourOpts = {
  kind: 'phone' | 'laptop';
  scheme: 'light' | 'dark';
  img: string;
  /** Viewport size of the captured screenshot in CSS px. */
  imgSize: { width: number; height: number };
  pills: Pill[];
  /** One per pill, in viewport CSS px of the captured screen. */
  targets: Point[];
  /** One per pill, optional: CSS px added to where the pill wants to sit (not to the dot), to angle a leader clear of nearby text. */
  pillShifts?: number[];
  title: string;
  caption: string;
};

export function tourHtml(o: TourOpts): string {
  const t = THEME[o.scheme];
  const { line, drop, lineWidth } = MARK_PATHS.full;
  const { width: W, height: H } = TOUR_SIZE;
  let frame: string;
  let toCanvas: (p: Point) => Point;
  let pillX: number;
  if (o.kind === 'phone') {
    const inner = PHONE_FRAME.width - PHONE_FRAME.bezel * 2;
    const s = inner / o.imgSize.width;
    const height = o.imgSize.height * s + PHONE_FRAME.bezel * 2;
    const top = (H - height) / 2;
    pillX = PHONE_FRAME.pillX;
    toCanvas = (p) => ({ x: PHONE_FRAME.left + PHONE_FRAME.bezel + p.x * s, y: top + PHONE_FRAME.bezel + p.y * s });
    frame = `<div class="phone" style="left:${PHONE_FRAME.left}px;top:${top.toFixed(1)}px;width:${PHONE_FRAME.width}px"><img src="${o.img}" style="width:${inner}px"></div>`;
  } else {
    const s = LAPTOP_FRAME.width / o.imgSize.width;
    pillX = LAPTOP_FRAME.pillX;
    toCanvas = (p) => ({ x: LAPTOP_FRAME.left + p.x * s, y: LAPTOP_FRAME.top + LAPTOP_FRAME.bar + p.y * s });
    frame = `<div class="browser" style="left:${LAPTOP_FRAME.left}px;top:${LAPTOP_FRAME.top}px;width:${LAPTOP_FRAME.width}px"><div class="bar"><i></i><i></i><i></i></div><img src="${o.img}" style="width:${LAPTOP_FRAME.width}px"></div>`;
  }
  const pts = o.targets.map(toCanvas);
  const tops = stackPills(pts.map((p, i) => p.y + (o.pillShifts?.[i] ?? 0)), { height: PILL_H, gap: 12, min: EDGE, max: H - EDGE });
  const lines = pts.map((p, i) => `<line x1="${pillX}" y1="${(tops[i]! + PILL_H / 2).toFixed(1)}" x2="${p.x.toFixed(1)}" y2="${p.y.toFixed(1)}"/>`).join('');
  const dots = pts.map((p) => `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="6" stroke="${t.ring}" stroke-width="2"/>`).join('');
  const pills = o.pills.map((p, i) => pillHtml(p, `left:${pillX}px;top:${tops[i]!.toFixed(1)}px;height:${PILL_H}px;padding-top:0;padding-bottom:0;line-height:${PILL_H - 3}px`)).join('');
  const titleTop = o.kind === 'phone' ? 250 : 88;
  return `<!doctype html><meta charset="utf-8"><style>${BASE_CSS}
  :root { --pill-bg: ${t.pillBg}; --pill-line: ${t.pillLine}; --pill-ink: ${t.pillInk}; --pill-em: ${t.pillEm}; --pill-shadow: ${t.pillShadow}; }
  .tour { position: relative; width: ${W}px; height: ${H}px; overflow: hidden; color: ${t.ink};
          background: radial-gradient(circle at 62% 45%, ${t.glow}, transparent 55%), ${t.bg}; }
  .brand { position: absolute; display: flex; align-items: center; gap: 10px; font-weight: 700; font-size: 28px; color: ${t.ink}; left: 64px; top: ${o.kind === 'phone' ? 52 : 34}px; }
  .copy { position: absolute; left: 64px; top: ${titleTop}px; width: ${o.kind === 'phone' ? 340 : 700}px; }
  .h { font-size: 44px; font-weight: 700; letter-spacing: -.02em; line-height: 1.1; }
  .sub { margin-top: 22px; font-size: 21px; line-height: 1.4; color: ${t.ink2}; }
  .phone { position: absolute; border-radius: 34px; padding: ${PHONE_FRAME.bezel}px; background: #05070c; box-shadow: ${t.frameShadow}; overflow: hidden; }
  .phone img { display: block; border-radius: 27px; }
  .browser { position: absolute; border-radius: 12px; overflow: hidden; background: ${o.scheme === 'dark' ? '#141B29' : '#FFFFFF'}; box-shadow: ${o.scheme === 'dark' ? '0 30px 80px rgba(0,0,0,.55), 0 0 0 1px #253046' : '0 24px 60px rgba(19,26,42,.18), 0 0 0 1px #D5DCE6'}; }
  .browser .bar { height: ${LAPTOP_FRAME.bar}px; display: flex; gap: 7px; align-items: center; padding-left: 12px; background: ${t.barBg}; }
  .browser .bar i { width: 10px; height: 10px; border-radius: 50%; background: ${t.barDot}; display: block; }
  .browser img { display: block; }
  .lines { position: absolute; inset: 0; pointer-events: none; }
</style>
<div class="tour" id="tour">
  <div class="brand"><svg width="36" height="36" viewBox="0 0 64 64"><path d="${line}" fill="none" stroke="${t.ink}" stroke-width="${lineWidth}" stroke-linecap="round"/><path d="${drop}" fill="#2DD4BF"/></svg>Inkling</div>
  <div class="copy"><div class="h">${esc(o.title)}</div><div class="sub">${esc(o.caption)}</div></div>
  ${frame}
  <svg class="lines" viewBox="0 0 ${W} ${H}"><g stroke="${t.signal}" stroke-width="2" fill="${t.signal}">${lines}${dots}</g></svg>
  ${pills}
</div>`;
}
