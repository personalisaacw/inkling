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

describe('rulings', () => {
  it('has no dead hover-lift rule or lift token', () => {
    expect(styles).not.toContain('.tile.is-link:hover');
    expect(styles).not.toContain('--tile-shadow-lift');
  });
  it('stops staggering after the first load', () => {
    expect(styles).toMatch(/\.stagger\[data-staggered\] > \* \{ animation: none; \}/);
  });
  it('reduced motion removes the hold scale', () => {
    const rm = styles.slice(styles.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(rm).toMatch(/\.page-root\[data-pressing\] main \{ transform: none; \}/);
  });
});

describe('hold feedback', () => {
  const hook = read('surface/useLongPress.ts');
  it('waits PRESS_FEEDBACK_MS (100 ms) on phones only, shows at once elsewhere', () => {
    expect(read('surface/longPress.ts')).toMatch(/PRESS_FEEDBACK_MS = 100;/);
    expect(hook).toMatch(/if \(isPhone\(\)\) feedbackTimer = window\.setTimeout\(.*PRESS_FEEDBACK_MS\)/);
    expect(hook).toMatch(/else root\.dataset\.pressing = 'true';/);
    expect(hook).toMatch(/window\.clearTimeout\(feedbackTimer\)/);
  });
  it('keeps the inherited no-select / no-callout off the page root (it restyled every element at touchstart)', () => {
    expect(switcher).toMatch(/\.page-root\[data-pressing\] \[data-press-target\] \{[^}]*user-select: none/);
    expect(switcher).not.toMatch(/\.page-root\[data-pressing\],\s*\n?\.page-root\[data-pressing\] main \{[^}]*user-select/);
    expect(hook).toContain("setAttribute('data-press-target'");
    expect(hook).toContain("removeAttribute('data-press-target'");
  });
});

describe('reduced motion', () => {
  it('is one block in styles.css, none in switcher.css', () => {
    expect(styles.match(/@media \(prefers-reduced-motion: reduce\)/g)).toHaveLength(1);
    expect(switcher).not.toContain('prefers-reduced-motion');
  });
});

describe('bottom sheet', () => {
  const keyframes = (name: string) => styles.match(new RegExp(`@keyframes ${name} \\{[\\s\\S]*?\\n\\}`))?.[0] ?? '';
  it('rises 16px with a fade over 300ms ease-out', () => {
    expect(keyframes('sheet-in')).toMatch(/translateY\(16px\)/);
    expect(keyframes('sheet-in')).toMatch(/opacity: 0/);
    expect(styles).toMatch(/\.sheet\[open\] \{[^}]*animation: sheet-in var\(--dur-number\) var\(--ease-out\)/);
  });
  it('reduced motion fades only: no transform', () => {
    const rm = styles.slice(styles.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(rm).toMatch(/\.sheet\[open\] \{ animation: sheet-fade/);
    expect(keyframes('sheet-fade')).not.toContain('transform');
  });
});
