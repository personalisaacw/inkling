import { useState } from 'react';

interface Props {
  url: string | null;
  type: string | null;
  size?: number;
  /** view-transition-name, so the thumbnail morphs into post detail. */
  transitionName?: string;
}

const TYPE_LABEL: Record<string, string> = { REELS: 'Reel', FEED: 'Post', STORY: 'Story' };

export function Thumb({ url, type, size = 48, transitionName }: Props) {
  const [failed, setFailed] = useState(false);
  const style = { width: size, height: size, ...(transitionName ? { viewTransitionName: transitionName } : {}) };
  if (url && !failed) {
    return <img src={url} alt="" onError={() => setFailed(true)} loading="lazy" style={style} className="rounded-control object-cover bg-line shrink-0" />;
  }
  return (
    <div
      aria-hidden
      style={style}
      className="rounded-control bg-line text-ink-2 grid place-items-center text-label font-medium uppercase tracking-wide shrink-0"
    >
      {TYPE_LABEL[type ?? ''] ?? 'Post'}
    </div>
  );
}
