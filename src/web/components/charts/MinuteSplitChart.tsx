import { useCallback, useMemo } from 'react';
import type { MinuteRow } from '../../../shared/types';
import { QUALITY_FLAG } from '../../charts/quality';
import type { ChartTheme } from '../../charts/theme';
import { type EChartsOption } from '../../charts/echarts';
import { EChart } from './EChart';

interface Props {
  rows: MinuteRow[];
}

const num = (n: number | null) => (n === null ? '–' : n >= 10 ? Math.round(n).toLocaleString('en-US') : (Math.round(n * 10) / 10).toString());

/** A missed capture means the minute's views are unknown (they show up in the next minute), not zero. */
const shownViews = (r: MinuteRow) => (r.quality === 'gap' ? null : r.dViews);

/** Minutes with a missed capture have unknown views, so their points stay null and the line breaks there. */
function series(name: string, color: string, opacity: number, rows: MinuteRow[], pick: (r: MinuteRow) => number | null, t: ChartTheme) {
  return {
    name,
    type: 'line' as const,
    showSymbol: false,
    symbol: 'circle',
    symbolSize: 8,
    lineStyle: { width: 2, color },
    itemStyle: { color, borderColor: t.surface, borderWidth: 2 },
    areaStyle: { color, opacity },
    emphasis: { disabled: true },
    data: rows.map((r) => [r.minute, r.quality === 'gap' ? null : pick(r)]),
  };
}

export function MinuteSplitChart({ rows }: Props) {
  const byMinute = useMemo(() => new Map(rows.map((r) => [r.minute, r])), [rows]);

  const build = useCallback(
    (t: ChartTheme): EChartsOption => {
      const key = (c: string) => `<span style="display:inline-block;width:14px;height:2px;background:${c};vertical-align:middle;margin-right:8px"></span>`;
      const line = (c: string, label: string, v: string) =>
        `<div style="display:flex;justify-content:space-between;gap:20px;margin-top:3px"><span style="color:${t.ink2}">${key(c)}${label}</span><b style="color:${t.ink};font-variant-numeric:tabular-nums">${v}</b></div>`;
      return {
        animation: false,
        textStyle: { fontFamily: t.font },
        grid: { left: 8, right: 12, top: 12, bottom: 28, containLabel: true },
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
            const minute = Math.round((p as { value: number[] }[])[0].value[0]);
            const r = byMinute.get(minute);
            if (!r) return '';
            const q = QUALITY_FLAG[r.quality];
            return (
              `<div style="color:${t.ink2};margin-bottom:2px">Minute ${r.minute} after posting</div>` +
              line(t.follower, 'Followers (est.)', num(r.estFollower)) +
              line(t.nonFollower, 'Non-followers (est.)', num(r.estNonFollower)) +
              `<div style="margin-top:6px;color:${r.quality === 'ok' ? t.ink3 : t.ink};max-width:220px;white-space:normal">Data: ${q.short}</div>`
            );
          },
        },
        dataZoom: [{ type: 'inside', xAxisIndex: 0, filterMode: 'none', zoomOnMouseWheel: 'ctrl', moveOnMouseMove: true, preventDefaultMouseMove: false, minValueSpan: 8 }],
        xAxis: {
          type: 'value',
          min: 0,
          max: 60,
          interval: 15,
          axisLine: { lineStyle: { color: t.line } },
          axisTick: { show: false },
          splitLine: { show: false },
          axisLabel: { color: t.ink3, fontSize: 12, formatter: (v: number) => `${Math.round(v)} min`, hideOverlap: true },
        },
        yAxis: { type: 'value', min: 0, max: rows.every((r) => !r.dViews) ? 8 : undefined, show: false },
        series: [
          series('Followers (est.)', t.follower, 0.28, rows, (r) => r.estFollower, t),
          series('Non-followers (est.)', t.nonFollower, 0.2, rows, (r) => r.estNonFollower, t),
        ],
      };
    },
    [rows, byMinute],
  );

  const justStarted = rows.length <= 3;
  const total = rows.reduce((s, r) => s + r.dViews, 0);
  return (
    <div>
      <EChart
        build={build}
        height="clamp(300px, 36vw, 520px)"
        label={`Views per minute over the first hour, split into estimated followers and non-followers. ${total.toLocaleString('en-US')} views so far.`}
      />
      {justStarted ? <p className="text-sm text-ink-2 mt-2">Just started: the chart fills in minute by minute.</p> : null}
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer min-h-11 inline-flex items-center text-ink-2 hover:text-ink">Show as table</summary>
        <div className="overflow-x-auto max-h-72 overflow-y-auto border border-line rounded-control">
          <table className="w-full text-sm num">
            <thead className="sticky top-0 bg-surface">
              <tr className="label text-left">
                <th className="px-3 py-2 font-medium">Minute</th>
                <th className="px-3 py-2 font-medium text-right">Views</th>
                <th className="px-3 py-2 font-medium text-right">Followers</th>
                <th className="px-3 py-2 font-medium text-right">Non-followers</th>
                <th className="px-3 py-2 font-medium">Data</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.minute} className="border-t border-line">
                  <td className="px-3 py-1.5">{r.minute}</td>
                  <td className="px-3 py-1.5 text-right">{num(shownViews(r))}</td>
                  <td className="px-3 py-1.5 text-right">{num(r.estFollower)}</td>
                  <td className="px-3 py-1.5 text-right">{num(r.estNonFollower)}</td>
                  <td className="px-3 py-1.5 text-ink-2">{QUALITY_FLAG[r.quality].short}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
