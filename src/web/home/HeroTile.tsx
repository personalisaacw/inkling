import { Link } from '@tanstack/react-router';
import type { PostDetail, PostSummary } from '../../shared/api-types';
import { postStatus } from '../charts/quality';
import { LiveRing } from '../components/LiveRing';
import { MetricCard } from '../components/MetricCard';
import { Skeleton } from '../components/Skeleton';
import { StatusBadge } from '../components/StatusBadge';
import { vtName } from '../motion';
import { formatAbsolute, formatRelative } from '../format';
import { FirstHourChart } from './FirstHourChart';
import { type FirstHourSeries, heroModel } from './heroModel';

const CHIP: Record<'up' | 'down', string> = {
  up: 'bg-signal-soft text-signal-text',
  down: 'bg-line text-ink-2',
};

/** Accessible name of the chart: names every series it draws, and says the follower split is an estimate. */
function chartLabel(chart: FirstHourSeries): string {
  const series = [
    chart.split ? 'non-followers (estimated), followers (estimated)' : 'all views',
    ...(chart.usual ? ['your usual'] : []),
  ];
  return `Views in the first hour, cumulative: ${series.join(', ')}`;
}

export function HeroTile({
  post,
  detail,
  detailError = false,
  now,
  className = '',
}: {
  post: PostSummary;
  detail: PostDetail | undefined;
  detailError?: boolean;
  now: number;
  className?: string;
}) {
  const model = heroModel(post, detail, now);
  return (
    <section aria-labelledby="latest-heading" data-shared className={`tile flex flex-col p-5 sm:p-8 ${className}`.trim()}>
      <div className="flex items-center gap-2">
        {model.live ? <LiveRing /> : null}
        <h2 id="latest-heading" className="label !text-ink-2">
          {model.heading}
        </h2>
      </div>
      <p
        className="mt-3 text-lg font-medium leading-snug line-clamp-2"
        style={{ viewTransitionName: vtName('tt', post.id) }}
        title={post.caption ?? undefined}
      >
        {post.caption || 'No caption'}
      </p>
      <p className="text-sm text-ink-2 mt-1 flex flex-wrap items-center gap-x-4 gap-y-1">
        <span title={formatAbsolute(post.postedAt)}>Posted {formatRelative(post.postedAt, now)}</span>
        {model.live ? null : <StatusBadge kind="health" value={postStatus(post, now)} />}
      </p>

      {model.waiting || post.latest === null ? (
        <p className="mt-6 text-ink-2">Waiting for first capture. The first numbers arrive within a minute.</p>
      ) : (
        <>
          <div className="mt-6 flex flex-wrap items-end gap-x-4 gap-y-2">
            <MetricCard label="Views" icon="views" value={post.latest.views} size="hero" transitionName={vtName('vv', post.id)} />
            {model.chip ? (
              <span
                className={`mb-2 inline-flex items-center rounded-pill px-3 py-1 text-sm font-semibold ${CHIP[model.chip.tone]}`}
              >
                {model.chip.text}
              </span>
            ) : null}
          </div>
          <div className="mt-6 flex min-h-0 flex-1 flex-col">
            {model.chart ? (
              <FirstHourChart series={model.chart} label={chartLabel(model.chart)} now={now} />
            ) : detailError ? (
              <p className="text-sm text-ink-2">Chart unavailable</p>
            ) : (
              <Skeleton className="h-40 w-full" />
            )}
          </div>
        </>
      )}

      <div className="mt-6 flex justify-end">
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
