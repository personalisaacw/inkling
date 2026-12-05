import { useId } from 'react';
import type { FirstHourSeries } from './heroModel';

const W = 600;
const H = 200;
const PAD = { l: 8, r: 12, t: 14, b: 8 };

export interface ChartGeometry {
  x: (minute: number) => number;
  y: (value: number) => number;
  base: number;
  /** [x, y] per minute, SVG coordinates (y grows downward). */
  totalPts: [number, number][];
  followerPts: [number, number][];
  usualPts: [number, number][] | null;
  totalLine: string;
  followerLine: string;
  /** Non-follower band: along the total edge, back along the follower edge (or the baseline when not split). */
  upperArea: string;
  lowerArea: string | null;
  nowX: number | null;
  /** The marker sits on the total edge at now. */
  nowY: number | null;
}

/**
 * Top of the y-axis. Live (now set): the larger of views so far and the usual curve at this minute, plus 20%
 * headroom, so a young post fills the plot instead of sitting at the floor of an hour-sized axis. Once the hour is
 * complete, the full-hour maximum. Never below 1.
 */
export function chartTop(series: FirstHourSeries): number {
  const { total, usual, now } = series;
  if (now === null) return Math.max(1, ...total, ...(usual ?? []));
  const m = Math.min(now, total.length - 1);
  return Math.max(1, Math.max(total[m] ?? 0, usual?.[Math.min(now, (usual?.length ?? 1) - 1)] ?? 0) * 1.2);
}

const f1 = (n: number) => n.toFixed(1);
const toPath = (pts: [number, number][]) => `M${pts.map(([px, py]) => `${f1(px)} ${f1(py)}`).join(' L')}`;

/** Pure layout of the chart in SVG user units. Stacked: the total edge is follower + non-follower. */
export function chartGeometry(series: FirstHourSeries, width = W, height = H): ChartGeometry {
  const { upto, split, follower, total, usual, now } = series;
  const top = chartTop(series);
  const x = (m: number) => PAD.l + (m / 60) * (width - PAD.l - PAD.r);
  const y = (v: number) => height - PAD.b - (v / top) * (height - PAD.t - PAD.b);
  const pair = (vs: number[]): [number, number][] => vs.map((v, m) => [x(m), y(v)]);
  const base = y(0);
  const totalPts = pair(total);
  const followerPts = split ? pair(follower) : [];
  const corner = `${f1(x(upto))} ${f1(base)} L${f1(x(0))} ${f1(base)}`;
  const totalLine = toPath(totalPts);
  const back = split
    ? [...followerPts]
        .reverse()
        .map(([px, py]) => `${f1(px)} ${f1(py)}`)
        .join(' L')
    : corner;
  return {
    x,
    y,
    base,
    totalPts,
    followerPts,
    usualPts: usual ? pair(usual) : null,
    totalLine,
    followerLine: split ? toPath(followerPts) : '',
    upperArea: `${totalLine} L${back} Z`,
    lowerArea: split ? `${toPath(followerPts)} L${corner} Z` : null,
    nowX: now === null ? null : x(now),
    nowY: now === null ? null : y(total[Math.min(now, total.length - 1)] ?? 0),
  };
}

/**
 * Small SVG first-hour chart. Stacked: followers below, non-followers on top, so the top edge is total views.
 * The "now" marker lives in a zero-size overlay svg placed by percentage, so its circles keep a constant
 * on-screen size however the chart's viewBox scales.
 */
export function FirstHourChart({ series, label }: { series: FirstHourSeries; label: string }) {
  const g = chartGeometry(series);
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const plotClip = `fh-plot-${uid}`;
  const drawClip = `fh-draw-${uid}`;
  const { split } = series;
  return (
    <div className="first-hour flex h-full flex-col">
      <div className="relative lg:min-h-48 lg:flex-1">
        <svg
          role="img"
          aria-label={label}
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          className="block h-auto w-full lg:absolute lg:inset-0 lg:h-full"
          style={{ overflow: 'visible' }}
        >
          <defs>
            {/* Everything is clipped to the plot, so a line past the live axis top is cut, not drawn outside. */}
            <clipPath id={plotClip}>
              <rect x={0} y={0} width={W} height={H} />
            </clipPath>
            {/* The draw-in reveals the lines left to right by scaling this rect; at rest it covers the plot. */}
            <clipPath id={drawClip}>
              <rect className="draw-clip" x={0} y={-4} width={W} height={H + 8} />
            </clipPath>
          </defs>
          <line
            x1={g.x(0)}
            x2={g.x(60)}
            y1={g.base}
            y2={g.base}
            stroke="var(--line)"
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
          />
          <g clipPath={`url(#${plotClip})`}>
          {g.lowerArea && (
            <path
              className="draw-area"
              d={g.lowerArea}
              stroke="none"
              style={{ fill: 'color-mix(in srgb, var(--series-follower) 18%, transparent)' }}
            />
          )}
          <path className="draw-area" d={g.upperArea} stroke="none" style={{ fill: 'color-mix(in srgb, var(--signal) 14%, transparent)' }} />
          {g.usualPts && (
            <path
              d={toPath(g.usualPts)}
              fill="none"
              stroke="var(--ink-3)"
              strokeWidth={1.5}
              strokeDasharray="5 4"
              vectorEffect="non-scaling-stroke"
            />
          )}
          <g clipPath={`url(#${drawClip})`}>
          {split && (
            <path
              className="draw"
              d={g.followerLine}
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
            d={g.totalLine}
            fill="none"
            stroke="var(--signal)"
            strokeWidth={2.6}
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
          </g>
          {g.nowX !== null && (
            <line
              x1={g.nowX}
              x2={g.nowX}
              y1={PAD.t - 6}
              y2={g.base}
              stroke="currentColor"
              strokeWidth={1}
              strokeDasharray="3 4"
              vectorEffect="non-scaling-stroke"
            />
          )}
          </g>
        </svg>
        {g.nowX !== null && g.nowY !== null && (
          <svg
            aria-hidden="true"
            width={0}
            height={0}
            className="pointer-events-none absolute"
            style={{ left: `${(g.nowX / W) * 100}%`, top: `${(g.nowY / H) * 100}%`, overflow: 'visible' }}
          >
            <circle className="now-ring" cx={0} cy={0} r={4} fill="var(--signal)" />
            <circle className="draw-dot" cx={0} cy={0} r={4} fill="var(--signal)" stroke="var(--paper)" strokeWidth={2} />
          </svg>
        )}
      </div>
      <div className="mt-1 flex justify-between text-xs text-ink-3" aria-hidden="true">
        <span>0</span>
        <span>30 min</span>
        <span>60 min</span>
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2" aria-hidden="true">
        {split && <LegendItem color="var(--signal)" text="Non-followers (est.)" />}
        {split && <LegendItem color="var(--series-follower)" text="Followers (est.)" />}
        {!split && <LegendItem color="var(--signal)" text="All views" />}
        {series.usual && <LegendItem color="var(--ink-3)" text="Your usual" dashed />}
      </ul>
      {!split && <p className="mt-1 text-xs text-ink-3">All views · follower split not available yet</p>}
    </div>
  );
}

function LegendItem({ color, text, dashed = false }: { color: string; text: string; dashed?: boolean }) {
  return (
    <li className="inline-flex items-center gap-1.5">
      <span
        className="inline-block w-4"
        style={{ borderTop: `2px ${dashed ? 'dashed' : 'solid'} ${color}` }}
      />
      {text}
    </li>
  );
}
