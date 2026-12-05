import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (f: string) => readFileSync(new URL(`../../src/web/surface/${f}`, import.meta.url), 'utf8');

describe('gallery previews share the surface recipes', () => {
  const surfaces = read('surfaces.css');
  const switcher = read('switcher.css');
  it('surfaces.css is the one source for the glass and spotlight numbers', () => {
    expect(surfaces).toContain('[data-surface-preview="glass"] .sp-tile');
    expect(surfaces).toContain('[data-surface-preview="spotlight"] .sp-tile');
    expect(surfaces).toContain('--glass-fill: 67%');
  });
  it('switcher.css does not repeat them', () => {
    expect(switcher).not.toMatch(/67%|72%|backdrop-filter: blur|--spot-ring\)/);
  });
});
