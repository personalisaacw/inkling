import { createRoute } from '@tanstack/react-router';
import { GoalCalendar } from '../goal/GoalCalendar';
import { rootRoute } from './root';

export const goalRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/goal',
  // Any value is passed through: the API rejects a malformed month and the page shows that error.
  validateSearch: (s: Record<string, unknown>): { m?: string } => (s.m === undefined || s.m === '' ? {} : { m: String(s.m) }),
  component: GoalPage,
});

function GoalPage() {
  const { m } = goalRoute.useSearch();
  return <GoalCalendar month={m} />;
}
