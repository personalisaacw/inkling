import { createRoute } from '@tanstack/react-router';
import { rootRoute } from './root';

// Placeholder shell; the real page lands in a later task.
function GrowthPage() {
  return (
    <section>
      <h1>Growth</h1>
    </section>
  );
}

export const growthRoute = createRoute({ getParentRoute: () => rootRoute, path: '/growth', component: GrowthPage });
