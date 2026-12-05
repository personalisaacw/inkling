// Inkling mark: single source of truth for both directions (N12 "your usual", N13 "now").
// Works in the browser (window.Inkling) and in Node (module.exports).
(function (root) {
  const f = n => +n.toFixed(2);
  // The data line and the drop, on a 64-unit grid.
  const PTS = [[8, 52], [19, 43], [27, 47], [38, 30]];
  const SHIFT = [3.5, -2];            // optical centring of the mark in the 64 box
  // Size tiers. Small sizes get a heavier line and a bigger drop so they hold up.
  const TIERS = {
    full:  { w: 5.5, r: 7.5, k: 1.5, furn: 2.6, gap: 3,   n: 7 },  // 48px and up
    small: { w: 6.5, r: 8.2, k: 1.4, furn: 3.4, gap: 3.2, n: 4 },  // 24–40px
    fav:   { w: 7.5, r: 9,   k: 1.3, furn: 0,   gap: 0,   n: 0 },  // 16–20px: no chart lines
  };
  const PL = pts => 'M' + pts.map(p => p.join(' ')).join(' L');
  const pts = () => PTS.map(([x, y]) => [x + SHIFT[0], y + SHIFT[1]]);

  // The drop: the line's own edges swell into a round bulb (one continuous shape, no seam).
  function dropGeom(t) {
    const p = pts(), a = p[2], b = p[3];
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
    const L = t.k * t.r, ux = dx / len, uy = dy / len;
    return { a, b, ang: f(Math.atan2(dy, dx) * 180 / Math.PI), L, center: [f(b[0] + ux * L), f(b[1] + uy * L)] };
  }
  // Drawn in absolute coordinates (no transform), so gradients and masks line up with the 64 grid.
  function dropPath(t) {
    const g = dropGeom(t), h = t.w / 2, L = g.L, c1 = L * .45, c2 = L * .5, r = t.r;
    const th = g.ang * Math.PI / 180, cs = Math.cos(th), sn = Math.sin(th);
    const P = (x, y) => `${f(g.b[0] + x * cs - y * sn)} ${f(g.b[1] + x * sn + y * cs)}`;
    return { d: `M${P(0, -h)} C${P(c1, -h)} ${P(L - c2, -r)} ${P(L, -r)} A${r} ${r} 0 0 1 ${P(L, r)} C${P(L - c2, r)} ${P(c1, h)} ${P(0, h)} Z`, tf: '' };
  }
  // Distance from a point to the mark (line + drop), used to keep chart lines clear of it.
  function distToMark(x, y, t) {
    const p = pts(), g = dropGeom(t); let d = Infinity;
    const seg = (a, b, rA, rB) => { const vx = b[0] - a[0], vy = b[1] - a[1], L2 = vx * vx + vy * vy;
      let u = ((x - a[0]) * vx + (y - a[1]) * vy) / L2; u = Math.max(0, Math.min(1, u));
      return Math.hypot(x - a[0] - u * vx, y - a[1] - u * vy) - (rA + (rB - rA) * u); };
    for (let i = 0; i < p.length - 1; i++) d = Math.min(d, seg(p[i], p[i + 1], t.w / 2, t.w / 2));
    d = Math.min(d, seg(g.b, g.center, t.w / 2, t.r));
    return d;
  }
  // Evenly spaced dashes along a straight chart line, cut cleanly where they would touch
  // the mark (gap = t.gap). Slivers shorter than minLen are removed, so every dash is whole-looking.
  function dashes(x0, y0, x1, y1, t, ratio = 0.55) {
    const n = t.n; if (!n) return '';
    const len = Math.hypot(x1 - x0, y1 - y0), unit = len / (n - (1 - ratio)), dl = unit * ratio;
    const cap = t.furn / 2, minLen = Math.max(1.2, t.furn * 0.5);
    const at = s => [x0 + (x1 - x0) * s / len, y0 + (y1 - y0) * s / len];
    const clear = s => { const [x, y] = at(s); return distToMark(x, y, t) > t.gap + cap; };
    let out = '';
    for (let i = 0; i < n; i++) {
      let run = null;
      for (let s = i * unit; s <= i * unit + dl + 1e-6; s += 0.1) {
        if (clear(s)) { if (!run) run = [s, s]; else run[1] = s; }
        else if (run) { if (run[1] - run[0] >= minLen) out += seg(run); run = null; }
      }
      if (run && run[1] - run[0] >= minLen) out += seg(run);
    }
    function seg(r) { const a = at(r[0]), b = at(r[1]); return `M${f(a[0])} ${f(a[1])} L${f(b[0])} ${f(b[1])} `; }
    return out.trim();
  }
  // Chart furniture for each direction.
  const USUAL_Y = 35;   // "your usual": the line stays under it, then breaks above on the last rise
  function furniture(dir, t) {
    if (!t.n) return '';
    if (dir === 'usual') return dashes(5, USUAL_Y, 59, USUAL_Y, t);
    const c = dropGeom(t).center;                                     // "now", through the drop
    return dashes(c[0], 4, c[0], 60, t);
  }

  let uid = 0;
  /**
   * svg(dir, opts) → SVG string.
   * dir: 'usual' | 'now' | 'bare'
   * opts: { size, tier: 'full'|'small'|'fav'|'auto', ink, drop, tile, tileRadius, inset }
   *   ink  = colour of line + chart lines (default currentColor)
   *   drop = colour of the drop (default = ink). Use the accent here for the colour version.
   *   furnInk = colour of the chart line only (default = ink)
 *   defs = extra <defs> content, e.g. gradients referenced as url(#id) in ink/drop/tile
 *   tile = background colour for an app-icon tile; inset = scale of the mark inside it.
   */
  function svg(dir, o = {}) {
    const size = o.size || 64;
    const tierName = o.tier && o.tier !== 'auto' ? o.tier : size <= 20 ? 'fav' : size <= 40 ? 'small' : 'full';
    const t = TIERS[tierName];
    const ink = o.ink || 'currentColor', drop = o.drop || ink, id = 'ik' + (uid++);
    const dp = dropPath(t), line = PL(pts()), furn = dir === 'bare' ? '' : furniture(dir, t);
    const furnEl = furn ? `<path d="${furn}" fill="none" stroke="${o.furnInk || ink}" stroke-width="${t.furn}" stroke-linecap="round"/>` : '';
    const markEl = `<path d="${line}" fill="none" stroke="${ink}" stroke-width="${t.w}" stroke-linecap="round" stroke-linejoin="miter" stroke-miterlimit="10"/>` +
                   `<path d="${dp.d}" fill="${drop}"/>`;
    let body = (o.defs ? `<defs>${o.defs}</defs>` : '') + furnEl + markEl;
    if (o.tile) {
      const s = o.inset || 0.66, off = 32 * (1 - s), rr = o.tileRadius == null ? 14.4 : o.tileRadius;
      body = `<rect width="64" height="64" rx="${rr}" fill="${o.tile}"/><g transform="translate(${f(off)} ${f(off)}) scale(${s})">${body}</g>`;
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64" role="img" aria-label="Inkling">${body}</svg>`;
  }
  const api = { svg, TIERS, dropGeom, PTS, SHIFT, USUAL_Y };
  if (typeof module !== 'undefined') module.exports = api; else root.Inkling = api;
})(typeof window !== 'undefined' ? window : globalThis);
