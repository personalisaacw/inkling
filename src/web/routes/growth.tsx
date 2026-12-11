import type { GrowthRange } from '../../shared/growth';
import { createRoute, lazyRouteComponent } from '@tanstack/react-router';
import { growthQuery } from '../api';
import { initialRange } from '../growth/initialRange';
import { queryClient } from '../queryClient';
import { rootRoute } from './root';

function storedRange(): string | null {
  try {
    return localStorage.getItem('gd-growth-range');
  } catch {
    return null;
  }
}

/** The page (and the charting library) loads on demand so Home and Posts stay light. */
export const growthRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/growth',
  // Fire and forget: warm the same key the page will ask for, but never hold navigation.
  loader: () => {
    const cached = queryClient.getQueryData<{ enabledRanges?: GrowthRange[] }>(['growth', 'week'])?.enabledRanges;
    void queryClient.prefetchQuery(growthQuery(initialRange(storedRange(), cached)));
  },
  component: lazyRouteComponent(() => import('../growth/GrowthPage'), 'GrowthPage'),
});
