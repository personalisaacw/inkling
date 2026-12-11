import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(import.meta.dirname, '../..');
const readme = readFileSync(path.join(root, 'README.md'), 'utf8');
const product = readFileSync(path.join(root, 'PRODUCT.md'), 'utf8');

describe('README', () => {
  it('has no stale "Gram Dash" in README or PRODUCT', () => {
    expect(readme).not.toMatch(/gram dash/i);
    expect(product).not.toMatch(/gram dash/i);
  });

  it('only references local images that exist', () => {
    const paths = [...readme.matchAll(/\b(?:src|srcset)="([^"]+)"/g)].map((m) => m[1]).filter((p) => !/^https?:/.test(p));
    expect(paths.length).toBeGreaterThan(0);
    for (const p of paths) expect(existsSync(path.join(root, p)), p).toBe(true);
  });

  it('every picture has a dark source and a matching light img with alt text', () => {
    const pictures = [...readme.matchAll(/<picture>([\s\S]*?)<\/picture>/g)].map((m) => m[1]);
    expect(pictures.length).toBeGreaterThanOrEqual(5);
    for (const pic of pictures) {
      const dark = pic.match(/<source[^>]*prefers-color-scheme: dark[^>]*srcset="([^"]+-dark\.png)"/);
      expect(dark, pic).not.toBeNull();
      const img = pic.match(/<img[^>]*src="([^"]+)"[^>]*alt="([^"]+)"/);
      expect(img, pic).not.toBeNull();
      expect(img![1]).toBe(dark![1].replace(/-dark\.png$/, '-light.png'));
    }
  });

  it('shows the cover image with alt text', () => {
    expect(readme).toMatch(/<img[^>]*src="docs\/showcase\/cover\.png"[^>]*alt="[^"]+"/);
  });

  it('keeps sections in order', () => {
    const idx = [/^# Inkling$/m, /^## What it does$/m, /^## Run it yourself$/m, /^## How it works$/m, /^## Scripts$/m].map((r) =>
      readme.search(r),
    );
    for (const i of idx) expect(i).toBeGreaterThanOrEqual(0);
    expect([...idx].sort((a, b) => a - b)).toEqual(idx);
  });

  it('links the setup guide', () => {
    expect(readme).toContain('docs/SETUP.md');
  });

  it('documents every package.json script it lists', () => {
    const scripts = Object.keys(JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')).scripts);
    const listed = [...readme.matchAll(/^\| `npm (?:run )?([^`]+)` \|/gm)].map((m) => m[1]);
    for (const s of listed) expect(scripts, s).toContain(s);
    expect(listed).toEqual(expect.arrayContaining(['demo:seed:live', 'showcase']));
  });
});
