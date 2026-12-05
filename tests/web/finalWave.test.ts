import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ViewToggle } from '../../src/web/components/post/ViewToggle';
import { MetricCard } from '../../src/web/components/MetricCard';
import { RollingNumber } from '../../src/web/components/RollingNumber';
import { formatCompact } from '../../src/web/format';

const src = (f: string) => readFileSync(new URL(`../../src/web/${f}`, import.meta.url), 'utf8');

describe('final fix wave guards', () => {
  it('RollingNumber names the whole value once and hides the per-digit spans', () => {
    const html = renderToStaticMarkup(createElement(RollingNumber, { value: 7214 }));
    expect(html).toContain(`aria-label="${formatCompact(7214)}"`);
    const digits = html.match(/<span[^>]*class="roll-digit[^"]*"[^>]*>/g) ?? [];
    expect(digits.length).toBeGreaterThan(0);
    for (const d of digits) expect(d).toContain('aria-hidden="true"');
  });
  it('ViewToggle is not a tile (no spotlight or glass target) and keeps its pill radius', () => {
    const html = renderToStaticMarkup(createElement(ViewToggle, { mode: 'simple', onChange: () => {} }));
    expect(html).not.toMatch(/class="([^"]* )?tile[ "]/);
    expect(html).toContain('rounded-pill');
    expect(html).toContain('bg-surface');
  });
  it('word values in a metric use normal tracking, figures keep the tight tracking', () => {
    const word = renderToStaticMarkup(createElement(MetricCard, { label: 'Capture', value: 'No gaps', size: 'sm' }));
    const num = renderToStaticMarkup(createElement(MetricCard, { label: 'Views', value: 4200 }));
    expect(word).toContain('letter-spacing:normal');
    expect(num).not.toContain('letter-spacing');
  });
  it('the view-transition tracker handles a rejected finished promise', () => {
    const s = src('motion.ts');
    expect(s).toContain('t.finished.then(clear, clear)');
    expect(s).not.toContain('finished.finally');
  });
  it('the post loader does not wait when no view transition will run', () => {
    const s = src('routes/post.tsx');
    expect(s).toContain('document.startViewTransition');
    expect(s).toContain('prefersReducedMotion()');
  });
  it('the Shell only polls posts for the glass style', () => {
    expect(src('routes/root.tsx')).toContain("usePosts({ enabled: surface === 'glass' })");
  });
  it('the segmented control leaves vertical panning to the browser', () => {
    expect(src('components/SegmentedControl.tsx')).toContain("touchAction: 'pan-y'");
  });
  it('the thumbnail placeholder uses the readable ink', () => {
    expect(src('components/Thumb.tsx')).not.toContain('text-ink-3');
  });
  it('the gallery blurs and dims the page behind it', () => {
    expect(src('surface/switcher.css')).toMatch(/\[data-gallery="open"\] main \{[^}]*filter: blur\(/);
  });
  it('the root route has a styled not-found component', () => {
    expect(src('routes/root.tsx')).toContain('notFoundComponent');
  });
});
