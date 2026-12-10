/// <reference types="node" />
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { brand } from '../../src/brand/brand';
import assets from '../../src/brand/assets.generated.json';
import { PNG } from 'pngjs';
import { hashedName } from '../../scripts/brand/pure';

const pub = (p: string) => join(process.cwd(), 'public', p);
const size = (p: string) => {
  const b = readFileSync(pub(p));
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
};
const hashed = [assets.favicon, assets.appleTouchIcon, assets.icon192, assets.icon512, assets.iconMaskable512, assets.faviconIcoHashed, assets.favicon96, assets.preview];

describe('app icons', () => {
  it('apple-touch-icon is 1024x1024', () => expect(size(assets.appleTouchIcon)).toEqual([1024, 1024]));
  it('icon-192 is 192x192', () => expect(size(assets.icon192)).toEqual([192, 192]));
  it('icon-512 is 512x512', () => expect(size(assets.icon512)).toEqual([512, 512]));
  it('icon-maskable-512 is 512x512', () => expect(size(assets.iconMaskable512)).toEqual([512, 512]));
  it('root apple-touch-icon is 1024x1024', () => expect(size(assets.rootAppleTouchIcon)).toEqual([1024, 1024]));
  it('preview is 1200x630', () => expect(size(assets.preview)).toEqual([1200, 630]));

  it('favicon uses the logo teal', () => {
    const svg = readFileSync(pub(assets.favicon), 'utf8').toLowerCase();
    const drop = brand.colours.markDrop.slice(1).toLowerCase();
    expect(svg).toContain(drop);
    expect(svg).toContain(brand.colours.ink.dark.slice(1).toLowerCase());
    expect(svg).toContain(brand.colours.ink.light.slice(1).toLowerCase());
    expect(svg).not.toContain('0a8478');
    expect(svg.split('prefers-color-scheme:dark')[0]).toContain('fill:#' + drop);
    expect(svg.split('prefers-color-scheme:dark')[1]).toContain(drop);
  });

  it('favicon.ico declares 3 PNG images', () => {
    const b = readFileSync(pub(assets.faviconIco));
    expect([...b.subarray(0, 4)]).toEqual([0, 0, 1, 0]);
    expect(b.readUInt16LE(4)).toBe(3);
  });

  it('favicon-96 is 96x96', () => expect(size(assets.favicon96)).toEqual([96, 96]));
  it('hashed favicon ico equals public/favicon.ico and declares 3 images', () => {
    const b = readFileSync(pub(assets.faviconIcoHashed));
    expect(b.equals(readFileSync(pub(assets.faviconIco)))).toBe(true);
    expect(b.readUInt16LE(4)).toBe(3);
  });

  it('every hashed name matches its bytes', () => {
    for (const p of hashed) {
      const m = /^(.*\/)([a-z0-9-]+?)-[0-9a-f]{8}\.(\w+)$/.exec(p);
      expect(m, p).toBeTruthy();
      const [, dir, base, ext] = m!;
      expect(dir + hashedName(base, ext, readFileSync(pub(p))), p).toBe(p);
    }
  });

  it('public/icons and public/og contain exactly the mapped files', () => {
    const names = (d: string) => readdirSync(pub(d)).sort();
    const mapped = (d: string) => hashed.filter((p) => p.startsWith(`/${d}/`)).map((p) => p.split('/').pop()!).sort();
    expect(names('icons')).toEqual(mapped('icons'));
    expect(names('og')).toEqual(mapped('og'));
  });

  const luma = (path: string) => {
    const png = PNG.sync.read(readFileSync(pub(path)));
    const { width: w, height: h, data } = png;
    const band = (r0: number, r1: number) => {
      let sum = 0, n = 0;
      for (let y = Math.round(h * r0); y < Math.round(h * r1); y++)
        for (let x = Math.round(w * 0.1); x < Math.round(w * 0.9); x++) {
          const i = (y * w + x) * 4;
          sum += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
          n++;
        }
      return sum / n;
    };
    return { top: band(0.02, 0.06), bottom: band(0.94, 0.98) };
  };

  it('apple-touch-icon is glazed: tile top lighter than bottom', () => {
    const { top, bottom } = luma(assets.appleTouchIcon);
    expect(top).toBeGreaterThan(bottom + 3);
  });
  it('icon-512 stays flat', () => {
    const { top, bottom } = luma(assets.icon512);
    expect(Math.abs(top - bottom)).toBeLessThan(1);
  });
  it('favicon-96 stays flat', () => {
    const { top, bottom } = luma(assets.favicon96);
    expect(Math.abs(top - bottom)).toBeLessThan(1);
  });
  it('root apple-touch-icon equals the hashed one', () => {
    expect(readFileSync(pub(assets.rootAppleTouchIcon)).equals(readFileSync(pub(assets.appleTouchIcon)))).toBe(true);
  });
});
