import { useEffect, useState } from 'react';
import { Link } from '@tanstack/react-router';
import type { PostDetail, PostSummary } from '../../shared/api-types';
import { postStatus } from '../charts/quality';
import { LiveRing } from '../components/LiveRing';
import { MetricCard } from '../components/MetricCard';
import { Thumb } from '../components/Thumb';
import { Skeleton } from '../components/Skeleton';
import { StatusBadge } from '../components/StatusBadge';
import { vtName } from '../motion';
import { formatAge } from '../charts/readout';
import { formatAbsolute, formatExact, formatRelative } from '../format';
import { type HeroChart, heroModel } from './heroModel';

type ViewsChartComponent = typeof import('../components/charts/ViewsChart').ViewsChart;
let loadedChart: ViewsChartComponent | undefined;
/**
 * The charting library is its own chunk, kept out of the entry. The import starts as soon as this module loads (app
 * start, in parallel with the API calls) and not when the chart first renders, so there is no Suspense fallback delay.
 */
const chartReady = import('../components/charts/ViewsChart').then((m) => (loadedChart = m.ViewsChart));
chartReady.catch(() => {});

function useViewsChart(): { Chart: ViewsChartComponent | undefined; failed: boolean } {
  const [Chart, setChart] = useState<ViewsChartComponent | undefined>(() => loadedChart);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (Chart) return;
    chartReady.then((c) => setChart(() => c), () => setFailed(true));
  }, [Chart]);
  return { Chart, failed };
}

const CHIP: Record<'up' | 'down', string> = {
  up: 'bg-signal-soft text-signal-text',
  down: 'bg-line text-ink-2',
};

/** Accessible name of the chart, same wording as the post page. */
function chartLabel(chart: HeroChart): string {
  const last = chart.caps[chart.caps.length - 1];
  return last ? `Views over time. ${formatExact(last.views)} views at ${formatAge(last.ageMin)}.` : 'Views over time. No captures yet.';
}

export function HeroTile({
  post,
  detail,
  detailError = false,
  now,
  className = '',
  headingId = 'latest-heading',
  latest = true,
}: {
  post: PostSummary;
  detail: PostDetail | undefined;
  detailError?: boolean;
  now: number;
  className?: string;
  headingId?: string;
  latest?: boolean;
}) {
  const { Chart, failed: chartFailed } = useViewsChart();
  const model = heroModel(post, detail, now, { latest });
  return (
    <section aria-labelledby={`${headingId} ${headingId}-caption`} data-shared className={`tile flex flex-col p-5 sm:p-8 ${className}`.trim()}>
      <div className="flex items-center gap-2">
        {model.live ? <LiveRing /> : null}
        <h2 id={headingId} className="label !text-ink-2">
          {model.heading}
        </h2>
      </div>
      <div className="mt-3 flex items-start gap-3">
        <Thumb url={post.thumbnailUrl} type={post.mediaProductType} size={56} transitionName={vtName('th', post.id)} />
        <div className="min-w-0">
          <p
            id={`${headingId}-caption`}
            className="text-lg font-medium leading-snug line-clamp-2"
            style={{ viewTransitionName: vtName('tt', post.id) }}
            title={post.caption ?? undefined}
          >
            {post.caption || 'No caption'}
          </p>
          <p className="text-sm text-ink-2 mt-1 flex flex-wrap items-center gap-x-4 gap-y-1">
            <span title={formatAbsolute(post.postedAt)}>Posted {formatRelative(post.postedAt, now)}</span>
            {model.live || !latest ? null : <StatusBadge kind="health" value={postStatus(post, now)} />}
          </p>
        </div>
      </div>

      {model.waiting || post.latest === null ? (
        <p className="mt-6 text-ink-2">Waiting for first capture. The first numbers arrive within a minute.</p>
      ) : (
        <>
          <div className="mt-6 flex flex-wrap items-end gap-x-4 gap-y-2">
            <MetricCard label="Views" icon="views" value={post.latest.views} size="hero" transitionName={vtName('vv', post.id)} />
            {model.chip ? (
              <span
                className={`mb-2 inline-flex items-center rounded-pill px-3 py-1 text-sm font-semibold ${CHIP[model.chip.tone]}`}
                data-showcase="usual-badge"
              >
                {model.chip.text}
              </span>
            ) : null}
          </div>
          <div className="mt-6 flex min-h-0 flex-1 flex-col">
            {model.chart ? (
              Chart ? (
                <Chart compact view="all" {...model.chart} label={chartLabel(model.chart)} />
              ) : chartFailed ? (
                <p className="text-sm text-ink-2">Chart unavailable</p>
              ) : (
                <Skeleton className="h-40 w-full" />
              )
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
          aria-describedby={`${headingId}-caption`}
          className="inline-flex items-center min-h-11 text-sm font-semibold text-signal-text"
        >
          Open post →
        </Link>
      </div>
    </section>
  );
}
