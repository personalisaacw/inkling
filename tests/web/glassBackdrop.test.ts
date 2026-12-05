import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { GlassBackdrop, GlassBackdropLayer } from '../../src/web/surface/GlassBackdrop';

describe('GlassBackdropLayer', () => {
  it('with no url renders the fallback, hidden from assistive tech, with no image', () => {
    const html = renderToStaticMarkup(createElement(GlassBackdropLayer, { url: null }));
    expect(html).toContain('backdrop-fallback');
    expect(html).toContain('aria-hidden="true"');
    expect(html).not.toContain('<img');
  });
  it('with a url renders the image and no fallback class', () => {
    const html = renderToStaticMarkup(createElement(GlassBackdropLayer, { url: '/t.png' }));
    expect(html).toContain('<img');
    expect(html).toContain('aria-hidden="true"');
    expect(html).not.toContain('backdrop-fallback');
  });
});

describe('GlassBackdrop', () => {
  it('renders nothing outside the glass style (server render reports depth)', () => {
    expect(renderToStaticMarkup(createElement(GlassBackdrop, { url: null }))).toBe('');
  });
});
