import type { PostSummary } from '../../shared/api-types';
import { usePost } from '../api';
import { HeroTile } from './HeroTile';

function TrackedCard({ post, now, first }: { post: PostSummary; now: number; first: boolean }) {
  const detail = usePost(post.id);
  return (
    <HeroTile
      post={post}
      detail={detail.data}
      detailError={detail.isError}
      now={now}
      headingId={first ? 'latest-heading' : `post-heading-${post.id}`}
      latest={first}
    />
  );
}

/** One hero card per tracked post, newest first. Each card fetches its own detail. */
export function TrackingPosts({ posts, now }: { posts: PostSummary[]; now: number }) {
  return (
    <div className="stagger-panel flex flex-col gap-4 lg:gap-5 lg:col-span-8">
      {posts.map((post, i) => (
        <TrackedCard key={post.id} post={post} now={now} first={i === 0} />
      ))}
    </div>
  );
}
