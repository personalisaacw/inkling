import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { MinuteRow } from '../../shared/types';
import { BADGE_CLASS, BADGE_TEXT, BADGE_TONE, clockTime, splitSourceText } from '../charts/splitSource';
import type { FirstHourSeries } from './heroModel';

const W = 600;
const H = 200;
const PAD = { l: 8, r: 12, t: 14, b: 8 };
const MIN_MS = 60_000;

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

const num = (n: number | null) =>
  n === null ? '–' : n >= 10 ? Math.round(n).toLocaleString('en-US') : (Math.round(n * 10) / 10).toString();

/** The hover/tap/keyboard box for one minute: same content and look as the post chart's tooltip, plus the running total. */
function HoverBox({ series, minute, now }: { series: FirstHourSeries; minute: MinuteRow; now: number }) {
  const { postedAt, updates, total } = series;
  const src = splitSourceText({ postedAt, split: minute.split, splitUpdateAt: minute.splitUpdateAt, updates, now });
  const hasSplit = minute.split === 'measured' || minute.split === 'projected';
  const projected = minute.split === 'projected';
  const tilde = projected ? '~' : '';
  const line = (color: string, label: string, value: string, dashed = false) => (
    <div className="mt-[3px] flex justify-between gap-5">
      <span className="inline-flex items-center gap-2 text-ink-2">
        <i
          aria-hidden="true"
          className="inline-block w-3.5"
          style={dashed ? { borderTop: `2px dashed ${color}` } : { height: 2, background: color }}
        />
        {label}
      </span>
      <b className="tabular-nums">{value}</b>
    </div>
  );
  return (
    <>
      <div className="mb-0.5 text-ink-2">{`Minute ${minute.minute + 1} · ${clockTime(postedAt + minute.minute * MIN_MS)}`}</div>
      <div className="mt-[3px] flex justify-between gap-5">
        <span className="text-ink-2">
          Views <span className="text-ink-3">· exact</span>
        </span>
        <b className="tabular-nums">{num(minute.dViews)}</b>
      </div>
      {hasSplit && line('var(--signal)', 'Non-followers', tilde + num(minute.estNonFollower), projected)}
      {hasSplit && line('var(--series-follower)', 'Followers', tilde + num(minute.estFollower), projected)}
      <div className="mt-[3px] flex justify-between gap-5">
        <span className="text-ink-2">Total so far</span>
        <b className="tabular-nums">{num(total[Math.min(minute.minute + 1, total.length - 1)] ?? 0)}</b>
      </div>
      <hr className="my-2 mb-1.5 border-0 border-t border-line" />
      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 font-semibold text-ink-2">
        <span
          className={`inline-flex items-center rounded-full px-[7px] py-px text-[11px] tracking-[.02em] ${BADGE_CLASS[BADGE_TONE[minute.split]]}`}
        >
          {BADGE_TEXT[minute.split]}
        </span>
        {src.headline ? <b className="text-ink">{src.headline}</b> : null}
      </div>
      {src.note ? <div className="mt-0.5 whitespace-normal text-ink-3">{src.note}</div> : null}
    </>
  );
}

/**
 * Small SVG first-hour chart. Stacked: followers below, non-followers on top, so the top edge is total views.
 * The "now" marker lives in a zero-size overlay svg placed by percentage, so its circles keep a constant
 * on-screen size however the chart's viewBox scales. Pointer, tap and arrow keys pick a minute and show where its
 * follower split came from (measured by a Meta update, or projected from the last one).
 */
export function FirstHourChart({
  series,
  label,
  now = Date.now(),
}: {
  series: FirstHourSeries;
  label: string;
  now?: number;
}) {
  const g = chartGeometry(series);
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const plotClip = `fh-plot-${uid}`;
  const drawClip = `fh-draw-${uid}`;
  const { split, rows, projectedFrom, updates, postedAt, upto } = series;
  const [sel, setSel] = useState<number | null>(null);
  // Only keyboard selections are announced; scrubbing with a pointer updates the box silently.
  const [kb, setKb] = useState(false);
  const live = kb ? 'polite' : 'off';
  const hostRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const minute = sel === null ? undefined : rows[sel];

  // Tap or click outside the chart hides the box (touch has no reliable pointerleave).
  useEffect(() => {
    if (sel === null) return;
    const away = (e: PointerEvent) => {
      if (!hostRef.current?.contains(e.target as Node)) setSel(null);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [sel]);

  // Keep the box inside the plot's width, flipping to the left of the guide near the right edge.
  useLayoutEffect(() => {
    const host = hostRef.current;
    const tip = tipRef.current;
    if (!host || !tip || sel === null) return;
    const cw = host.clientWidth;
    const tw = tip.offsetWidth;
    const gx = (g.x(sel + 0.5) / W) * cw;
    let left = gx + 12;
    if (left + tw > cw) left = gx - tw - 12;
    tip.style.left = `${Math.min(Math.max(left, 0), Math.max(0, cw - tw))}px`;
  });

  const pick = (e: React.PointerEvent<SVGSVGElement>) => {
    const b = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - b.left) / b.width) * W;
    const m = Math.round(((px - PAD.l) / (W - PAD.l - PAD.r)) * 60 - 0.5);
    setKb(false);
    setSel(m < 0 || m >= rows.length ? null : m);
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (rows.length === 0) return;
    setKb(true);
    if (e.key === 'Escape') {
      setSel(null);
    } else if (e.key === 'ArrowRight') {
      setSel((s) => (s === null ? 0 : Math.min(s + 1, rows.length - 1)));
    } else if (e.key === 'ArrowLeft') {
      setSel((s) => (s === null ? rows.length - 1 : Math.max(s - 1, 0)));
    } else {
      return;
    }
    e.preventDefault();
  };

  const nMeasured = rows.filter((r) => r.split === 'measured').length;
  const nProjected = rows.filter((r) => r.split === 'projected').length;
  const ariaLabel = split
    ? `${label}. ${nMeasured} minute${nMeasured === 1 ? '' : 's'} measured, ${nProjected} projected`
    : label;
  const ticks = updates.map((u) => (u.t - postedAt) / MIN_MS).filter((m) => m > 0 && m <= upto);
  const proj = split && projectedFrom !== null ? projectedFrom : null;
  const solid = proj === null ? g.followerPts : g.followerPts.slice(0, proj + 1);
  const dashed = proj === null ? [] : g.followerPts.slice(proj);
  const footnote = split
    ? proj !== null
      ? `Split is measured from Meta's account counts up to ${clockTime(series.splitAt ?? postedAt + proj * MIN_MS)}; after that it is projected until Meta reports again.`
      : null
    : series.splitState === 'unavailable'
      ? `All views · Meta hasn't sent follower counts since ${clockTime(series.lastUpdateAt ?? postedAt)}`
      : "All views · waiting for Meta's first follower update";
  return (
    <div className="first-hour flex h-full flex-col">
      <div ref={hostRef} className="relative lg:min-h-48 lg:flex-1">
        <svg
          role="img"
          tabIndex={0}
          aria-label={ariaLabel}
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          className="block h-auto w-full lg:absolute lg:inset-0 lg:h-full"
          style={{ overflow: 'visible', touchAction: 'pan-y' }}
          onPointerMove={pick}
          onPointerDown={pick}
          onPointerLeave={(e) => {
            if (e.pointerType === 'mouse') setSel(null);
          }}
          onKeyDown={onKey}
          onBlur={() => setSel(null)}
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
          {proj !== null && (
            <g>
              <rect
                x={g.x(proj)}
                y={PAD.t - 8}
                width={g.x(upto) - g.x(proj)}
                height={g.base - PAD.t + 8}
                style={{ fill: 'color-mix(in srgb, var(--ink) 6%, transparent)' }}
              />
              <line
                x1={g.x(proj)}
                x2={g.x(proj)}
                y1={PAD.t - 8}
                y2={g.base}
                stroke="var(--ink-3)"
                strokeWidth={1}
                strokeDasharray="3 3"
                vectorEffect="non-scaling-stroke"
              />
            </g>
          )}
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
              d={toPath(solid)}
              fill="none"
              stroke="var(--series-follower)"
              strokeWidth={2.2}
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          )}
          {dashed.length > 1 && (
            <path
              d={toPath(dashed)}
              fill="none"
              stroke="var(--series-follower)"
              strokeWidth={2.2}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray="5 4"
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
          {ticks.map((m) => (
            <line
              key={m}
              x1={g.x(m)}
              x2={g.x(m)}
              y1={g.base + 2}
              y2={g.base + 8}
              stroke="var(--ink-3)"
              strokeWidth={2}
              vectorEffect="non-scaling-stroke"
            />
          ))}
          {sel !== null && (
            <line
              x1={g.x(sel + 0.5)}
              x2={g.x(sel + 0.5)}
              y1={PAD.t - 8}
              y2={g.base}
              stroke="var(--ink-3)"
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
              pointerEvents="none"
            />
          )}
        </svg>
        {proj !== null && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute text-[11px] leading-none text-ink-3"
            style={{ left: `calc(${(g.x(proj) / W) * 100}% + 6px)`, top: 0 }}
          >
            Projected
          </span>
        )}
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
        <div
          ref={tipRef}
          aria-live={live}
          className={`pointer-events-none absolute top-2 z-10 hidden w-[250px] max-w-full rounded-lg border border-line bg-surface px-3 py-2 text-xs leading-snug text-ink transition-opacity duration-200 sm:block ${minute ? 'opacity-100' : 'invisible opacity-0'}`}
        >
          {/* The live region is always mounted so a screen reader hears the box change; the tooltip role exists only while a minute is shown. */}
          {minute ? (
            <div role="tooltip">
              <HoverBox series={series} minute={minute} now={now} />
            </div>
          ) : null}
        </div>
      </div>
      <div className="mt-1 flex justify-between text-xs text-ink-3" aria-hidden="true">
        <span>0</span>
        <span>30 min</span>
        <span>60 min</span>
      </div>
      {/* Below sm the plot is too short for an overlay: the same box sits in the flow under the axis instead. */}
      <div
        aria-live={live}
        className={`sm:hidden ${minute ? 'mt-2 rounded-lg border border-line bg-surface px-3 py-2 text-xs leading-snug text-ink' : ''}`}
      >
        {minute ? (
          <div role="tooltip">
            <HoverBox series={series} minute={minute} now={now} />
          </div>
        ) : null}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2" aria-hidden="true">
        {split && <LegendItem color="var(--signal)" text="Non-followers (est.)" />}
        {split && <LegendItem color="var(--series-follower)" text="Followers (est.)" />}
        {!split && <LegendItem color="var(--signal)" text="All views" />}
        {series.usual && <LegendItem color="var(--ink-3)" text="Your usual" dashed />}
        {proj !== null && (
          <li className="inline-flex items-center gap-1.5">
            <span
              className="inline-block h-3 w-4 rounded-[3px]"
              style={{ background: 'color-mix(in srgb, var(--ink) 6%, transparent)', borderLeft: '1.5px dashed var(--ink-3)' }}
            />
            Projected
          </li>
        )}
        {ticks.length > 0 && (
          <li className="inline-flex items-center gap-1.5">
            <span className="inline-block h-3 w-0.5 bg-ink-3" />
            Meta update
          </li>
        )}
      </ul>
      {footnote && <p className="mt-1 text-xs text-ink-3">{footnote}</p>}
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
