import { createRoute, lazyRouteComponent } from '@tanstack/react-router';
import { rootRoute } from './root';

/** The page (and the charting library) loads on demand so Home and Posts stay light. */
export const postRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/posts/$id',
  component: lazyRouteComponent(() => import('./PostPage')),
});
