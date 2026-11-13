import { useCallback } from 'react';
import type { Bucket } from '../../../shared/types';
import { type EChartsOption } from '../../charts/echarts';
import type { ChartTheme } from '../../charts/theme';
import { formatCompact } from '../../format';
import { EChart } from './EChart';

interface Props {
  title: string;
  subtitle: string;
  buckets: Bucket[];
  /** Shown instead of the chart while the array is empty. */
  emptyNote: string;
}

/** "45m", "1h", "1h 05m" */
export function formatAge(min: number): string {
  if (min < 60) return `${min}m`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m === 0 ? `${h}h` : `${h}h ${String(m).padStart(2, '0')}m`;
}

const axisNum = (n: number) => (n >= 10_000 ? formatCompact(n) : n.toLocaleString('en-US'));

export function BucketChart({ title, subtitle, buckets, emptyNote }: Props) {
  const size = buckets[0]?.size ?? 60;
  const build = useCallback(
    (t: ChartTheme): EChartsOption => ({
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
        axisPointer: { type: 'none' },
        formatter: (p: unknown) => {
          const i = (p as { dataIndex: number }[])[0].dataIndex;
          const b = buckets[i];
          if (!b) return '';
          const row = (label: string, v: number, strong = false) =>
            `<div style="display:flex;justify-content:space-between;gap:20px;margin-top:3px"><span style="color:${t.ink2}">${label}</span><b style="color:${t.ink};font-weight:${strong ? 650 : 500};font-variant-numeric:tabular-nums">${v.toLocaleString('en-US')}</b></div>`;
          return (
            `<div style="color:${t.ink2};margin-bottom:2px">${formatAge(b.start)} to ${formatAge(b.start + b.size)} after posting</div>` +
            row('Views', b.dViews, true) +
            row('Reach', b.dReach) +
            row('Interactions', b.dInteractions)
          );
        },
      },
      dataZoom: [{ type: 'inside', xAxisIndex: 0, filterMode: 'none', zoomOnMouseWheel: 'ctrl', moveOnMouseMove: true, preventDefaultMouseMove: false, minValueSpan: 8 }],
      xAxis: {
        type: 'category',
        data: buckets.map((b) => formatAge(b.start)),
        axisLine: { lineStyle: { color: t.line } },
        axisTick: { show: false },
        axisLabel: { color: t.ink3, fontSize: 12, hideOverlap: true },
      },
      yAxis: {
        type: 'value',
        min: 0,
        splitNumber: 4,
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { color: t.ink3, fontSize: 12, formatter: axisNum },
        splitLine: { lineStyle: { color: t.line, width: 1 } },
      },
      series: [
        {
          type: 'bar',
          barMaxWidth: 24,
          barCategoryGap: size === 5 ? '15%' : '30%',
          itemStyle: { color: t.ink3, borderRadius: [4, 4, 0, 0] },
          emphasis: { itemStyle: { color: t.ink } },
          data: buckets.map((b) => b.dViews),
        },
      ],
    }),
    [buckets, size],
  );

  return (
    <section className="bg-surface border border-line rounded-panel p-4 sm:p-5 min-w-0">
      <h2 className="text-base font-semibold">{title}</h2>
      <p className="text-sm text-ink-2 mt-0.5">{subtitle}</p>
      {buckets.length === 0 ? (
        <p className="mt-6 mb-4 text-ink-2">{emptyNote}</p>
      ) : (
        <div className="mt-3">
          <EChart
            build={build}
            height={220}
            label={`${title}: ${buckets.length} bars of views, ${formatAge(buckets[0].start)} to ${formatAge(buckets[buckets.length - 1].start + size)} after posting.`}
          />
        </div>
      )}
      {buckets.length > 0 ? (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer min-h-11 inline-flex items-center text-ink-2 hover:text-ink">Show as table</summary>
          <div className="overflow-x-auto max-h-72 overflow-y-auto border border-line rounded-control">
            <table className="w-full text-sm num">
              <thead className="sticky top-0 bg-surface">
                <tr className="label text-left">
                  <th className="px-3 py-2 font-medium">After posting</th>
                  <th className="px-3 py-2 font-medium text-right">Views</th>
                  <th className="px-3 py-2 font-medium text-right">Reach</th>
                  <th className="px-3 py-2 font-medium text-right">Interactions</th>
                </tr>
              </thead>
              <tbody>
                {buckets.map((b) => (
                  <tr key={b.start} className="border-t border-line">
                    <td className="px-3 py-1.5">{formatAge(b.start)} to {formatAge(b.start + b.size)}</td>
                    <td className="px-3 py-1.5 text-right">{b.dViews.toLocaleString('en-US')}</td>
                    <td className="px-3 py-1.5 text-right">{b.dReach.toLocaleString('en-US')}</td>
                    <td className="px-3 py-1.5 text-right">{b.dInteractions.toLocaleString('en-US')}</td>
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
