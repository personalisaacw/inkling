import { createRoute } from '@tanstack/react-router';
import { GrowthPage } from '../growth/GrowthPage';
import { rootRoute } from './root';

export const growthRoute = createRoute({ getParentRoute: () => rootRoute, path: '/growth', component: GrowthPage });
