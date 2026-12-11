import { Link, createRoute } from '@tanstack/react-router';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { PostSummary } from '../../shared/api-types';
import { useNow, usePosts } from '../api';
import { armStagger, clearMorphRow, nameRowForMorph, rowIsNamed, rowIsRendered, vtName } from '../motion';
import { EmptyState } from '../components/EmptyState';
import { RefreshButton } from '../components/RefreshButton';
import { QueryError } from '../components/QueryError';
import { PostsSkeleton } from '../components/Skeleton';
import { postStatus } from '../charts/quality';
import { StatusBadge } from '../components/StatusBadge';
import { Thumb } from '../components/Thumb';
import { Tooltip } from '../components/Tooltip';
import { finalUsualRatios, formatUsual } from '../../shared/usual';
import { formatAbsolute, formatCompact, formatExact, formatRelative } from '../format';
import { useSpotlight } from '../surface/useSpotlight';
import { rootRoute } from './root';

function Num({ value }: { value: number | null | undefined }) {
  return (
    <Tooltip content={formatExact(value)} focusable={false}>
      <span className="num">{formatCompact(value)}</span>
    </Tooltip>
  );
}

const VS_USUAL_HINT =
  'Final views compared with the average of the 15 posts before it. Shown once a post is 2 days old.';
const COLS = 'sm:grid-cols-[48px_minmax(0,1fr)_5rem_5rem_5rem_7rem_4.5rem]';

/** The figure alone sits in [data-vs-usual]; the hidden label gives link readers its meaning. */
function VsUsual({ ratio, visibleLabel = false }: { ratio: number | null; visibleLabel?: boolean }) {
  const u = ratio === null ? null : formatUsual(ratio);
  const tone = u === null ? 'text-ink-3' : u.atOrAbove ? 'text-signal-text' : 'text-ink-2';
  return (
    <Tooltip content={VS_USUAL_HINT} focusable={false}>
      <span className="num">
        <span data-vs-usual className={tone}>
          {u === null ? '–' : u.text}
        </span>
        {visibleLabel ? <span aria-hidden="true" className="text-ink-3"> vs usual</span> : null}
        <span className="sr-only"> vs usual{ratio === null ? ', not available yet' : ''}</span>
      </span>
    </Tooltip>
  );
}

function Row({ p, now, ratio, i }: { p: PostSummary; now: number; ratio: number | null; i: number }) {
  const status = postStatus(p, now);
  const named = rowIsNamed(i, p.id);
  const vt = (kind: 'th' | 'tt' | 'vv') => ({ 'data-vt': vtName(kind, p.id), style: named ? { viewTransitionName: vtName(kind, p.id) } : undefined });
  return (
    <li className="border-b border-line last:border-b-0" style={{ '--i': Math.min(i, 8) } as CSSProperties}>
      <Link
        to="/posts/$id"
        params={{ id: p.id }}
        onClickCapture={(e) => nameRowForMorph(e.currentTarget.closest('li') ?? e.currentTarget, p.id)}
        className={`is-link grid grid-cols-[48px_minmax(0,1fr)_auto] ${COLS} items-center gap-x-3 sm:gap-x-4 gap-y-1 px-4 py-3 text-ink no-underline`}
      >
        <Thumb url={p.thumbnailUrl} type={p.mediaProductType} transitionName={vtName('th', p.id)} transitionNamed={named} />
        <div className="min-w-0">
          <div className="truncate font-medium" {...vt('tt')}>{p.caption || 'No caption'}</div>
          <div className="text-sm text-ink-2" title={formatAbsolute(p.postedAt)}>
            {formatRelative(p.postedAt, now)}
          </div>
        </div>
        {/* Mobile: views + status stacked at the right. */}
        <div className="sm:hidden text-right">
          <div className="font-semibold" {...vt('vv')}><Num value={p.latest?.views} /></div>
          <div className="text-xs text-ink-3">views</div>
        </div>
        <div className="hidden sm:block text-right" {...vt('vv')}><Num value={p.latest?.views} /></div>
        <div className="hidden sm:block text-right"><Num value={p.latest?.reach} /></div>
        <div className="hidden sm:block text-right text-sm"><VsUsual ratio={ratio} /></div>
        <div className="hidden sm:block"><StatusBadge kind="health" value={status} /></div>
        <div className="hidden sm:block text-right text-sm num">
          {p.gapCount === 0 ? <span className="text-ink-3">No gaps</span> : <StatusBadge kind="quality" value="gap" label={`${p.gapCount} gap${p.gapCount === 1 ? '' : 's'}`} />}
        </div>
        {/* Mobile secondary line spans the text column. */}
        <div className="sm:hidden col-start-2 col-span-2 flex items-center gap-3 text-sm text-ink-2">
          <span>Reach <Num value={p.latest?.reach} /></span>
          <span className="text-xs"><VsUsual ratio={ratio} visibleLabel /></span>
          <StatusBadge kind="health" value={status} />
          {p.gapCount > 0 ? <StatusBadge kind="quality" value="gap" label={`${p.gapCount} gap${p.gapCount === 1 ? '' : 's'}`} /> : null}
        </div>
      </Link>
    </li>
  );
}

function PostsPage() {
  const rootRef = useRef<HTMLElement>(null);
  useSpotlight(rootRef);
  const posts = usePosts();
  // The rest of the rows follow one frame after the list first has data (not after the page mounts: with no cached
  // list the data can arrive later, and its first commit must still be the short one).
  const [all, setAll] = useState(false);
  const hasData = Boolean(posts.data);
  useEffect(() => {
    if (!hasData) return;
    const id = requestAnimationFrame(() => setAll(true));
    return () => cancelAnimationFrame(id);
  }, [hasData]);
  // Runs after the commit that renders every row (that commit still names the row), so a morph in flight is untouched.
  useEffect(() => {
    if (all) clearMorphRow();
  }, [all]);
  const now = useNow();
  if (posts.isError && !posts.data) {
    return <QueryError error={posts.error} onRetry={() => posts.refetch()} retrying={posts.isFetching} />;
  }
  if (!posts.data) return <PostsSkeleton />;
  if (posts.data.length === 0) {
    return (
      <EmptyState title="No posts yet">
        Posts appear here automatically within a minute of publishing. Nothing to do on your side.
      </EmptyState>
    );
  }
  const ratios = finalUsualRatios(posts.data, now);
  return (
    <section ref={rootRef}>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 mb-4">
        <h1 className="text-xl font-semibold">Posts</h1>
        <RefreshButton />
      </div>
      <div className="tile overflow-hidden">
        <div
          aria-hidden
          className={`hidden sm:grid ${COLS} gap-x-4 px-4 py-2 border-b border-line label`}
        >
          <span />
          <span>Post</span>
          <span className="text-right">Views</span>
          <span className="text-right">Reach</span>
          <span className="text-right">vs usual</span>
          <span>Status</span>
          <span className="text-right">Gaps</span>
        </div>
        <ul ref={armStagger} className="stagger list-none m-0 p-0">
          {posts.data.map((p, i) =>
            rowIsRendered(i, p.id, all) ? <Row key={p.id} p={p} now={now} ratio={ratios[i]} i={i} /> : null,
          )}
        </ul>
      </div>
      <p id="vs-usual-note" className="mt-3 text-sm text-ink-2">
        <span className="font-medium">vs usual:</span> {VS_USUAL_HINT}
      </p>
    </section>
  );
}

export const postsRoute = createRoute({ getParentRoute: () => rootRoute, path: '/posts', component: PostsPage });
