// HTML builders for the showcase images. Pure string functions: no browser, no file access.
import { MARK_PATHS } from '../../src/web/components/brand/markPaths';

export const COVER_SIZE = { width: 1200, height: 630 } as const;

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
  .pill { position: absolute; background: #0E2F2E; border: 1.5px solid #2DD4BF; color: #EEF2F8;
          border-radius: 999px; padding: 9px 18px; font-size: 21px; font-weight: 600; white-space: nowrap;
          box-shadow: 0 8px 24px rgba(0,0,0,.4); }
  .pill b { color: #5EEAD4; font-weight: 700; }
`;

// Where each cover pill sits (CSS px on the 1200x630 canvas). Leader lines run from the pill to the captured target.
const COVER_PILL_POS = ['left:668px;top:264px', 'left:938px;top:492px', 'left:690px;top:556px'];

const BROWSER = { left: 540, top: 72, width: 620, bar: 26 };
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
  // Draw each leader line from the centre of its pill (the pill is painted on top) to its captured target.
  const targets = ${JSON.stringify(opts.targets)};
  const g = document.getElementById('lg');
  document.querySelectorAll('.cv-pill').forEach((el, i) => {
    const r = el.getBoundingClientRect(), t = targets[i];
    const l = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    l.setAttribute('x1', r.left + r.width / 2); l.setAttribute('y1', r.top + r.height / 2);
    l.setAttribute('x2', t.x); l.setAttribute('y2', t.y);
    g.prepend(l);
  });
</script>`;
}
