import { Link, createRoute } from '@tanstack/react-router';
import type { PostSummary } from '../../shared/api-types';
import { useNow, usePost, usePosts } from '../api';
import { EmptyState } from '../components/EmptyState';
import { QueryError } from '../components/QueryError';
import { StatusBadge } from '../components/StatusBadge';
import { Thumb } from '../components/Thumb';
import { formatAbsolute, formatCompact, formatExact, formatRelative } from '../format';
import { rootRoute } from './root';

function Num({ value }: { value: number | null | undefined }) {
  return (
    <span className="num" title={formatExact(value)}>
      {formatCompact(value)}
    </span>
  );
}

function Row({ p, now }: { p: PostSummary; now: number }) {
  const status = p.status === 'complete' ? 'complete' : 'tracking';
  return (
    <li className="border-b border-line">
      <Link
        to="/posts/$id"
        params={{ id: p.id }}
        className="grid grid-cols-[48px_minmax(0,1fr)_auto] sm:grid-cols-[48px_minmax(0,1fr)_5.5rem_5.5rem_8rem_5rem] items-center gap-x-3 sm:gap-x-5 gap-y-1 py-3 text-ink no-underline hover:bg-surface"
      >
        <Thumb url={p.thumbnailUrl} type={p.mediaProductType} />
        <div className="min-w-0">
          <div className="truncate font-medium">{p.caption || 'No caption'}</div>
          <div className="text-sm text-ink-2" title={formatAbsolute(p.postedAt)}>
            {formatRelative(p.postedAt, now)}
          </div>
        </div>
        {/* Mobile: views + status stacked at the right. */}
        <div className="sm:hidden text-right">
          <div className="font-semibold"><Num value={p.latest?.views} /></div>
          <div className="text-xs text-ink-3">views</div>
        </div>
        <div className="hidden sm:block text-right"><Num value={p.latest?.views} /></div>
        <div className="hidden sm:block text-right"><Num value={p.latest?.reach} /></div>
        <div className="hidden sm:block"><StatusBadge kind="health" value={status} /></div>
        <div className="hidden sm:block text-right text-sm num">
          {p.gapCount === 0 ? <span className="text-ink-3">No gaps</span> : <StatusBadge kind="quality" value="gap" label={`${p.gapCount} gap${p.gapCount === 1 ? '' : 's'}`} />}
        </div>
        {/* Mobile secondary line spans the text column. */}
        <div className="sm:hidden col-start-2 col-span-2 flex items-center gap-3 text-sm text-ink-2">
          <span>Reach <Num value={p.latest?.reach} /></span>
          <StatusBadge kind="health" value={status} />
          {p.gapCount > 0 ? <StatusBadge kind="quality" value="gap" label={`${p.gapCount} gap${p.gapCount === 1 ? '' : 's'}`} /> : null}
        </div>
      </Link>
    </li>
  );
}

function PostsPage() {
  const posts = usePosts();
  const now = useNow();
  if (posts.isError && !posts.data) {
    return <QueryError error={posts.error} onRetry={() => posts.refetch()} retrying={posts.isFetching} />;
  }
  if (!posts.data) return <p className="text-ink-2">Loading posts…</p>;
  if (posts.data.length === 0) {
    return (
      <EmptyState title="No posts yet">
        Posts appear here automatically within a minute of publishing. Nothing to do on your side.
      </EmptyState>
    );
  }
  return (
    <section>
      <h1 className="text-xl font-semibold mb-4">Posts</h1>
      <div
        aria-hidden
        className="hidden sm:grid grid-cols-[48px_minmax(0,1fr)_5.5rem_5.5rem_8rem_5rem] gap-x-5 pb-2 border-b border-line label"
      >
        <span />
        <span>Post</span>
        <span className="text-right">Views</span>
        <span className="text-right">Reach</span>
        <span>Status</span>
        <span className="text-right">Gaps</span>
      </div>
      <ul className="list-none m-0 p-0">
        {posts.data.map((p) => (
          <Row key={p.id} p={p} now={now} />
        ))}
      </ul>
    </section>
  );
}

export const postsRoute = createRoute({ getParentRoute: () => rootRoute, path: '/posts', component: PostsPage });

function PostPlaceholder() {
  const { id } = postRoute.useParams();
  const detail = usePost(id);
  return (
    <section className="max-w-2xl">
      <Link to="/posts" className="text-sm text-ink-2">← Posts</Link>
      {detail.isError ? (
        <div className="mt-4"><QueryError error={detail.error} onRetry={() => detail.refetch()} retrying={detail.isFetching} /></div>
      ) : (
        <h1 className="text-xl font-semibold mt-3">{detail.data?.post.caption ?? 'Loading…'}</h1>
      )}
    </section>
  );
}

export const postRoute = createRoute({ getParentRoute: () => rootRoute, path: '/posts/$id', component: PostPlaceholder });
