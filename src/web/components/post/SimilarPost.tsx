import { Link } from '@tanstack/react-router';
import type { SimilarPost } from '../../../shared/api-types';
import { formatRelative } from '../../format';
import { downsample } from '../../charts/downsample';
import { Thumb } from '../Thumb';

const W = 500;
const H = 70;
const MINUTES = 60;

function points(curve: number[], max: number): string {
  const pts = downsample(
    curve.map((v, t) => ({ t, v })),
    30,
  );
  return pts
    .map((p) => `${((p.t / MINUTES) * W).toFixed(1)},${(H - 4 - (p.v / max) * (H - 10)).toFixed(1)}`)
    .join(' ');
}

function CurveChart({ other, mine }: { other: number[]; mine: number[] }) {
  // One vertical scale for both curves, so the gap between them is real.
  const max = Math.max(1, ...other, ...mine);
  const end = mine.length - 1;
  const endY = H - 4 - ((mine[end] ?? 0) / max) * (H - 10);
  return (
    <div className="mt-3">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`This post so far (solid) against the similar post over its first hour (dashed), up to minute ${Math.max(0, end)}`}
        className="block w-full overflow-visible"
      >
        <polyline points={points(other, max)} fill="none" stroke="var(--color-ink-3)" strokeWidth="1.5" strokeDasharray="4 4" strokeLinejoin="round" strokeLinecap="round" />
        {mine.length > 1 ? (
          <polyline points={points(mine, max)} fill="none" stroke="var(--signal)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        ) : null}
        {end >= 0 ? <circle cx={(end / MINUTES) * W} cy={endY} r="3.5" fill="var(--signal)" /> : null}
      </svg>
      <div aria-hidden className="mt-1 flex justify-between text-label text-ink-3">
        <span>0 min</span>
        <span>60 min</span>
      </div>
    </div>
  );
}

export function SimilarPostPanel({ similar, mine }: { similar: SimilarPost | null; mine: number[] }) {
  return (
    <section aria-label="Most similar post" className="tile p-4 sm:p-5 min-w-0">
      <h2 className="text-base font-semibold">Most similar post</h2>
      {similar ? (
        <>
          <div className="mt-3 flex items-start gap-3">
            <Thumb url={similar.thumbnailUrl} type={similar.mediaProductType} size={48} />
            <div className="min-w-0 flex-1">
              <Link
                to="/posts/$id"
                params={{ id: similar.id }}
                className="flex items-center min-h-11 font-medium leading-snug text-ink underline-offset-2 hover:underline"
              >
                <span className="line-clamp-2 break-words">{similar.caption || 'No caption'}</span>
              </Link>
              <div className="text-sm text-ink-2">{formatRelative(similar.postedAt)}</div>
            </div>
            <div className="ml-auto shrink-0 text-right">
              <div className="num text-xl font-semibold leading-tight">{Math.round(similar.match * 100)}% match</div>
            </div>
          </div>
          <CurveChart other={similar.curve} mine={mine} />
        </>
      ) : (
        <p className="mt-3 text-sm text-ink-2">Not enough earlier posts to compare yet.</p>
      )}
    </section>
  );
}
