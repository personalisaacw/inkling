import { useCallback, useMemo, useState } from 'react';
import type { PostDetail } from '../../../shared/api-types';
import { STAGES, STAGE_ORDER, autoStage, reachedStages, stagePoints, stepLabel, type Stage, type StagePoint } from '../../chartStages';
import type { ChartTheme } from '../../charts/theme';
import { type EChartsOption } from '../../charts/echarts';
import { SegmentedControl } from '../SegmentedControl';
import { EChart } from './EChart';

interface Props {
  data: Pick<PostDetail, 'minute' | 'fiveMin' | 'hourly'>;
  /** Un-floored age of the post in minutes. */
  ageMin: number;
  /** Ages in minutes since posting of every snapshot, ascending. */
  snapshotAges: number[];
}

const num = (n: number | null) => (n === null ? '–' : n >= 10 ? Math.round(n).toLocaleString('en-US') : (Math.round(n * 10) / 10).toString());

const WINDOW_TEXT: Record<Stage, string> = { '15m': 'first 15 minutes', '1h': 'first hour', '12h': 'first 12 hours', '60h': 'first 60 hours' };

function lineSeries(name: string, color: string, opacity: number, t: ChartTheme, data: (number | null)[][], dotted: boolean) {
  return {
    name,
    type: 'line' as const,
    showSymbol: true,
    symbol: 'circle',
    symbolSize: 5,
    connectNulls: false,
    lineStyle: { width: 2, color, type: dotted ? ('dotted' as const) : ('solid' as const) },
    itemStyle: { color, borderColor: t.surface, borderWidth: 0 },
    areaStyle: { color, opacity },
    emphasis: { disabled: true },
    data,
  };
}

/** Completed points as one solid series; the in-progress step as a dotted segment from the last completed point. */
function seriesFor(name: string, color: string, opacity: number, t: ChartTheme, pts: StagePoint[], pick: (p: StagePoint) => number | null) {
  const done = pts.filter((p) => !p.partial);
  const live = pts.filter((p) => p.partial);
  const toXY = (list: StagePoint[]) => list.map((p) => [p.x, pick(p)]);
  const out = [lineSeries(name, color, opacity, t, toXY(done), false)];
  if (live.length > 0) out.push(lineSeries(name, color, opacity, t, toXY([...done.slice(-1), ...live]), true));
  return out;
}

/**
 * Chart draw-in extras (DESIGN.md Motion). While drawing: the area starts hidden (EChart fades it in at
 * 0.3s) and the last point of the last series pops on a spring-like easing once the line gets there.
 */
function withEndDot(series: ReturnType<typeof lineSeries>[], draw: boolean, color: string) {
  if (!draw) return series;
  const last = series.length - 1;
  return series.map((s, i) => {
    const hidden = { ...s, areaStyle: { ...s.areaStyle, opacity: 0 } };
    const end = [...s.data].reverse().find((d) => d[1] !== null);
    if (i !== last || !end) return hidden;
    return {
      ...hidden,
      markPoint: {
        silent: true,
        animationDelay: 560,
        animationDuration: 300,
        animationEasing: 'elasticOut',
        symbol: 'circle',
        symbolSize: 5,
        itemStyle: { color },
        label: { show: false },
        data: [{ coord: end }],
      },
    };
  });
}

export function StagedChart({ data, ageMin, snapshotAges }: Props) {
  const [picked, setPicked] = useState<Stage | null>(null);
  const reached = reachedStages(ageMin);
  const stage = picked && reached.includes(picked) ? picked : autoStage(ageMin);
  const cfg = STAGES[stage];
  // Whole minutes, capped at the last stage window: the chart is not rebuilt on every clock tick.
  const ageKey = Math.min(Math.floor(ageMin), 3600);
  const points = useMemo(() => stagePoints(stage, data, ageKey, snapshotAges), [stage, data, ageKey, snapshotAges]);
  const byX = useMemo(() => new Map(points.map((p) => [p.x, p])), [points]);

  const build = useCallback(
    (t: ChartTheme, draw: boolean): EChartsOption => {
      const key = (c: string) => `<span style="display:inline-block;width:14px;height:2px;background:${c};vertical-align:middle;margin-right:8px"></span>`;
      const line = (c: string, label: string, v: string) =>
        `<div style="display:flex;justify-content:space-between;gap:20px;margin-top:3px"><span style="color:${t.ink2}">${key(c)}${label}</span><b style="color:${t.ink};font-variant-numeric:tabular-nums">${v}</b></div>`;
      const small = (color: string, text: string) => `<div style="margin-top:6px;color:${color};max-width:220px;white-space:normal">${text}</div>`;
      const max = points.every((p) => !p.total) ? 8 : undefined;
      return {
        animation: draw,
        animationDuration: 600,
        animationEasing: 'cubicOut',
        animationDurationUpdate: 0,
        textStyle: { fontFamily: t.font },
        grid: { left: 8, right: 12, top: 12, bottom: 0, containLabel: true },
        tooltip: {
          trigger: 'axis',
          confine: true,
          backgroundColor: t.surface,
          borderColor: t.line,
          borderWidth: 1,
          padding: [8, 12],
          extraCssText: 'box-shadow:none;border-radius:8px',
          textStyle: { color: t.ink, fontSize: 12 },
          axisPointer: { type: 'line', lineStyle: { color: t.ink3, width: 1 } },
          formatter: (p: unknown) => {
            const first = (p as { value: number[] }[])[0];
            const pt = byX.get(first.value[0]);
            if (!pt) return '';
            let html = `<div style="color:${t.ink2};margin-bottom:2px">${stepLabel(stage, pt)}</div>`;
            if (cfg.split) {
              html += line(t.follower, 'Followers (est.)', num(pt.follower)) + line(t.nonFollower, 'Non-followers (est.)', num(pt.nonFollower));
              html += small(pt.flagged ? t.ink : t.ink3, pt.flagged ? 'Data: includes missed or lower-quality minutes' : 'Data: OK');
            } else {
              html += line(t.nonFollower, 'Views', num(pt.total));
            }
            if (pt.partial) html += small(t.ink3, 'So far, scaled to a full step');
            return html;
          },
        },
        xAxis: {
          type: 'value',
          min: 0,
          max: cfg.windowMin,
          interval: cfg.windowMin / (cfg.ticks.length - 1),
          axisLine: { lineStyle: { color: t.line } },
          axisTick: { show: false },
          splitLine: { show: false },
          axisLabel: {
            color: t.ink3,
            fontSize: 12,
            hideOverlap: true,
            formatter: (v: number) => cfg.ticks.find((tk) => Math.abs(tk.at - v) < 1e-6)?.label ?? '',
          },
        },
        yAxis: { type: 'value', min: 0, max, show: false },
        series: withEndDot(
          cfg.split
            ? [
                ...seriesFor('Followers (est.)', t.follower, 0.28, t, points, (p) => p.follower),
                ...seriesFor('Non-followers (est.)', t.nonFollower, 0.2, t, points, (p) => p.nonFollower),
              ]
            : seriesFor('Views', t.nonFollower, 0.2, t, points, (p) => p.total),
          draw,
          t.nonFollower,
        ),
      };
    },
    [points, byX, stage, cfg],
  );

  const total = points.reduce((s, p) => s + p.total, 0);
  const split = cfg.split;
  return (
    <section aria-label="Views chart" className="tile p-4 sm:p-5 min-w-0 flex flex-col">
      <h2 className="text-base font-semibold">{split ? 'Follower vs non-follower' : 'Views'}</h2>
      <div className="mt-1 flex flex-col items-start gap-y-1 sm:flex-row sm:items-center sm:justify-between sm:gap-x-4">
        <ul className="list-none m-0 p-0 flex gap-x-4 text-sm text-ink-2">
          {split ? (
            <>
              <li className="inline-flex items-center gap-2">
                <span aria-hidden className="size-2.5 rounded-full bg-series-nonfollower" /> Non-follower
              </li>
              <li className="inline-flex items-center gap-2">
                <span aria-hidden className="size-2.5 rounded-full bg-series-follower" /> Follower
              </li>
            </>
          ) : (
            <li className="inline-flex items-center gap-2">
              <span aria-hidden className="size-2.5 rounded-full bg-series-nonfollower" /> All views
            </li>
          )}
        </ul>
        <SegmentedControl<Stage>
          label="Time window"
          options={STAGE_ORDER.map((s) => ({ value: s, label: s, disabled: !reached.includes(s) }))}
          value={stage}
          onChange={setPicked}
        />
      </div>
      {points.length === 0 ? (
        <p className="text-sm text-ink-2 mt-3">Just started: the chart fills in as views come in.</p>
      ) : (
        <div className="mt-2 relative flex-1 min-h-[180px] lg:min-h-[240px]">
          <div className="absolute inset-0">
            <EChart
              key={stage}
              build={build}
              height="100%"
              label={`Views over the ${WINDOW_TEXT[stage]}${split ? ', split into estimated followers and non-followers' : ''}. ${Math.round(total).toLocaleString('en-US')} views in the steps shown.`}
            />
          </div>
        </div>
      )}
      {points.length > 0 && points.length <= 2 ? <p className="text-sm text-ink-2 mt-2">Just started: the chart fills in as views come in.</p> : null}
      {points.length > 0 ? (
        <details className="text-sm">
          <summary className="cursor-pointer min-h-11 inline-flex items-center text-ink-2 hover:text-ink">Show as table</summary>
          <div className="overflow-x-auto max-h-72 overflow-y-auto border-t border-line">
            <table className="w-full text-sm num">
              <thead className="sticky top-0 bg-surface">
                <tr className="label text-left">
                  <th className="px-3 py-2 font-medium">Step</th>
                  {split ? (
                    <>
                      <th className="px-3 py-2 font-medium text-right">Followers (est.)</th>
                      <th className="px-3 py-2 font-medium text-right">Non-followers (est.)</th>
                    </>
                  ) : (
                    <th className="px-3 py-2 font-medium text-right">Views</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {points.map((p) => (
                  <tr key={p.from} className="border-t border-line">
                    <td className="px-3 py-1.5">
                      {stepLabel(stage, p)}
                      {p.partial ? ' (so far)' : ''}
                    </td>
                    {split ? (
                      <>
                        <td className="px-3 py-1.5 text-right">{num(p.follower)}</td>
                        <td className="px-3 py-1.5 text-right">{num(p.nonFollower)}</td>
                      </>
                    ) : (
                      <td className="px-3 py-1.5 text-right">{num(p.total)}</td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      ) : null}
    </section>
  );
}
