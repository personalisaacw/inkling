import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';

const cover = path.resolve(import.meta.dirname, '../../docs/showcase/cover.png');

describe.skipIf(!existsSync(cover))('showcase cover image (skips until docs/showcase/cover.png exists; run npm run showcase cover)', () => {
  it('is 2400x1260', () => {
    const png = PNG.sync.read(readFileSync(cover));
    expect([png.width, png.height]).toEqual([2400, 1260]);
  });

  it('is under 400 KB', () => {
    expect(statSync(cover).size).toBeLessThan(400 * 1024);
  });
});

const TOUR = ['first-hour', 'audience', 'why-it-worked', 'growth', 'weekly-goal'];
for (const id of TOUR) {
  for (const scheme of ['light', 'dark']) {
    const file = path.resolve(import.meta.dirname, `../../docs/showcase/${id}-${scheme}.png`);
    describe(`showcase ${id}-${scheme}.png`, () => {
      it('exists', () => expect(existsSync(file)).toBe(true));
      it('is 2400x1500 and under 400 KB', () => {
        if (!existsSync(file)) return expect(existsSync(file)).toBe(true);
        const png = PNG.sync.read(readFileSync(file));
        expect([png.width, png.height]).toEqual([2400, 1500]);
        expect(statSync(file).size).toBeLessThan(400 * 1024);
      });
    });
  }
}
