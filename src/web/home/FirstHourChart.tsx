import { LiveRing } from '../components/LiveRing';
import type { FirstHourSeries } from './heroModel';

const W = 600;
const H = 200;
const PAD = { l: 8, r: 12, t: 14, b: 8 };

/** Small SVG first-hour chart. Stacked: followers below, non-followers on top, so the top edge is total views. */
export function FirstHourChart({ series, label }: { series: FirstHourSeries; label: string }) {
  const { upto, split, follower, total, usual, now } = series;
  const top = Math.max(1, ...total, ...(usual ?? []));
  const x = (m: number) => PAD.l + (m / 60) * (W - PAD.l - PAD.r);
  const y = (v: number) => H - PAD.b - (v / top) * (H - PAD.t - PAD.b);
  const pts = (vs: number[]) => vs.map((v, m) => `${x(m).toFixed(1)} ${y(v).toFixed(1)}`);
  const line = (vs: number[]) => `M${pts(vs).join(' L')}`;
  const base = y(0);
  const lastX = x(upto);
  const corner = `${lastX.toFixed(1)} ${base.toFixed(1)} L${x(0).toFixed(1)} ${base.toFixed(1)}`;

  const totalLine = line(total);
  // Non-follower band: along the total edge, back along the follower edge (or the baseline when not split).
  const upperArea = `${totalLine} L${split ? pts(follower).reverse().join(' L') : corner} Z`;
  const lowerArea = split ? `${line(follower)} L${corner} Z` : null;
  const nowY = y(total[total.length - 1] ?? 0);

  return (
    <div className="first-hour">
      <svg
        role="img"
        aria-label={label}
        viewBox={`0 0 ${W} ${H}`}
        className="block h-auto w-full"
        style={{ overflow: 'visible' }}
      >
        <line
          x1={x(0)}
          x2={x(60)}
          y1={base}
          y2={base}
          stroke="var(--line)"
          strokeWidth={1}
          vectorEffect="non-scaling-stroke"
        />
        {lowerArea && (
          <path d={lowerArea} stroke="none" style={{ fill: 'color-mix(in srgb, var(--series-follower) 18%, transparent)' }} />
        )}
        <path d={upperArea} stroke="none" style={{ fill: 'color-mix(in srgb, var(--signal) 14%, transparent)' }} />
        {usual && (
          <path
            d={line(usual)}
            fill="none"
            stroke="var(--ink-3)"
            strokeWidth={1.5}
            strokeDasharray="5 4"
            vectorEffect="non-scaling-stroke"
          />
        )}
        {split && (
          <path
            className="draw"
            d={line(follower)}
            fill="none"
            stroke="var(--series-follower)"
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        )}
        <path
          className="draw"
          d={totalLine}
          fill="none"
          stroke="var(--signal)"
          strokeWidth={2.6}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
        {now !== null && (
          <>
            <line
              x1={x(now)}
              x2={x(now)}
              y1={PAD.t - 6}
              y2={base}
              stroke="currentColor"
              strokeWidth={1}
              strokeDasharray="3 4"
              vectorEffect="non-scaling-stroke"
            />
            <foreignObject x={x(now) - 12} y={nowY - 12} width={24} height={24}>
              <span className="flex h-6 w-6 items-center justify-center">
                <LiveRing />
              </span>
            </foreignObject>
          </>
        )}
      </svg>
      <div className="mt-1 flex justify-between text-xs text-ink-3" aria-hidden="true">
        <span>0</span>
        <span>30 min</span>
        <span>60 min</span>
      </div>
      {!split && <p className="mt-1 text-xs text-ink-3">All views · follower split not available yet</p>}
    </div>
  );
}
