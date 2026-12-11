import { describe, expect, it, vi } from 'vitest';
import type { QueryClient } from '@tanstack/react-query';
import { prefetchGrowth } from '../../src/web/growth/prefetchGrowth';

function fakeClient(cache: Record<string, unknown> = {}) {
  const prefetchQuery = vi.fn((_q: unknown) => Promise.resolve());
  const getQueryData = vi.fn((key: readonly unknown[]) => cache[key.join('/')]);
  return { qc: { prefetchQuery, getQueryData } as unknown as QueryClient, prefetchQuery };
}
const keyOf = (fn: ReturnType<typeof vi.fn>) => (fn.mock.calls[0][0] as { queryKey: string[] }).queryKey;

describe('prefetchGrowth', () => {
  it('warms the range Growth will open with, from the cached enabled ranges', () => {
    const { qc, prefetchQuery } = fakeClient({ 'growth/week': { enabledRanges: ['week', 'month'] } });
    prefetchGrowth(qc, null);
    expect(keyOf(prefetchQuery)).toEqual(['growth', 'month']);
  });
  it('uses the remembered range when it is enabled', () => {
    const { qc, prefetchQuery } = fakeClient({ 'growth/week': { enabledRanges: ['week', 'month', '3months'] } });
    prefetchGrowth(qc, '3months');
    expect(keyOf(prefetchQuery)).toEqual(['growth', '3months']);
  });
  it('without cached ranges asks for the remembered one, else week', () => {
    const a = fakeClient();
    prefetchGrowth(a.qc, 'month');
    expect(keyOf(a.prefetchQuery)).toEqual(['growth', 'month']);
    const b = fakeClient();
    prefetchGrowth(b.qc, null);
    expect(keyOf(b.prefetchQuery)).toEqual(['growth', 'week']);
  });
});
