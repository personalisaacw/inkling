import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (f: string) => readFileSync(new URL(`../../src/web/${f}`, import.meta.url), 'utf8');
const styles = read('styles.css');
const switcher = read('surface/switcher.css');

describe('motion tokens', () => {
  it.each([
    ['--dur-press', '120ms'],
    ['--dur-hover', '200ms'],
    ['--dur-number', '300ms'],
    ['--dur-view', '420ms'],
    ['--dur-draw', '600ms'],
  ])('%s is %s', (name, v) => {
    expect(styles).toMatch(new RegExp(`${name}:\\s*${v}`));
  });
  it('defines --ease-out and a linear() --spring', () => {
    expect(styles).toMatch(/--ease-out:\s*cubic-bezier\(\.22,\s*1,\s*\.36,\s*1\)/);
    expect(styles).toMatch(/--spring:\s*linear\(/);
  });
  it('uses the tokens plainly: no fallbacks, no stray cubic-bezier', () => {
    for (const css of [styles, switcher]) {
      expect(css).not.toMatch(/var\(--(ease-out|spring),/);
      expect(css.replace(/--ease-out:[^;]*;/, '')).not.toContain('cubic-bezier(');
    }
  });
  it('the style switcher hold shrink is linear (progress)', () => {
    const rule = switcher.match(/\.page-root main \{[^}]*\}/)![0];
    expect(rule).toMatch(/transform 450ms linear/);
  });
});

describe('reduced motion', () => {
  it('is one block in styles.css, none in switcher.css', () => {
    expect(styles.match(/@media \(prefers-reduced-motion: reduce\)/g)).toHaveLength(1);
    expect(switcher).not.toContain('prefers-reduced-motion');
  });
});
