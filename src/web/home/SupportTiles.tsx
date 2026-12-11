import { Link } from '@tanstack/react-router';
import type { AccountOverview, GrowthResponse } from '../../shared/api-types';
import { homeAria, homeHint } from '../../shared/growthCopy';
import { clockTime } from '../charts/splitSource';
import { MetricCard } from '../components/MetricCard';
import { Skeleton } from '../components/Skeleton';
import { formatAbsolute, formatExact } from '../format';

const BASE = 'tile p-5';

export function FollowersTile({
  data,
  error,
  className = '',
}: {
  data: GrowthResponse | undefined;
  error: Error | null;
  className?: string;
}) {
  if (!data) {
    return (
      <div data-tile="support" data-followers-tile className={`${BASE} ${className}`.trim()}>
        {error ? (
          <p className="text-ink-2 text-sm">Followers unavailable: {error.message}</p>
        ) : (
          <Skeleton className="h-16 w-full" />
        )}
      </div>
    );
  }
  const { current, change7d, sinceStart } = data.homeSummary;
  const hint = homeHint(change7d, sinceStart);
  return (
    <div data-tile="support" data-followers-tile className={`${BASE} followers-tile is-link ${className}`.trim()}>
      <div className="flex items-center justify-between gap-4">
        <MetricCard label="Followers" icon="followers" value={current} hint={hint} />
        <span aria-hidden className="text-ink-3 text-xl leading-none shrink-0">
          ›
        </span>
      </div>
      <Link to="/growth" className="followers-link" aria-label={homeAria(current ?? 0, change7d, sinceStart)} />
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
          <p className="text-sm text-ink-2 mt-3" title={formatAbsolute(rv.asOf)}>
            Today (Pacific day) · as of {clockTime(rv.asOf)}
          </p>
        </>
      ) : (
        <p className="text-ink-2 mt-2">Waiting for today's first follower update</p>
      )}
    </div>
  );
}
