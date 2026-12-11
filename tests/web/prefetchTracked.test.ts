import { describe, expect, it, vi } from 'vitest';
import type { QueryClient } from '@tanstack/react-query';
import type { PostSummary } from '../../src/shared/api-types';
import { prefetchTracked } from '../../src/web/home/prefetchTracked';

const post = (i: number) => ({ id: `p${i}`, postedAt: 1000 + i }) as PostSummary;
function fakeClient(cached: string[] = []) {
  const prefetchQuery = vi.fn((_q: unknown) => Promise.resolve());
  const getQueryData = vi.fn((key: readonly unknown[]) => (cached.includes(key[1] as string) ? {} : undefined));
  return { qc: { prefetchQuery, getQueryData } as unknown as QueryClient, prefetchQuery };
}

describe('prefetchTracked', () => {
  it('prefetch caps at 5 newest tracked', () => {
    const { qc, prefetchQuery } = fakeClient();
    prefetchTracked(qc, Array.from({ length: 12 }, (_, i) => post(i)));
    const keys = prefetchQuery.mock.calls.map((c) => (c[0] as { queryKey: string[] }).queryKey);
    expect(keys).toEqual([11, 10, 9, 8, 7].map((i) => ['post', `p${i}`]));
  });
  it('skips posts already cached', () => {
    const { qc, prefetchQuery } = fakeClient(['p2']);
    prefetchTracked(qc, [post(1), post(2), post(3)]);
    expect(prefetchQuery).toHaveBeenCalledTimes(2);
  });
  it('does nothing for an empty list', () => {
    const { qc, prefetchQuery } = fakeClient();
    prefetchTracked(qc, []);
    expect(prefetchQuery).not.toHaveBeenCalled();
  });
});
