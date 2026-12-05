import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { formatCompact, formatExact } from '../../src/web/format';
import { RollingNumber } from '../../src/web/components/RollingNumber';
import { MetricCard } from '../../src/web/components/MetricCard';

const text = (html: string) => html.replace(/<[^>]*>/g, '');

describe('RollingNumber', () => {
  it('keeps the exact formatted text', () => {
    const html = renderToStaticMarkup(createElement(RollingNumber, { value: 12345, format: formatExact }));
    expect(text(html)).toBe(formatExact(12345));
  });
  it('renders the empty value', () => {
    expect(text(renderToStaticMarkup(createElement(RollingNumber, { value: null })))).toBe(formatCompact(null));
  });
  it('formats compactly by default', () => {
    expect(text(renderToStaticMarkup(createElement(RollingNumber, { value: 1_234_567 })))).toBe(formatCompact(1234567));
  });
  it('hero MetricCard uses it, other sizes do not', () => {
    const hero = renderToStaticMarkup(createElement(MetricCard, { label: 'Views', value: 7214, size: 'hero' }));
    const md = renderToStaticMarkup(createElement(MetricCard, { label: 'Views', value: 7214 }));
    expect(hero).toContain('rolling-number');
    expect(md).not.toContain('rolling-number');
    expect(text(hero)).toContain(formatCompact(7214));
  });
});
