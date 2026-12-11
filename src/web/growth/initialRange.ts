import type { GrowthRange } from '../../shared/growth';
import { defaultRange } from '../../shared/growth';

const RANGES: readonly GrowthRange[] = ['week', 'month', '3months', 'all'];

/** The range Growth should ask for first. Pure: callers pass in what the cache already knows. */
export function initialRange(stored: string | null, cachedEnabled: GrowthRange[] | undefined): GrowthRange {
  if (cachedEnabled) return defaultRange(cachedEnabled, stored);
  return RANGES.find((r) => r === stored) ?? 'week';
}
