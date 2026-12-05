import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { nearestEnabled, startsDrag, stepEnabled, tryCapture } from '../../src/web/components/segmented';
import { SegmentedControl } from '../../src/web/components/SegmentedControl';

describe('stepEnabled', () => {
  it('skips disabled options', () => expect(stepEnabled([false, true, false], 0, 1)).toBe(2));
  it('stays put when nothing enabled ahead', () => expect(stepEnabled([false, true, true], 0, 1)).toBe(0));
  it('clamps at the start', () => expect(stepEnabled([false, false], 0, -1)).toBe(0));
});

describe('nearestEnabled', () => {
  it('ignores disabled and ties go low', () =>
    expect(nearestEnabled([10, 30, 50], [false, true, false], 29)).toBe(0));
  it('picks the closest', () => expect(nearestEnabled([10, 30, 50], [false, false, false], 41)).toBe(2));
});

describe('startsDrag', () => {
  it('needs time or distance', () => {
    expect(startsDrag(179, 5)).toBe(false);
    expect(startsDrag(180, 0)).toBe(true);
    expect(startsDrag(0, -6)).toBe(true);
  });
});

describe('tryCapture', () => {
  it('returns true when the pointer is captured', () => {
    const seen: number[] = [];
    expect(tryCapture({ setPointerCapture: (id) => void seen.push(id) }, 7)).toBe(true);
    expect(seen).toEqual([7]);
  });
  it('returns false instead of throwing for a released pointer', () => {
    const dead = {
      setPointerCapture() {
        throw new Error('No active pointer');
      },
    };
    expect(tryCapture(dead, 7)).toBe(false);
  });
});

describe('SegmentedControl motion', () => {
  const css = readFileSync('src/web/styles.css', 'utf8');
  const src = readFileSync('src/web/components/SegmentedControl.tsx', 'utf8');
  it('turns the pill transition off under reduced motion', () => {
    const block = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(block).toMatch(/\.seg-pill, \.seg-pill-lifted[^{]*\{ transition: none; \}/);
  });
  it('keeps the transition out of inline styles and uses the recipe shadow', () => {
    expect(src).not.toContain('transition:');
    expect(src).not.toMatch(/shadow-(sm|lg)/);
    expect(css).toContain('box-shadow: var(--tile-shadow)');
  });
});

describe('SegmentedControl markup', () => {
  it('renders a labelled group with one pressed button', () => {
    const html = renderToStaticMarkup(
      createElement(SegmentedControl<string>, {
        label: 'Time window',
        options: [
          { value: '15m', label: '15m' },
          { value: '1h', label: '1h', disabled: true },
        ],
        value: '15m',
        onChange: () => {},
      }),
    );
    expect(html).toContain('role="group"');
    expect(html).toContain('aria-label="Time window"');
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(html).toMatch(/<button[^>]*disabled/);
  });
});
