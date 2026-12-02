import type { PostDetail } from '../../../shared/api-types';
import { formatRelative } from '../../format';

function Heart() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" aria-hidden="true" className="inline-block mr-1 -mt-px">
      <path d="M6 10.2S1.5 7.6 1.5 4.6A2.3 2.3 0 0 1 6 3.7a2.3 2.3 0 0 1 4.5.9c0 3-4.5 5.6-4.5 5.6z" />
    </svg>
  );
}

export function TopCommentsPanel({ comments, now }: { comments: PostDetail['comments']; now: number }) {
  const items = comments.items.slice(0, 3);
  return (
    <section aria-label="Top comments" className="bg-surface border border-line rounded-panel p-4 sm:p-5 min-w-0">
      <h2 className="text-base font-semibold">Top comments</h2>
      {items.length > 0 ? (
        <ul className="list-none m-0 mt-2 p-0">
          {items.map((c, i) => (
            <li key={`${c.at}-${i}`} className="flex items-baseline gap-3 py-2.5 border-b border-line last:border-b-0 last:pb-0.5">
              <div className="min-w-0 flex-1">
                <div className="text-sm">
                  {c.username ? <span className="font-medium text-ink">{c.username} </span> : null}
                  <span className="text-xs text-ink-3">
                    {c.username ? '· ' : ''}
                    {formatRelative(c.at, now)}
                  </span>
                </div>
                <div className="text-[0.9375rem] leading-snug text-ink line-clamp-3 break-words">{c.text}</div>
              </div>
              <span className="num shrink-0 whitespace-nowrap text-sm text-ink-2">
                <Heart />
                {c.likeCount}
                <span className="sr-only"> likes</span>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-sm text-ink-2">
          {comments.error === 'permission'
            ? 'Comments need one more Instagram permission. See docs/SETUP.md.'
            : comments.error === 'other'
              ? "Couldn't load comments. It will retry on the next check."
              : 'No comments yet.'}
        </p>
      )}
    </section>
  );
}
