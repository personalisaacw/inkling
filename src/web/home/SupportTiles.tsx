import type { AccountOverview, HealthResponse, PostDetail, PostSummary } from '../../shared/api-types';
import { MetricCard } from '../components/MetricCard';
import { Skeleton } from '../components/Skeleton';
import { Sparkline } from '../components/Sparkline';
import { StatusBadge } from '../components/StatusBadge';
import { formatAbsolute, formatCompact, formatExact, formatPercent, formatRelative } from '../format';

const BASE = 'tile p-5';

export function NonFollowerTile({ detail, className = '' }: { detail: PostDetail | undefined; className?: string }) {
  return (
    <div data-tile="support" className={`${BASE} ${className}`.trim()}>
      <MetricCard
        label="Non-followers"
        icon="reach"
        value={detail ? formatPercent(detail.traction.nonFollowerShare) : '–'}
        hint="Estimated share of this post's views"
      />
    </div>
  );
}

export function CaptureTile({
  post,
  health,
  now,
  className = '',
}: {
  post: PostSummary;
  health: HealthResponse | undefined;
  now: number;
  className?: string;
}) {
  return (
    <div data-tile="support" className={`${BASE} ${className}`.trim()}>
      <MetricCard
        label="Capture"
        icon="health"
        value={post.gapCount === 0 ? 'No gaps' : `${post.gapCount} gap${post.gapCount === 1 ? '' : 's'}`}
        size="sm"
        hint={
          health?.lastTickAt ? (
            <span title={formatAbsolute(health.lastTickAt)}>Last capture {formatRelative(health.lastTickAt, now)}</span>
          ) : (
            'No capture yet'
          )
        }
      />
      {post.gapCount > 0 ? (
        <div className="mt-2">
          <StatusBadge kind="quality" value="gap" label="Check the post for details" />
        </div>
      ) : null}
    </div>
  );
}

export function FollowersTile({
  data,
  error,
  className = '',
}: {
  data: AccountOverview | undefined;
  error: Error | null;
  className?: string;
}) {
  if (!data) {
    return (
      <div data-tile="support" className={`${BASE} ${className}`.trim()}>
        {error ? (
          <p className="text-ink-2 text-sm">Account overview unavailable: {error.message}</p>
        ) : (
          <Skeleton className="h-24 w-full" />
        )}
      </div>
    );
  }
  const growth =
    data.followers.length >= 2 ? data.followers[data.followers.length - 1].count - data.followers[0].count : null;
  return (
    <div data-tile="support" className={`${BASE} ${className}`.trim()}>
      <div className="label !text-ink-2 mb-1">Account{data.username ? ` · @${data.username}` : ''}</div>
      <div className="flex items-end justify-between gap-4">
        <MetricCard
          label="Followers"
          icon="followers"
          value={data.latestFollowers}
          hint={growth === null ? undefined : `${growth >= 0 ? '+' : '−'}${formatCompact(Math.abs(growth))} over 30 days`}
        />
        <Sparkline points={data.followers} label="Follower count, last 30 days" width={120} />
      </div>
    </div>
  );
}

export function AudienceTile({
  data,
  now,
  className = '',
}: {
  data: AccountOverview | undefined;
  now: number;
  className?: string;
}) {
  const rv = data?.recentViews;
  const f = rv?.follower ?? null;
  const nf = rv?.nonFollower ?? null;
  const total = (f ?? 0) + (nf ?? 0);
  return (
    <div data-tile="support" className={`${BASE} ${className}`.trim()}>
      <div className="label">Account views by audience</div>
      {!data ? (
        <Skeleton className="mt-3 h-20 w-full" />
      ) : rv && total > 0 ? (
        <>
          <div
            className="mt-3 flex h-2 gap-0.5 overflow-hidden rounded-pill"
            role="img"
            aria-label={`${formatExact(f)} from followers, ${formatExact(nf)} from non-followers`}
          >
            <span className="bg-series-follower" style={{ width: `${((f ?? 0) / total) * 100}%` }} />
            <span className="bg-series-nonfollower" style={{ width: `${((nf ?? 0) / total) * 100}%` }} />
          </div>
          <div className="mt-4 grid grid-cols-2 gap-4">
            <div className="border-l-[3px] border-series-follower pl-3 min-w-0">
              <MetricCard label="Followers" icon="followers" value={f} />
            </div>
            <div className="border-l-[3px] border-series-nonfollower pl-3 min-w-0">
              <MetricCard label="Non-followers" icon="reach" value={nf} />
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
  );
}
