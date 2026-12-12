import { createRoute, lazyRouteComponent } from '@tanstack/react-router';
import { loadGrowthPage } from '../growth/growthChunk';
import { prefetchGrowth, storedGrowthRange } from '../growth/prefetchGrowth';
import { queryClient } from '../queryClient';
import { rootRoute } from './root';

/** The page (and the charting library) loads on demand so Home and Posts stay light. */
export const growthRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/growth',
  // Fire and forget: warm the same key the page will ask for, but never hold navigation.
  loader: () => prefetchGrowth(queryClient, storedGrowthRange()),
  component: lazyRouteComponent(loadGrowthPage, 'GrowthPage'),
});
