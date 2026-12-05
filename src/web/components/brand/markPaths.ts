// Path data for the Inkling mark (direction N13 "now"), per size tier.
// Generated once from docs/brand/mark/mark.js. To regenerate, load it as export.cjs does:
//   const m = { exports: {} };
//   vm.runInNewContext(fs.readFileSync('docs/brand/mark/mark.js', 'utf8'), { module: m, globalThis: {} });
//   for (const [t, s] of [['full', 64], ['small', 32], ['fav', 16]]) {
//     const d = [...m.exports.svg('now', { size: s, tier: t }).matchAll(/ d="([^"]+)"/g)].map((a) => a[1]);
//   }
// The first path is the dashed "now" line (absent on the fav tier), then the data line, then the drop.
// Stroke widths come from TIERS (w = line, furn = dashes).
export type MarkTier = 'full' | 'small' | 'fav';

export interface MarkTierPaths {
  /** The dashed "now" line; empty on the fav tier. */
  furniture: string;
  line: string;
  drop: string;
  lineWidth: number;
  furnitureWidth: number;
}

export const MARK_PATHS: Record<MarkTier, MarkTierPaths> = {
  full: {
    furniture:
      'M47.61 4 L47.61 6.7 M47.61 31.75 L47.61 34.35 M47.61 38.2 L47.61 42.9 M47.61 46.75 L47.61 51.45 M47.61 55.3 L47.61 60',
    line: 'M11.5 50 L22.5 41 L30.5 45 L41.5 28',
    drop: 'M39.19 26.51 C41.94 22.26 38.26 19.2 41.32 14.48 A7.5 7.5 0 0 1 53.91 22.63 C50.85 27.35 46.56 25.24 43.81 29.49 Z',
    lineWidth: 5.5,
    furnitureWidth: 2.6,
  },
  small: {
    furniture: 'M47.74 35.55 L47.74 44.15 M47.74 51.32 L47.74 59.92',
    line: 'M11.5 50 L22.5 41 L30.5 45 L41.5 28',
    drop: 'M38.77 26.23 C41.58 21.9 37.73 18.73 40.85 13.91 A8.2 8.2 0 0 1 54.62 22.82 C51.5 27.64 47.04 25.43 44.23 29.77 Z',
    lineWidth: 6.5,
    furnitureWidth: 3.4,
  },
  fav: {
    furniture: '',
    line: 'M11.5 50 L22.5 41 L30.5 45 L41.5 28',
    drop: 'M38.35 25.96 C41.21 21.54 37.12 18.2 40.3 13.29 A9 9 0 0 1 55.41 23.07 C52.23 27.98 47.51 25.62 44.65 30.04 Z',
    lineWidth: 7.5,
    furnitureWidth: 0,
  },
};
