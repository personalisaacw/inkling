/// <reference types="node" />
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { brand } from '../../src/brand/brand';
import assets from '../../src/brand/assets.generated.json';
import { hashedName } from '../../scripts/brand/pure';

const pub = (p: string) => join(process.cwd(), 'public', p);
const size = (p: string) => {
  const b = readFileSync(pub(p));
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
};
const hashed = [assets.favicon, assets.appleTouchIcon, assets.icon192, assets.icon512, assets.iconMaskable512, assets.preview];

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
});
