import { createRoute } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import type { HealthResponse } from '../../shared/api-types';
import { useAccountOverview, useGrowth, useHealth, useNow, usePosts, useSimulatePost } from '../api';
import { Button } from '../components/Button';
import { EmptyState } from '../components/EmptyState';
import { RefreshButton } from '../components/RefreshButton';
import { QueryError } from '../components/QueryError';
import { HomeSkeleton } from '../components/Skeleton';
import { StatusBadge } from '../components/StatusBadge';
import { preloadScreens } from '../preload';
import { formatAbsolute, formatRelative } from '../format';
import { GoalCapsule } from '../home/GoalCapsule';
import { GoalTile } from '../home/GoalTile';
import { AudienceTile, FollowersTile } from '../home/SupportTiles';
import { TrackingPosts } from '../home/TrackingPosts';
import { prefetchTracked } from '../home/prefetchTracked';
import { trackedPosts } from '../home/trackedPosts';
import { armStagger } from '../motion';
import { queryClient } from '../queryClient';
import { LIVE_WINDOW_MS } from '../refresh';
import { useSpotlight } from '../surface/useSpotlight';
import { countRender } from '../swipe/testHooks';
import { rootRoute } from './root';


function HealthStrip({ health, now }: { health: HealthResponse | undefined; now: number }) {
  if (!health) return null;
  return (
    <div data-showcase="capture-status" className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-ink-2">
      {health.demo ? <StatusBadge kind="health" value="demo" /> : null}
      <StatusBadge kind="health" value={health.lastError ? 'error' : 'ok'} />
      <span title={health.lastTickAt ? formatAbsolute(health.lastTickAt) : undefined}>
        {health.lastTickAt ? `Last capture ${formatRelative(health.lastTickAt, now)}` : 'No capture yet'}
      </span>
      {health.lastError ? <span className="text-bad break-words min-w-0">{health.lastError}</span> : null}
    </div>
  );
}

export function HomePage() {
  countRender('home');
  const health = useHealth();
  const gridRef = useRef<HTMLDivElement>(null);
  const [goalTile, setGoalTile] = useState<HTMLElement | null>(null);
  useSpotlight(gridRef);
  const posts = usePosts();
  const overview = useAccountOverview();
  const growth = useGrowth('week');
  const simulate = useSimulatePost();
  const now = useNow();
  const newest = posts.data?.[0];
  const tracked = trackedPosts(posts.data ?? [], now);
  const homeShown = posts.data !== undefined;
  // Once Home's numbers are on screen, fetch the other screens in idle time.
  useEffect(() => {
    if (homeShown) preloadScreens();
  }, [homeShown]);
  // The posts most likely tapped next: warm their detail in idle time, again whenever the tracked list changes.
  const trackedKey = tracked.map((p) => p.id).join(',');
  useEffect(() => {
    if (!trackedKey) return;
    const run = () => prefetchTracked(queryClient, tracked);
    if (typeof requestIdleCallback === 'function') {
      const h = requestIdleCallback(run);
      return () => cancelIdleCallback(h);
    }
    const h = setTimeout(run, 1500);
    return () => clearTimeout(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the id list, not the array identity
  }, [trackedKey]);

  if (posts.isError && !posts.data) {
    return (
      <QueryError
        error={posts.error}
        retrying={posts.isFetching}
        onRetry={() => {
          void posts.refetch();
          void health.refetch();
          void overview.refetch();
          void growth.refetch();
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
          className="stagger grid grid-cols-1 gap-4 lg:grid-cols-12 lg:gap-5 lg:items-start">
          <TrackingPosts posts={tracked} now={now} />
          {/* Phone: the column dissolves (contents) so the goal tile can sit above the cards; lg: sticky column. */}
          <div
            data-support-column
            className="stagger-panel contents lg:flex lg:flex-col lg:gap-5 lg:col-span-4 lg:sticky lg:top-20">
            <GoalTile cardRef={setGoalTile} />
            <FollowersTile data={growth.data} error={growth.isError ? growth.error : null} />
            <AudienceTile data={overview.data} now={now} />
          </div>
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
