/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Tooltip } from '../../src/web/components/Tooltip';
import { MetricCard } from '../../src/web/components/MetricCard';

describe('Tooltip', () => {
  it('renders no tooltip, no title and no dangling describedby when idle', () => {
    const html = renderToStaticMarkup(createElement(Tooltip, { content: '7,214', children: createElement('span', { className: 'num' }, '7.2K') }));
    expect(html).not.toContain('role="tooltip"');
    expect(html).not.toContain('title=');
    expect(html).not.toContain('aria-describedby');
    expect(html).toContain('tabindex="0"');
  });
  it('does not add tabindex when focusable is false', () => {
    const html = renderToStaticMarkup(createElement(Tooltip, { content: 'x', focusable: false, children: createElement('span', {}, 'a') }));
    expect(html).not.toContain('tabindex');
    expect(html).not.toContain('aria-describedby');
  });
  it('MetricCard values use it instead of title', () => {
    const html = renderToStaticMarkup(createElement(MetricCard, { label: 'Views', value: 7214 }));
    expect(html).not.toContain('title=');
    expect(html).toContain('tabindex="0"');
  });
  it('MetricCard keeps its size classes next to the width classes', () => {
    const html = renderToStaticMarkup(createElement(MetricCard, { label: 'Views', value: 7214, size: 'hero' }));
    const cls = /<div class="(metric[^"]*)"/.exec(html)?.[1].split(/\s+/) ?? [];
    expect(cls).toContain('max-w-full');
    expect(cls).toContain('text-[length:var(--text-hero)]');
  });
  it('is styled, and metric spans no longer use title', () => {
    const css = readFileSync('src/web/styles.css', 'utf8');
    expect(css).toContain('.tooltip');
    expect(readFileSync('src/web/routes/posts.tsx', 'utf8')).not.toMatch(/title=\{formatExact/);
    expect(readFileSync('src/web/components/charts/TractionPanel.tsx', 'utf8')).not.toContain('title={whyMissing}');
  });
});
