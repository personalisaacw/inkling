import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { PostSummary } from '../../src/shared/api-types';

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, className, 'aria-describedby': describedBy }: { children?: unknown; className?: string; 'aria-describedby'?: string }) =>
    createElement('a', { className, 'aria-describedby': describedBy }, children as never),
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
    expect(html).toMatch(/>Reel<\/div>/);
  });
  it('falls back to the Post label when the type is unknown', () => {
    const html = render(post({ mediaProductType: null }));
    expect(html).not.toContain('<img');
    expect(html).toMatch(/>Post<\/div>/);
  });
  it('uses a custom heading id', () => {
    const html = render(post(), { headingId: 'post-heading-x' });
    expect(html).toContain('aria-labelledby="post-heading-x post-heading-x-caption"');
    expect(html).toContain('id="post-heading-x"');
    expect(html).not.toContain('latest-heading');
  });
  it('defaults the heading id', () => {
    expect(render(post())).toContain('id="latest-heading"');
  });
  it('shows Tracking when not latest', () => {
    expect(render(post(), { latest: false })).toMatch(/<h2[^>]*>Tracking<\/h2>/);
  });
  it('names the section by heading and caption, and describes the link by the caption', () => {
    const html = render(post(), { headingId: 'h1' });
    expect(html).toContain('aria-labelledby="h1 h1-caption"');
    expect(html).toMatch(/<p[^>]*id="h1-caption"/);
    expect(html).toContain('aria-describedby="h1-caption"');
  });
  it('gives the thumbnail its morph name', () => {
    expect(render(post({ id: 'abc' }))).toMatch(/view-transition-name:\s*th-abc/);
  });
  it('shows Tracking only once on a later non-live card', () => {
    const html = render(post({ postedAt: NOW - 120 * MIN }), { latest: false });
    expect(html.match(/Tracking/g)).toHaveLength(1);
  });
});
