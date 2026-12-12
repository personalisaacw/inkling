import { describe, expect, it } from 'vitest';
import type { PostSummary } from '../../src/shared/api-types';
import { trackedPosts } from '../../src/web/home/trackedPosts';

const H = 3_600_000;
const NOW = 10_000_000_000;

function mk(id: string, ageH: number, status: string): PostSummary {
  return {
    id,
    caption: null,
    permalink: null,
    thumbnailUrl: null,
    mediaProductType: null,
    postedAt: NOW - ageH * H,
    status,
    latest: null,
    captureCount: 0,
    gapCount: 0,
  };
}

describe('trackedPosts card age limit', () => {
  const MIN = 60_000;
  const at = (id: string, ageMin: number, status = 'ok'): PostSummary => ({ ...mk(id, 0, status), postedAt: NOW - ageMin * MIN });
  it('shows a tracking post at 2879 min and not one at 2881 min', () => {
    expect(trackedPosts([at('in', 2879), at('out', 2881)], NOW).map((p) => p.id)).toEqual(['in']);
  });
  it('with none qualifying, falls back to the newest post', () => {
    expect(trackedPosts([at('b', 3000), at('a', 2881)], NOW).map((p) => p.id)).toEqual(['a']);
  });
});

describe('trackedPosts', () => {
  it('returns [] for no posts', () => {
    expect(trackedPosts([])).toEqual([]);
  });

  it('returns the tracking posts, newest first, in any input order', () => {
    const done = mk('done', 72, 'complete');
    const a = mk('a', 2, 'ok');
    const b = mk('b', 30, 'ok');
    expect(trackedPosts([b, done, a], NOW).map((p) => p.id)).toEqual(['a', 'b']);
    expect(trackedPosts([done, a, b], NOW).map((p) => p.id)).toEqual(['a', 'b']);
  });

  it('falls back to the newest post when all are complete', () => {
    const r = trackedPosts([mk('old', 100, 'complete'), mk('new', 50, 'complete'), mk('mid', 70, 'complete')], NOW);
    expect(r.map((p) => p.id)).toEqual(['new']);
  });

  it('does not mutate its input', () => {
    const input = [mk('b', 30, 'ok'), mk('a', 2, 'ok')];
    const copy = [...input];
    trackedPosts(input, NOW);
    expect(input).toEqual(copy);
  });
});
