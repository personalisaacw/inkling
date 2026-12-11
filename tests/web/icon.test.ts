import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Icon, type IconName } from '../../src/web/components/Icon';

const names: IconName[] = ['views', 'reach', 'interactions', 'followers', 'clock', 'health', 'home', 'posts', 'style', 'external', 'growth'];

describe('Icon', () => {
  for (const name of names) {
    it(`renders ${name} as a 16px line icon`, () => {
      const html = renderToStaticMarkup(createElement(Icon, { name }));
      expect(html).toContain('width="16"');
      expect(html).toContain('height="16"');
      expect(html).toContain('stroke-width="1.75"');
      expect(html).toContain('stroke="currentColor"');
      expect(html).toContain('fill="none"');
      expect(html).toContain('aria-hidden="true"');
      expect(html).toMatch(/<path|<circle/);
      expect(html).not.toContain('role=');
    });
    it(`labels ${name} when given a label`, () => {
      const html = renderToStaticMarkup(createElement(Icon, { name, label: 'Views' }));
      expect(html).toContain('role="img"');
      expect(html).toContain('aria-label="Views"');
      expect(html).not.toContain('aria-hidden');
    });
  }
});
