import type { QueryClient } from '@tanstack/react-query';
import type { GrowthRange } from '../../shared/growth';
import { growthQuery } from '../api';
import { initialRange } from './initialRange';

/** The range Growth will ask for first. */
function firstRange(qc: QueryClient, stored: string | null): GrowthRange {
  const cached = qc.getQueryData<{ enabledRanges?: GrowthRange[] }>(['growth', 'week'])?.enabledRanges;
  return initialRange(stored, cached);
}

/** Warm the range Growth will ask for first, so the screen opens with its data (react-query skips fresh data). Never rejects. */
export function prefetchGrowth(qc: QueryClient, stored: string | null): Promise<void> {
  return qc.prefetchQuery(growthQuery(firstRange(qc, stored))).catch(() => {});
}

/** True when that first range is already in the cache. */
export function growthDataCached(qc: QueryClient, stored: string | null): boolean {
  return qc.getQueryData(growthQuery(firstRange(qc, stored)).queryKey) !== undefined;
}

export function storedGrowthRange(): string | null {
  try {
    return localStorage.getItem('gd-growth-range');
  } catch {
    return null;
  }
}
