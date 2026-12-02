import { Link, getRouteApi } from '@tanstack/react-router';
import { useEffect, useMemo, useState } from 'react';
import type { PostDetail } from '../../shared/api-types';
import { ApiError, useNow, usePost } from '../api';
import { visibleMinutes, gapReasonText, isWaiting, postStatus } from '../charts/quality';
import { BucketChart } from '../components/charts/BucketChart';
import { MinuteSplitChart } from '../components/charts/MinuteSplitChart';
import { TractionPanel, TractionStrip } from '../components/charts/TractionPanel';
import { EmptyState } from '../components/EmptyState';
import { MetricGrid } from '../components/post/MetricGrid';
import { SimilarPostPanel } from '../components/post/SimilarPost';
import { StatsBand } from '../components/post/StatsBand';
import { TopCommentsPanel } from '../components/post/TopComments';
import { ViewToggle } from '../components/post/ViewToggle';
import { RefreshButton } from '../components/RefreshButton';
import { QueryError } from '../components/QueryError';
import { StatusBadge } from '../components/StatusBadge';
import { Thumb } from '../components/Thumb';
import { viewsCurve } from '../../shared/compare';
import { formatAbsolute, formatRelative } from '../format';
import { metricViews, readRange, readViewMode, savePref, type Range, type ViewMode } from '../postView';

const MIN_MS = 60_000;
const route = getRouteApi('/posts/$id');

function BackLink() {
  return (
    <Link to="/posts" className="inline-flex items-center min-h-11 text-sm text-ink-2 hover:text-ink">
      ← Posts
    </Link>
  );
}

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function Header({
  post,
  now,
  asOf,
  toggle,
}: {
  post: PostDetail['post'];
  now: number;
  asOf: number;
  toggle?: React.ReactNode;
}) {
  return (
    <header className="flex items-start gap-4">
      <Thumb url={post.thumbnailUrl} type={post.mediaProductType} size={56} />
      <div className="min-w-0 flex-1">
        <h1 className="text-xl font-semibold leading-snug line-clamp-2" title={post.caption ?? undefined}>
          {post.caption || 'No caption'}
        </h1>
        <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-2">
          <span title={formatAbsolute(post.postedAt)}>{formatRelative(post.postedAt, asOf)}</span>
          <StatusBadge kind="health" value={postStatus(post, now)} />
          {post.permalink ? (
            <a href={post.permalink} target="_blank" rel="noreferrer" className="inline-flex items-center min-h-11 text-ink-2 underline underline-offset-2 hover:text-ink">
              Open on Instagram
            </a>
          ) : null}
        </div>
      </div>
      {toggle}
    </header>
  );
}

function Gaps({ gaps, now }: { gaps: PostDetail['gaps']; now: number }) {
  if (gaps.length === 0) {
    return (
      <p className="text-sm text-ink-2" data-testid="gaps-empty">
        No missed captures
      </p>
    );
  }
  return (
    <details open className="text-sm" data-testid="gaps-list">
      <summary className="cursor-pointer min-h-11 inline-flex items-center font-medium text-ink">
        {gaps.length} missed capture{gaps.length === 1 ? '' : 's'}
      </summary>
      <ul className="list-none m-0 p-0 border-t border-line">
        {gaps.map((g) => (
          <li key={`${g.expectedAt}-${g.reason}`} className="flex flex-wrap items-baseline gap-x-4 gap-y-0.5 py-2 border-b border-line">
            <span className="num text-ink sm:w-64 sm:shrink-0">
              {formatAbsolute(g.expectedAt)} <span className="text-ink-3">· {formatRelative(g.expectedAt, now)}</span>
            </span>
            <span className="text-ink-2 min-w-0">{gapReasonText(g.reason)}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}

interface ViewState {
  asOf: number;
  mode: ViewMode;
  range: Range;
  setMode: (m: ViewMode) => void;
  setRange: (r: Range) => void;
}

function Detail({ data, now, view }: { data: PostDetail; now: number; view: ViewState }) {
  const { post } = data;
  const ageMin = (now - post.postedAt) / MIN_MS;
  // Only changes when a new minute starts (and stops changing after the first hour), so the chart is not rebuilt every tick.
  const wholeMin = Math.min(Math.floor(ageMin), 60);
  const minutes = useMemo(() => visibleMinutes(data.minute, wholeMin), [data.minute, wholeMin]);
  const mine = useMemo(
    () => viewsCurve(data.points, post.postedAt, Math.min(60, Math.floor(data.compareAgeMin ?? wholeMin))),
    [data.points, post.postedAt, data.compareAgeMin, wholeMin],
  );
  if (isWaiting(post)) {
    return (
      <>
        <Header post={post} now={now} asOf={view.asOf} />
        <div className="mt-8">
          <EmptyState title="Waiting for first capture">
            The collector checks for new numbers every minute. This page fills in on its own once the first capture arrives.
          </EmptyState>
        </div>
      </>
    );
  }
  return (
    <>
      <Header post={post} now={now} asOf={view.asOf} toggle={<ViewToggle mode={view.mode} onChange={view.setMode} />} />
      {post.latest && view.mode === 'simple' ? (
        <StatsBand metrics={metricViews(post.latest, data.points, data.previous, 5)} />
      ) : null}
      {post.latest && view.mode === 'analytical' ? (
        <MetricGrid
          metrics={metricViews(post.latest, data.points, data.previous, view.range)}
          range={view.range}
          onRange={view.setRange}
        />
      ) : null}
      <TractionStrip traction={data.traction} />
      <div className="mt-6 grid gap-4 lg:gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <section aria-label="Follower vs non-follower" className="bg-surface border border-line rounded-panel p-4 sm:p-5 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-1.5">
            <h2 className="text-base font-semibold">Follower vs non-follower</h2>
            <ul className="list-none m-0 p-0 flex gap-x-5 text-sm text-ink-2">
              <li className="inline-flex items-center gap-2">
                <span aria-hidden className="size-2.5 rounded-full bg-series-nonfollower" /> Non-follower
              </li>
              <li className="inline-flex items-center gap-2">
                <span aria-hidden className="size-2.5 rounded-full bg-series-follower" /> Follower
              </li>
            </ul>
          </div>
          <div className="mt-3">
            <MinuteSplitChart rows={minutes} />
          </div>
        </section>
        <TractionPanel traction={data.traction} />
      </div>
      <div className="mt-4 lg:mt-6 grid gap-4 lg:gap-6 lg:grid-cols-2">
        <SimilarPostPanel similar={data.similar} mine={mine} />
        <TopCommentsPanel comments={data.comments} now={now} />
      </div>
      <div className="mt-4 lg:mt-6 grid gap-4 lg:gap-6 lg:grid-cols-2">
        <BucketChart
          title="Hours 1 to 12"
          subtitle="Views in 5-minute steps"
          buckets={data.fiveMin}
          emptyNote="Available after the first hour."
        />
        <BucketChart
          title="Hours 12 to 60"
          subtitle="Views per hour"
          buckets={data.hourly}
          emptyNote="Available after 12 hours."
        />
      </div>
      <section className="mt-6" aria-labelledby="gaps-heading">
        <h2 id="gaps-heading" className="label mb-1">
          Capture gaps
        </h2>
        <Gaps gaps={data.gaps} now={now} />
      </section>
    </>
  );
}

export default function PostPage() {
  const { id } = route.useParams();
  const detail = usePost(id);
  const now = useNow();
  const [mode, setModeState] = useState<ViewMode>(() => readViewMode(storage()));
  const [range, setRangeState] = useState<Range>(() => readRange(storage()));
  // The header time is fixed at the moment the data loaded or the view changed; it does not tick.
  const [asOf, setAsOf] = useState(() => Date.now());
  useEffect(() => {
    setAsOf(Date.now());
  }, [detail.dataUpdatedAt, mode]);
  const setMode = (m: ViewMode) => {
    setModeState(m);
    savePref(storage(), 'gd.post.view', m);
  };
  const setRange = (r: Range) => {
    setRangeState(r);
    savePref(storage(), 'gd.post.range', String(r));
  };
  let body;
  if (detail.isError && !detail.data) {
    const notFound = detail.error instanceof ApiError && detail.error.status === 404;
    body = notFound ? (
      <EmptyState
        title="Post not found"
        action={
          <Link to="/posts" className="inline-flex items-center min-h-11 font-medium text-accent underline underline-offset-2">
            Back to Posts
          </Link>
        }
      >
        This post doesn't exist or was removed.
      </EmptyState>
    ) : (
      <QueryError error={detail.error} onRetry={() => detail.refetch()} retrying={detail.isFetching} />
    );
  } else if (!detail.data) {
    body = <p className="text-ink-2">Loading post…</p>;
  } else {
    body = <Detail data={detail.data} now={now} view={{ asOf, mode, range, setMode, setRange }} />;
  }
  return (
    <section>
      <div className="flex items-center justify-between gap-3">
        <BackLink />
        <RefreshButton className="justify-end" />
      </div>
      <div className="mt-2">{body}</div>
    </section>
  );
}
