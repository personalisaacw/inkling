import type { QueryClient } from '@tanstack/react-query';
import type { GrowthRange } from '../../shared/growth';
import { growthQuery } from '../api';
import { initialRange } from './initialRange';

/** Warm the range Growth will ask for first, so the screen opens with its data (react-query skips fresh data). Never throws. */
export function prefetchGrowth(qc: QueryClient, stored: string | null): void {
  const cached = qc.getQueryData<{ enabledRanges?: GrowthRange[] }>(['growth', 'week'])?.enabledRanges;
  void qc.prefetchQuery(growthQuery(initialRange(stored, cached))).catch(() => {});
}

export function storedGrowthRange(): string | null {
  try {
    return localStorage.getItem('gd-growth-range');
  } catch {
    return null;
  }
}
