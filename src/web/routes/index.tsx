import { Link, createRoute } from '@tanstack/react-router';
import type { AccountOverview, HealthResponse, PostSummary } from '../../shared/api-types';
import { useAccountOverview, useHealth, useNow, usePost, usePosts, useSimulatePost } from '../api';
import { Button } from '../components/Button';
import { EmptyState } from '../components/EmptyState';
import { LiveRing } from '../components/LiveRing';
import { MetricCard } from '../components/MetricCard';
import { RefreshButton } from '../components/RefreshButton';
import { QueryError } from '../components/QueryError';
import { HomeSkeleton } from '../components/Skeleton';
import { Sparkline } from '../components/Sparkline';
import { postStatus } from '../charts/quality';
import { StatusBadge } from '../components/StatusBadge';
import { formatAbsolute, formatCompact, formatExact, formatPercent, formatRelative } from '../format';
import { LIVE_WINDOW_MS } from '../refresh';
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

function LivePost({ post, now, live }: { post: PostSummary; now: number; live: boolean }) {
  const detail = usePost(live ? post.id : undefined);
  const t = detail.data?.traction;
  const age = Math.max(0, Math.floor((now - post.postedAt) / 60_000));
  return (
    <section aria-labelledby="latest-heading" className="bg-surface border border-line rounded-tile p-5 sm:p-8">
      <div className="flex items-center gap-2">
        {live ? <LiveRing /> : null}
        <h2 id="latest-heading" className="label !text-ink-2">
          {live ? `Live · ${age} min since posting` : 'Latest post'}
        </h2>
      </div>
      <p className="mt-3 text-lg font-medium leading-snug line-clamp-2" title={post.caption ?? undefined}>
        {post.caption || 'No caption'}
      </p>
      <p className="text-sm text-ink-2 mt-1 flex flex-wrap items-center gap-x-4 gap-y-1">
        <span title={formatAbsolute(post.postedAt)}>Posted {formatRelative(post.postedAt, now)}</span>
        <StatusBadge kind="health" value={postStatus(post, now)} />
      </p>

      {post.latest === null ? (
        <p className="mt-6 text-ink-2">Waiting for first capture. The first numbers arrive within a minute.</p>
      ) : (
        <>
          <div className="mt-6">
            <MetricCard label="Views" icon="views" value={post.latest.views} size="hero" />
          </div>
          <div className="mt-6 grid grid-cols-2 gap-x-6 gap-y-5 pt-5 border-t border-line">
            {live ? (
              <MetricCard
                label="Velocity"
                value={t?.velocityPerMin == null ? '–' : formatCompact(Math.round(t.velocityPerMin))}
                hint="views / min"
              />
            ) : (
              <MetricCard label="Reach" icon="reach" value={post.latest.reach} />
            )}
            {live ? (
              <MetricCard
                label="Non-followers"
                value={formatPercent(t?.nonFollowerShare)}
                hint="Estimated follower split"
              />
            ) : (
              <MetricCard label="Interactions" icon="interactions" value={post.latest.totalInteractions} />
            )}
          </div>
        </>
      )}

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        {post.gapCount === 0 ? (
          <span className="text-sm text-ink-2">No capture gaps</span>
        ) : (
          <StatusBadge kind="quality" value="gap" label={`${post.gapCount} capture gap${post.gapCount === 1 ? '' : 's'}`} />
        )}
        <Link
          to="/posts/$id"
          params={{ id: post.id }}
          className="inline-flex items-center min-h-11 text-sm font-semibold text-signal-text"
        >
          Open post →
        </Link>
      </div>
    </section>
  );
}

function AccountPanel({ data, now }: { data: AccountOverview; now: number }) {
  const rv = data.recentViews;
  const f = rv?.follower ?? null;
  const nf = rv?.nonFollower ?? null;
  const total = (f ?? 0) + (nf ?? 0);
  const growth =
    data.followers.length >= 2 ? data.followers[data.followers.length - 1].count - data.followers[0].count : null;
  return (
    <section aria-labelledby="account-heading">
      <h2 id="account-heading" className="label">
        Account{data.username ? ` · @${data.username}` : ''}
      </h2>
      <div className="mt-3 flex items-end justify-between gap-4">
        <MetricCard
          label="Followers"
          icon="followers"
          value={data.latestFollowers}
          hint={growth === null ? undefined : `${growth >= 0 ? '+' : '−'}${formatCompact(Math.abs(growth))} over 30 days`}
        />
        <Sparkline points={data.followers} label="Follower count, last 30 days" />
      </div>

      <div className="mt-8 pt-5 border-t border-line">
        <div className="label">Account views by audience</div>
        {rv && total > 0 ? (
          <>
            <div
              className="mt-3 flex h-2 gap-0.5 overflow-hidden rounded-full"
              role="img"
              aria-label={`${formatExact(f)} from followers, ${formatExact(nf)} from non-followers`}
            >
              <span className="bg-series-follower" style={{ width: `${((f ?? 0) / total) * 100}%` }} />
              <span className="bg-series-nonfollower" style={{ width: `${((nf ?? 0) / total) * 100}%` }} />
            </div>
            <div className="mt-4 grid grid-cols-2 gap-6">
              <div className="border-l-[3px] border-series-follower pl-3">
                <MetricCard label="Followers" icon="followers" value={f} />
              </div>
              <div className="border-l-[3px] border-series-nonfollower pl-3">
                <MetricCard label="Non-followers" value={nf} />
              </div>
            </div>
            <p className="text-sm text-ink-2 mt-3" title={formatAbsolute(rv.windowSince)}>
              All content, as reported by Instagram · since {formatRelative(rv.windowSince, now)}
            </p>
          </>
        ) : (
          <p className="text-ink-2 mt-2">No follower split yet.</p>
        )}
      </div>
    </section>
  );
}

function HomePage() {
  const health = useHealth();
  const posts = usePosts();
  const overview = useAccountOverview();
  const simulate = useSimulatePost();
  const now = useNow();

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

  const newest = posts.data[0];

  return (
    <>
      <h1 className="sr-only">Home</h1>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 mb-6">
        <HealthStrip health={health.data} now={now} />
        <RefreshButton />
      </div>
      {newest ? (
        <div className="grid gap-10 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-14 items-start">
          <div>
            <LivePost post={newest} now={now} live={now - newest.postedAt < LIVE_WINDOW_MS} />
            {demoAction ? <div className="mt-4">{demoAction}</div> : null}
            {simulate.isError ? <p className="text-bad text-sm mt-2">{simulate.error.message}</p> : null}
          </div>
          {overview.data ? (
            <AccountPanel data={overview.data} now={now} />
          ) : overview.isError ? (
            <p className="text-ink-2 text-sm">Account overview unavailable: {overview.error.message}</p>
          ) : null}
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
