// Glimpse SL4 "Narrow glance": an eye point and a long, narrow view cone (docs/brand/32, sheet 33).
// Exploration geometry only: not wired into the app. Same 64-unit grid and size tiers as mark.js.
(function (root) {
  const f = n => +n.toFixed(2);
  const tierOf = s => s >= 48 ? 'full' : s >= 24 ? 'small' : 'fav';
  const K = { full: 1, small: 1.2, fav: 1.45 };
  // Offsets that centre each tier's bounding box on the grid, lifted 1 unit (float rules, docs/brand/22).
  const OFF = { full: [0.25, -1], small: [0.75, -1], fav: [0.88, -1] };
  function sector(cx, cy, r, a0, a1) {
    const p = a => `${f(cx + r * Math.cos(a * Math.PI / 180))} ${f(cy + r * Math.sin(a * Math.PI / 180))}`;
    return `M${f(cx)} ${f(cy)} L${p(a0)} A${f(r)} ${f(r)} 0 0 1 ${p(a1)} Z`;
  }
  function body(tier, ink, cone) {
    const k = K[tier], m = Math.min(k, 1.2), r = 5 * Math.min(k, 1.25), [dx, dy] = OFF[tier];
    return `<g transform="translate(${dx} ${dy})"><circle cx="10" cy="32" r="${f(r)}" fill="${ink}"/>` +
      `<path d="${sector(18, 32, 39, -14 * m, 14 * m)}" fill="${cone}" stroke="${cone}" stroke-width="3" stroke-linejoin="round"/></g>`;
  }
  /** svg(size, { ink, cone, tier, tile, tileRadius, inset, title }) -> SVG string. */
  function svg(size, o = {}) {
    const ink = o.ink || '#131A2A', cone = o.cone || '#2DD4BF';
    if (!o.tile) {
      const t = o.tier || tierOf(size);
      return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64"${o.title ? ` role="img" aria-label="${o.title}"` : ' aria-hidden="true"'}>${body(t, ink, cone)}</svg>`;
    }
    const inset = o.inset ?? 0.66, t = o.tier || tierOf(size * inset), off = 32 * (1 - inset);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="${o.tileRadius ?? 14.2}" fill="${o.tile}"/>` +
      `<g transform="translate(${f(off)} ${f(off)}) scale(${inset})">${body(t, ink, cone)}</g></svg>`;
  }
  root.Glimpse = { svg, tierOf };
})(typeof window !== 'undefined' ? window : globalThis);
