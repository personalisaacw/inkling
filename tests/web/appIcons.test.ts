import { describe, expect, it } from 'vitest';
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const dir = join(process.cwd(), 'public', 'icons');
const size = (name: string) => {
  const b = readFileSync(join(dir, name));
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
};

describe('app icons', () => {
  it('apple-touch-icon.png is 1024x1024', () => expect(size('apple-touch-icon.png')).toEqual([1024, 1024]));
  it('icon-192.png is 192x192', () => expect(size('icon-192.png')).toEqual([192, 192]));
  it('icon-512.png is 512x512', () => expect(size('icon-512.png')).toEqual([512, 512]));
  it('icon-maskable-512.png is 512x512', () => expect(size('icon-maskable-512.png')).toEqual([512, 512]));

  it('favicon uses the logo teal', () => {
    const svg = readFileSync(join(dir, 'favicon.svg'), 'utf8').toLowerCase();
    expect(svg).toContain('2dd4bf');
    expect(svg).toContain('eef2f8');
    expect(svg).toContain('131a2a');
    expect(svg).not.toContain('0a8478');
    expect(svg.split('prefers-color-scheme:dark')[0]).toContain('fill:#2dd4bf');
    expect(svg.split('prefers-color-scheme:dark')[1]).toContain('2dd4bf');
  });

  it('apple-touch-icon is a full-resolution render', () => {
    expect(statSync(join(dir, 'apple-touch-icon.png')).size).toBeGreaterThan(8 * 1024);
  });
});
