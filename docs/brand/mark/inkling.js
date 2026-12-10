// Inkling mark L5 "Surface dip": one ink line dipping under a teal drop. Single source of truth.
// Works in the browser (window.Inkling) and in Node (module.exports).
(function (root) {
  const f = n => +n.toFixed(2);
  // Line width scales by tier: 4.6 * k. Small sizes get a heavier line so they hold up.
  const TIERS = {
    full:  { k: 1 },     // 48px and up
    small: { k: 1.2 },   // 24-47px
    fav:   { k: 1.45 },  // under 24px
  };
  const tierOf = s => s >= 48 ? 'full' : s >= 24 ? 'small' : 'fav';
  const BASE_W = 4.6;

  // Raw geometry on the 64 grid, before centring.
  const LINE = [[5, 45], [17, 45, 21, 53, 32, 53], [43, 53, 47, 45, 59, 45]]; // M p0, then cubics (c1 c2 end)
  const DROP = { cx: 32, cy: 35, r: 11.5, h: 25 };

  // The drop: a tear with a round belly.
  function tearSegs(cx, cy, r, h) {
    const m = cy - h + (h - r) * .45;
    return {
      start: [cx, cy - h],
      c1: [[cx + r * .35, m], [cx + r, cy - r * .75], [cx + r, cy]],
      arc: [cx - r, cy],
      c2: [[cx - r, cy - r * .75], [cx - r * .35, m], [cx, cy - h]],
    };
  }

  // SHIFT: centre the full-tier mark (geometry, no stroke) on (32, 31), lifted 1 unit from 32
  // like round 7. Computed once from the tight bounding box of the line and the drop.
  const cubicAt = (p0, p1, p2, p3, t) => { const u = 1 - t;
    return [0, 1].map(i => u*u*u*p0[i] + 3*u*u*t*p1[i] + 3*u*t*t*p2[i] + t*t*t*p3[i]); };
  const cub = (p0, seg) => [p0, [seg[0], seg[1]], [seg[2], seg[3]], [seg[4], seg[5]]];
  function computeShift() {
    const pts = [];
    const add = (p0, p1, p2, p3) => { for (let i = 0; i <= 400; i++) pts.push(cubicAt(p0, p1, p2, p3, i / 400)); };
    let c = LINE[0];
    for (const seg of LINE.slice(1)) { const q = cub(c, seg); add(...q); c = [seg[4], seg[5]]; }
    const t = tearSegs(DROP.cx, DROP.cy, DROP.r, DROP.h);
    add(t.start, t.c1[0], t.c1[1], t.c1[2]);
    for (let i = 0; i <= 200; i++) { const a = Math.PI * i / 200; pts.push([DROP.cx + DROP.r * Math.cos(a), DROP.cy + DROP.r * Math.sin(a)]); }
    add(t.arc, t.c2[0], t.c2[1], t.c2[2]);
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
    const mx = (Math.min(...xs) + Math.max(...xs)) / 2, my = (Math.min(...ys) + Math.max(...ys)) / 2;
    return [f(32 - mx), f(31 - my)];
  }
  const SHIFT = computeShift();

  // Path data for one tier, with SHIFT baked into every coordinate (no transform needed).
  function paths(tier) {
    const [sx, sy] = SHIFT;
    const P = (x, y) => `${f(x + sx)} ${f(y + sy)}`;
    const L = LINE;
    const line = `M${P(...L[0])} C${P(L[1][0], L[1][1])} ${P(L[1][2], L[1][3])} ${P(L[1][4], L[1][5])} C${P(L[2][0], L[2][1])} ${P(L[2][2], L[2][3])} ${P(L[2][4], L[2][5])}`;
    const t = tearSegs(DROP.cx, DROP.cy, DROP.r, DROP.h), r = f(DROP.r);
    const drop = `M${P(...t.start)} C${P(...t.c1[0])} ${P(...t.c1[1])} ${P(...t.c1[2])} A${r} ${r} 0 0 1 ${P(...t.arc)} C${P(...t.c2[0])} ${P(...t.c2[1])} ${P(...t.c2[2])} Z`;
    return { line, drop, lineWidth: f(BASE_W * TIERS[tier].k) };
  }

  /**
   * svg(opts) -> SVG string.
   * opts: { size, tier: 'full'|'small'|'fav'|'auto', ink, drop, tile, tileRadius, inset }
   *   ink  = colour of the line (default currentColor)
   *   drop = colour of the drop (default = ink)
   *   tile = background colour for an app-icon tile; inset = scale of the mark inside it.
   */
  function svg(o = {}) {
    const size = o.size || 64;
    const tier = o.tier && o.tier !== 'auto' ? o.tier : tierOf(size);
    const ink = o.ink || 'currentColor', drop = o.drop || ink, p = paths(tier);
    let body = `<path d="${p.line}" fill="none" stroke="${ink}" stroke-width="${p.lineWidth}" stroke-linecap="round" stroke-linejoin="round"/>` +
               `<path d="${p.drop}" fill="${drop}"/>`;
    if (o.tile) {
      const s = o.inset || 0.66, off = 32 * (1 - s), rr = o.tileRadius == null ? 14.4 : o.tileRadius;
      body = `<rect width="64" height="64" rx="${rr}" fill="${o.tile}"/><g transform="translate(${f(off)} ${f(off)}) scale(${s})">${body}</g>`;
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64" role="img" aria-label="Inkling">${body}</svg>`;
  }
  const api = { svg, paths, TIERS, SHIFT, tierOf };
  if (typeof module !== 'undefined') module.exports = api; else root.Inkling = api;
})(typeof window !== 'undefined' ? window : globalThis);
