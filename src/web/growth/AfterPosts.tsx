import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import type { Moment, PostRef } from '../../shared/growth';
import { formatExact } from '../format';
import { biggestNote, momentText, NO_JUMPS } from '../../shared/growthCopy';

function PostThumb({ url }: { url: string | null }) {
  const [failed, setFailed] = useState(false);
  const cls = 'w-[30px] h-[38px] rounded-[6px] shrink-0 bg-line';
  if (url && !failed) return <img src={url} alt="" loading="lazy" onError={() => setFailed(true)} className={`${cls} object-cover`} />;
  return <span aria-hidden className={cls} />;
}

const Chevron = () => (
  <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="ml-auto shrink-0 text-ink-3">
    <path d="M6 3.5 10.5 8 6 12.5" />
  </svg>
);

/** Up to three rows: what followed each of your posts. The whole row opens the post. */
export function AfterPosts({ moments, posts, period, tz }: { moments: Moment[]; posts: PostRef[]; period: string; tz: string }) {
  return (
    <section className="tile p-4" aria-labelledby="after-heading">
      <h2 id="after-heading" className="label !text-ink-2 mb-1">After your posts</h2>
      {moments.length === 0 ? (
        <p className="m-0 py-2 text-sm text-ink-2">{NO_JUMPS(period)}</p>
      ) : (
        <ul className="list-none m-0 p-0">
          {moments.map((m, i) => (
            <li key={m.postIds[0]} className="border-t border-line first:border-t-0">
              <Link to="/posts/$id" params={{ id: m.postIds[0] }} className="is-link flex items-center gap-2.5 min-h-11 py-2 text-ink no-underline">
                <PostThumb url={posts.find((p) => p.id === m.postIds[0])?.thumbnailUrl ?? null} />
                <span className="text-[13px] leading-[1.4]">
                  <b className="num font-bold">+{formatExact(m.change)}</b> {momentText(m, posts, tz)}
                  {i === 0 && moments.length >= 2 ? <span className="block text-ink-3 text-xs">{biggestNote(period)}</span> : null}
                </span>
                <Chevron />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
