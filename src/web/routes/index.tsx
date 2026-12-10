import { createRoute } from '@tanstack/react-router';
import { useRef, useState } from 'react';
import type { HealthResponse } from '../../shared/api-types';
import { useAccountOverview, useHealth, useNow, usePost, usePosts, useSimulatePost } from '../api';
import { Button } from '../components/Button';
import { EmptyState } from '../components/EmptyState';
import { RefreshButton } from '../components/RefreshButton';
import { QueryError } from '../components/QueryError';
import { HomeSkeleton } from '../components/Skeleton';
import { StatusBadge } from '../components/StatusBadge';
import { formatAbsolute, formatRelative } from '../format';
import { GoalCapsule } from '../home/GoalCapsule';
import { GoalTile } from '../home/GoalTile';
import { HeroTile } from '../home/HeroTile';
import { AudienceTile, CaptureTile, FollowersTile, NonFollowerTile } from '../home/SupportTiles';
import { armStagger } from '../motion';
import { LIVE_WINDOW_MS } from '../refresh';
import { useSpotlight } from '../surface/useSpotlight';
import { rootRoute } from './root';


function HealthStrip({ health, now }: { health: HealthResponse | undefined; now: number }) {
  if (!health) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-ink-2">
      {health.demo ? <StatusBadge kind="health" value="demo" /> : null}
      <StatusBadge kind="health" value={health.lastError ? 'error' : 'ok'} />
      <span title={health.lastTickAt ? formatAbsolute(health.lastTickAt) : undefined}>
        {health.lastTickAt ? `Last capture ${formatRelative(health.lastTickAt, now)}` : 'No capture yet'}
      </span>
      {health.lastError ? <span className="text-bad break-words min-w-0">{health.lastError}</span> : null}
    </div>
  );
}

function HomePage() {
  const health = useHealth();
  const gridRef = useRef<HTMLDivElement>(null);
  const [goalTile, setGoalTile] = useState<HTMLElement | null>(null);
  useSpotlight(gridRef);
  const posts = usePosts();
  const overview = useAccountOverview();
  const simulate = useSimulatePost();
  const now = useNow();
  const newest = posts.data?.[0];
  const detail = usePost(newest?.id);

  if (posts.isError && !posts.data) {
    return (
      <QueryError
        error={posts.error}
        retrying={posts.isFetching}
        onRetry={() => {
          void posts.refetch();
          void health.refetch();
          void overview.refetch();
        }}
      />
    );
  }
  if (!posts.data) return <HomeSkeleton />;

  const demoAction = health.data?.demo ? (
    <Button variant="primary" onClick={() => simulate.mutate()} disabled={simulate.isPending}>
      {simulate.isPending ? 'Simulating…' : 'Simulate new post'}
    </Button>
  ) : null;

  return (
    <>
      <h1 className="sr-only">Home</h1>
      <GoalCapsule tile={goalTile} />
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 mb-5">
        <HealthStrip health={health.data} now={now} />
        <div className="flex flex-wrap items-center gap-3">
          {newest ? demoAction : null}
          <RefreshButton />
        </div>
      </div>
      {simulate.isError ? <p className="text-bad text-sm mb-4">{simulate.error.message}</p> : null}
      {newest ? (
        <div
          ref={(el) => {
            gridRef.current = el;
            armStagger(el);
          }}
          className="stagger grid grid-cols-2 gap-4 lg:grid-cols-12 lg:gap-5 lg:items-start">
          <HeroTile
            post={newest}
            detail={detail.data}
            detailError={detail.isError}
            now={now}
            className="home-hero col-span-2 lg:col-span-8 lg:self-stretch"
          />
          <GoalTile cardRef={setGoalTile} />
          <NonFollowerTile detail={detail.data} className="lg:col-span-4" />
          <CaptureTile post={newest} health={health.data} now={now} className="lg:col-span-4" />
          <FollowersTile
            data={overview.data}
            error={overview.isError ? overview.error : null}
            className="col-span-2 lg:col-span-4"
          />
          <AudienceTile data={overview.data} now={now} className="col-span-2 lg:col-span-4" />
        </div>
      ) : (
        <EmptyState title="No posts yet" action={demoAction}>
          Posts appear here automatically within a minute of publishing. Nothing to do on your side.
        </EmptyState>
      )}
    </>
  );
}

export const indexRoute = createRoute({ getParentRoute: () => rootRoute, path: '/', component: HomePage });
