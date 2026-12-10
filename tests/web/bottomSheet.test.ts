import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BottomSheet } from '../../src/web/components/BottomSheet';

describe('BottomSheet', () => {
  const html = renderToStaticMarkup(
    createElement(BottomSheet, { open: false, onClose: () => {}, title: 'Views over time', children: createElement('p', {}, 'Body') }),
  );
  it('renders a closed native dialog labelled by its h2 title', () => {
    expect(html).toMatch(/^<dialog /);
    expect(html).not.toMatch(/<dialog[^>]* open/);
    const id = /aria-labelledby="([^"]+)"/.exec(html)?.[1];
    expect(html).toContain(`<h2 id="${id}">Views over time</h2>`);
  });
  it('has a top close control of at least 44px next to the title (M3)', () => {
    const top = html.slice(0, html.indexOf('<p>Body</p>'));
    expect(top).toMatch(/<button[^>]*aria-label="Close"[^>]*>/);
    expect(top).toMatch(/size-11/);
  });
  it('shows the children and a Done button', () => {
    expect(html).toContain('<p>Body</p>');
    expect(html).toMatch(/<button[^>]*>Done<\/button>/);
  });
  it('omits the Done button when hideDone is set', () => {
    const h = renderToStaticMarkup(
      createElement(BottomSheet, { open: false, onClose: () => {}, title: 'T', hideDone: true, children: createElement('p', {}, 'Body') }),
    );
    expect(h).not.toContain('Done');
  });
});
