import { useEffect, useRef, useState } from 'react';
import type { GrowthResponse } from '../../shared/api-types';
import type { GrowthRange } from '../../shared/growth';
import { defaultRange, isGettingStarted } from '../../shared/growth';
import { chartAria, FOLLOWERS_NOW, gettingStarted, headline, HOW_WE_KNOW, noChangeYet, periodPhrase, POSTS_LEGEND, REBUILT_LEGEND } from '../../shared/growthCopy';
import { useGrowth } from '../api';
import { EmptyState } from '../components/EmptyState';
import { GrowthChart } from '../components/charts/GrowthChart';
import { QueryError } from '../components/QueryError';
import { SegmentedControl } from '../components/SegmentedControl';
import { Skeleton } from '../components/Skeleton';
import { Tooltip } from '../components/Tooltip';
import { formatCompact, formatExact } from '../format';
import { armStagger } from '../motion';
import { AfterPosts } from './AfterPosts';
import { GrowthHeader } from './GrowthHeader';
import { GrowthSheet } from './GrowthSheet';
import { initialRange } from './initialRange';
import { queryClient } from '../queryClient';

const KEY = 'gd-growth-range';
const LABELS: Record<GrowthRange, string> = { week: 'Week', month: 'Month', '3months': '3 months', all: 'All' };
const ORDER: GrowthRange[] = ['week', 'month', '3months', 'all'];

function readStored(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

const Title = () => <h1 className="m-0 mb-3 px-1 text-[1.25rem] font-[650] tracking-[-0.01em]">Growth</h1>;

function GrowthSkeleton() {
  return (
    <div role="status" className="max-w-[40rem] mx-auto">
      <span className="sr-only">Loading</span>
      <Title />
      <div className="grid gap-4">
        <div className="px-1 grid gap-2">
          <Skeleton className="h-7 w-3/4" />
          <Skeleton className="h-5 w-40 rounded-pill" />
        </div>
        <Skeleton className="h-11 w-[260px] max-w-full justify-self-start" />
        <Skeleton className="h-[280px] w-full" />
        <Skeleton className="h-32 w-full" />
      </div>
    </div>
  );
}

function HowWeKnow({ onMore }: { onMore: () => void }) {
  return (
    <p className="m-0 px-1 text-xs leading-[1.45] text-ink-3">
      {HOW_WE_KNOW}{' '}
      <button type="button" onClick={onMore} className="inline-flex items-center justify-center min-h-11 min-w-11 -my-3 px-1 text-signal-text font-medium text-xs">
        More
      </button>
    </p>
  );
}

export function GrowthPage() {
  const [range, setRange] = useState<GrowthRange>(() => initialRange(readStored(), queryClient.getQueryData<GrowthResponse>(['growth', 'week'])?.enabledRanges));
  const [sheet, setSheet] = useState(false);
  const q = useGrowth(range);
  const data = q.data;

  // After the first response, re-clamp the remembered choice to the ranges history covers (and keep it clamped).
  const clamped = useRef(false);
  const enabledKey = data?.enabledRanges.join(',');
  useEffect(() => {
    if (!data) return;
    if (!clamped.current || !data.enabledRanges.includes(range)) setRange(defaultRange(data.enabledRanges, readStored()));
    clamped.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabledKey]);

  const choose = (r: GrowthRange) => {
    setRange(r);
    try {
      localStorage.setItem(KEY, r);
    } catch {
      /* private mode: the choice just isn't remembered */
    }
  };

  if (q.isError && !data) return <QueryError error={q.error} onRetry={() => void q.refetch()} retrying={q.isFetching} />;
  if (!data) return <GrowthSkeleton />;
  if (data.firstPointAt === null || data.current === null) {
    return (
      <div className="max-w-[40rem] mx-auto">
        <Title />
        <EmptyState title="No data yet">Your follower count appears here once Inkling is connected to your account.</EmptyState>
      </div>
    );
  }

  const { now, tz } = data;
  if (isGettingStarted(data.firstPointAt, now)) {
    const g = gettingStarted(data.current, data.firstPointAt, now, tz);
    return (
      <div className="max-w-[40rem] mx-auto grid gap-4">
        <div>
          <Title />
          <div className="px-1">
            <p className="m-0 text-[1.25rem] leading-[1.3] font-[650] tracking-[-0.015em]">{g.title}</p>
            <p className="m-0 mt-2 text-sm leading-[1.45] text-ink-2">{g.body}</p>
          </div>
        </div>
        <HowWeKnow onMore={() => setSheet(true)} />
        <GrowthSheet open={sheet} onClose={() => setSheet(false)} days={data.days} hasRebuilt={data.hasRebuilt} firstRecordedAt={data.firstRecordedAt} tz={tz} />
      </div>
    );
  }

  const period = periodPhrase(data.range, data.rangeStartAt ?? data.firstPointAt, data.firstPointAt, now, tz);
  const first = data.points[0];
  const last = data.points[data.points.length - 1];
  const drawn = data.points.length >= 2;
  const rebuiltShown = data.points.some((p) => p.rebuilt);
  const currentPosts = data.posts.filter((p) => first && p.postedAt >= first.t).length;
  const label = drawn ? chartAria(data.range, period, first.followers, last.followers, currentPosts) : '';
  const count = (
    <Tooltip content={formatExact(data.current)} focusable={false}>
      <span className="metric text-metric text-ink">{formatCompact(data.current)}</span>
    </Tooltip>
  );

  return (
    <div className="max-w-[40rem] mx-auto">
      <div ref={armStagger} className="stagger grid gap-4">
        <div>
          <Title />
          <GrowthHeader sentence={data.change === null ? noChangeYet(period) : headline(data.change, period)} comparison={data.comparison} range={data.range} />
        </div>
        <SegmentedControl
          label="Time range"
          className="justify-self-start"
          value={range}
          onChange={choose}
          options={ORDER.map((r) => ({ value: r, label: LABELS[r], disabled: !data.enabledRanges.includes(r) }))}
        />
        <section className="tile p-4" aria-label="Followers over time" aria-busy={q.isPlaceholderData}>
          {drawn ? (
            <GrowthChart
              key={data.range}
              points={data.points}
              posts={data.posts}
              range={data.range}
              tz={tz}
              label={label}
              count={count}
            />
          ) : (
            <div className="flex items-baseline gap-x-2.5">
              {count}
              <span className="text-sm text-ink-3">{FOLLOWERS_NOW}</span>
            </div>
          )}
          {drawn && (data.hasRebuilt && rebuiltShown || currentPosts > 0) ? (
            <p className="m-0 mt-2 flex flex-wrap gap-x-4 text-xs text-ink-3">
              {currentPosts > 0 ? <span data-legend="posts">{POSTS_LEGEND}</span> : null}
              {data.hasRebuilt && rebuiltShown ? <span data-legend="rebuilt">{REBUILT_LEGEND}</span> : null}
            </p>
          ) : null}
        </section>
        <AfterPosts moments={data.moments} posts={data.posts} period={period} tz={tz} />
        <HowWeKnow onMore={() => setSheet(true)} />
      </div>
      <GrowthSheet open={sheet} onClose={() => setSheet(false)} days={data.days} hasRebuilt={data.hasRebuilt} firstRecordedAt={data.firstRecordedAt} tz={tz} />
    </div>
  );
}
