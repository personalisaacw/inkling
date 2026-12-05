/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Tooltip } from '../../src/web/components/Tooltip';
import { MetricCard } from '../../src/web/components/MetricCard';

describe('Tooltip', () => {
  it('renders no tooltip and no title when idle, and describes the child', () => {
    const html = renderToStaticMarkup(createElement(Tooltip, { content: '7,214', children: createElement('span', { className: 'num' }, '7.2K') }));
    expect(html).not.toContain('role="tooltip"');
    expect(html).not.toContain('title=');
    expect(html).toMatch(/<span[^>]*aria-describedby="[^"]+"/);
    expect(html).toContain('tabindex="0"');
  });
  it('does not add tabindex when focusable is false', () => {
    const html = renderToStaticMarkup(createElement(Tooltip, { content: 'x', focusable: false, children: createElement('span', {}, 'a') }));
    expect(html).not.toContain('tabindex');
  });
  it('gives each instance a unique id', () => {
    const html = renderToStaticMarkup(
      createElement('div', null, createElement(Tooltip, { content: 'a', children: createElement('b', {}, '1') }), createElement(Tooltip, { content: 'b', children: createElement('b', {}, '2') })),
    );
    const ids = [...html.matchAll(/aria-describedby="([^"]+)"/g)].map((m) => m[1]);
    expect(ids).toHaveLength(2);
    expect(ids[0]).not.toBe(ids[1]);
  });
  it('MetricCard values use it instead of title', () => {
    const html = renderToStaticMarkup(createElement(MetricCard, { label: 'Views', value: 7214 }));
    expect(html).not.toContain('title=');
    expect(html).toContain('aria-describedby');
    const none = renderToStaticMarkup(createElement(MetricCard, { label: 'Views', value: null }));
    expect(none).toContain('aria-describedby');
  });
  it('is styled, and metric spans no longer use title', () => {
    const css = readFileSync('src/web/styles.css', 'utf8');
    expect(css).toContain('.tooltip');
    expect(readFileSync('src/web/routes/posts.tsx', 'utf8')).not.toMatch(/title=\{formatExact/);
    expect(readFileSync('src/web/components/charts/TractionPanel.tsx', 'utf8')).not.toContain('title={whyMissing}');
  });
});
