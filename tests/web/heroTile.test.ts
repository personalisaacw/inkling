import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { PostSummary } from '../../src/shared/api-types';

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, className }: { children?: unknown; className?: string }) => createElement('a', { className }, children as never),
}));

import { HeroTile } from '../../src/web/home/HeroTile';

const MIN = 60_000;
const NOW = 10_000_000_000;

function post(over: Partial<PostSummary> = {}): PostSummary {
  return {
    id: 'p',
    caption: 'hello',
    permalink: null,
    thumbnailUrl: null,
    mediaProductType: null,
    postedAt: NOW - 120 * MIN,
    status: 'ok',
    latest: { views: 100, t: NOW } as PostSummary['latest'],
    captureCount: 1,
    gapCount: 0,
    ...over,
  };
}

const render = (p: PostSummary, extra: Record<string, unknown> = {}) =>
  renderToStaticMarkup(createElement(HeroTile, { post: p, detail: undefined, now: NOW, ...extra }));

describe('HeroTile', () => {
  it('renders the thumbnail image', () => {
    expect(render(post({ thumbnailUrl: 'https://x.test/a.jpg' }))).toContain('src="https://x.test/a.jpg"');
  });
  it('falls back to the type label', () => {
    const html = render(post({ mediaProductType: 'REELS' }));
    expect(html).not.toContain('<img');
    expect(html).toContain('Reel');
  });
  it('uses a custom heading id', () => {
    const html = render(post(), { headingId: 'post-heading-x' });
    expect(html).toContain('aria-labelledby="post-heading-x"');
    expect(html).toContain('id="post-heading-x"');
    expect(html).not.toContain('latest-heading');
  });
  it('defaults the heading id', () => {
    expect(render(post())).toContain('id="latest-heading"');
  });
  it('shows Tracking when not latest', () => {
    expect(render(post(), { latest: false })).toMatch(/<h2[^>]*>Tracking<\/h2>/);
  });
});
