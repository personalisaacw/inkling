import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DrawGate } from '../../src/web/charts/drawGate';
import { STAGGER_MS, armStagger, prefersReducedMotion } from '../../src/web/motion';

afterEach(() => vi.unstubAllGlobals());

describe('prefersReducedMotion', () => {
  it('is false without a window (SSR, unit tests)', () => {
    expect(prefersReducedMotion()).toBe(false);
  });
  it('follows the media query', () => {
    vi.stubGlobal('window', { matchMedia: (q: string) => ({ matches: q === '(prefers-reduced-motion: reduce)' }) });
    expect(prefersReducedMotion()).toBe(true);
    vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) });
    expect(prefersReducedMotion()).toBe(false);
  });
});

describe('DrawGate: the chart draws in on the first render and after a reset, never on polling', () => {
  it('draws once, then not on later updates (polling)', () => {
    const g = new DrawGate();
    expect(g.take(false)).toBe(true);
    expect(g.take(false)).toBe(false);
    expect(g.take(false)).toBe(false);
  });
  it('draws again after reset (a new chart: stage change, remount, StrictMode re-init)', () => {
    const g = new DrawGate();
    g.take(false);
    g.reset();
    expect(g.take(false)).toBe(true);
    expect(g.take(false)).toBe(false);
  });
  it('never draws under reduced motion, and the first update is not saved up for later', () => {
    const g = new DrawGate();
    expect(g.take(true)).toBe(false);
    expect(g.take(false)).toBe(false);
  });
});

describe('draw-in wiring (source-level guards)', () => {
  const read = (f: string) => readFileSync(new URL(`../../src/web/${f}`, import.meta.url), 'utf8');
  const views = read('components/charts/ViewsChart.tsx');
  const option = read('charts/viewsOption.ts');
  const echart = read('components/charts/EChart.tsx');

  it('ViewsChart remounts the chart on view or window change', () => {
    expect(views).toMatch(/<EChart\s+key=\{`\$\{view\}-\$\{win\}`\}/);
  });
  it('ViewsChart turns ECharts animation on only from the draw flag', () => {
    expect(views).toMatch(/draw: boolean/);
    expect(option).toMatch(/animation: draw,/);
    expect(option).toMatch(/animationDurationUpdate: 0/);
  });
  it('EChart resets the gate when the chart is created, inside the init effect', () => {
    const init = echart.slice(echart.indexOf('echarts.init(el'), echart.indexOf('ro.disconnect()'));
    expect(init).toContain('gate.current.reset()');
  });
  it('nothing touches the chart while the line draws: no resize on the observer\'s first call, no animation:false, fade after the draw', () => {
    // ResizeObserver fires once on observe(); an unconditional c.resize() there ends the draw-in at once.
    expect(echart).not.toMatch(/new ResizeObserver\(\(\) => c\.resize\(\)\)/);
    expect(echart).toMatch(/if \(now === size\) return;/);
    // setOption with animation:false stops the running clip animation; updates before 600ms slow it.
    expect(echart).not.toMatch(/^\s*animation: false,/m);
    expect(Number(echart.match(/FADE_DELAY_MS = (\d+)/)![1])).toBeGreaterThanOrEqual(600);
  });
  it('EChart takes the gate (with reduced motion) and passes the result to build', () => {
    expect(echart).toMatch(/const draw = gate\.current\.take\(prefersReducedMotion\(\)\)/);
    expect(echart).toMatch(/build\(theme, draw\)/);
  });
});

describe('armStagger: the entrance plays on first load only', () => {
  it('flags the container once, after the entrance, and ignores null and repeat calls', () => {
    vi.useFakeTimers();
    try {
      const attrs = new Map<string, string>();
      const el = { dataset: {} as Record<string, string>, setAttribute: (k: string, v: string) => void attrs.set(k, v) } as unknown as HTMLElement;
      armStagger(null);
      armStagger(el);
      armStagger(el);
      expect(attrs.has('data-staggered')).toBe(false);
      vi.advanceTimersByTime(STAGGER_MS - 1);
      expect(attrs.has('data-staggered')).toBe(false);
      vi.advanceTimersByTime(1);
      expect(attrs.get('data-staggered')).toBe('');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('Posts rows: first commit and the back-navigation morph', () => {
  it('renders the first rows, and a later row only once it has been opened', async () => {
    const { rowIsRendered, nameRowForMorph, FIRST_ROWS } = await import('../../src/web/motion');
    expect(rowIsRendered(0, 'a', false)).toBe(true);
    expect(rowIsRendered(FIRST_ROWS - 1, 'b', false)).toBe(true);
    expect(rowIsRendered(FIRST_ROWS + 1, 'deep-post', false)).toBe(false);
    expect(rowIsRendered(FIRST_ROWS + 1, 'deep-post', true)).toBe(true);
    nameRowForMorph({ querySelectorAll: () => [] } as unknown as HTMLElement, 'deep-post');
    // Coming back from that post: its row must be in the first commit, so the morph has a target.
    expect(rowIsRendered(FIRST_ROWS + 1, 'deep-post', false)).toBe(true);
  });

  it('forgets the opened row once the whole list is rendered, so later visits do not keep naming it', async () => {
    const { rowIsRendered, rowIsNamed, nameRowForMorph, clearMorphRow, FIRST_ROWS, VT_ROWS } = await import('../../src/web/motion');
    nameRowForMorph({ querySelectorAll: () => [] } as unknown as HTMLElement, 'deep-post');
    expect(rowIsNamed(VT_ROWS + 1, 'deep-post')).toBe(true);
    clearMorphRow();
    expect(rowIsNamed(VT_ROWS + 1, 'deep-post')).toBe(false);
    expect(rowIsRendered(FIRST_ROWS + 1, 'deep-post', false)).toBe(false);
  });
});
