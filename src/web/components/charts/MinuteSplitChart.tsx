import { useCallback, useMemo, type CSSProperties } from 'react';
import type { MinuteRow } from '../../../shared/types';
import { FLAG_ORDER, QUALITY_FLAG, flaggedRanges, flagsPresent } from '../../charts/quality';
import { hatchCss, hatchPattern, type ChartTheme } from '../../charts/theme';
import { type EChartsOption } from '../../charts/echarts';
import { formatCompact } from '../../format';
import { EChart } from './EChart';

interface Props {
  rows: MinuteRow[];
}

const num = (n: number | null) => (n === null ? '–' : n >= 10 ? Math.round(n).toLocaleString('en-US') : (Math.round(n * 10) / 10).toString());

/** A missed capture means the minute's views are unknown (they show up in the next minute), not zero. */
const shownViews = (r: MinuteRow) => (r.quality === 'gap' ? null : r.dViews);

function axisNum(n: number): string {
  return n >= 10_000 ? formatCompact(n) : n.toLocaleString('en-US');
}

/** Swatch style for each flag, shared by the chart bands and the legend. */
const FLAG_LOOK: Record<(typeof FLAG_ORDER)[number], { dir: 'up' | 'down' | null }> = {
  gap: { dir: 'up' },
  overlap: { dir: 'down' },
  no_account_data: { dir: null },
  baseline_missing: { dir: null },
};

function flagBandColor(q: (typeof FLAG_ORDER)[number], t: ChartTheme) {
  const dir = FLAG_LOOK[q].dir;
  if (dir) return hatchPattern(t.ink3, dir);
  // Solid grey bands: the two softer flags differ by strength.
  return q === 'no_account_data' ? withAlpha(t.ink3, 0.28) : withAlpha(t.ink3, 0.12);
}

function withAlpha(hex: string, a: number): string {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.replace(/./g, '$&$&') : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

function Swatch({ kind }: { kind: 'follower' | 'nonFollower' | 'views' | (typeof FLAG_ORDER)[number] }) {
  const base: CSSProperties = { display: 'inline-block', flex: 'none' };
  if (kind === 'follower' || kind === 'nonFollower') {
    const c = kind === 'follower' ? 'var(--series-follower)' : 'var(--series-nonfollower)';
    return <span aria-hidden style={{ ...base, width: 16, height: 10, borderRadius: 2, background: `color-mix(in srgb, ${c} 30%, transparent)`, borderTop: `2px solid ${c}` }} />;
  }
  if (kind === 'views') return <span aria-hidden style={{ ...base, width: 16, height: 2, background: 'var(--ink)' }} />;
  const dir = FLAG_LOOK[kind].dir;
  const bg = dir ? hatchCss(dir) : kind === 'no_account_data' ? 'color-mix(in srgb, var(--ink-3) 28%, transparent)' : 'color-mix(in srgb, var(--ink-3) 12%, transparent)';
  return <span aria-hidden style={{ ...base, width: 16, height: 12, borderRadius: 2, background: bg, outline: '1px solid var(--line)' }} />;
}

export function MinuteSplitChart({ rows }: Props) {
  const flags = useMemo(() => flagsPresent(rows), [rows]);
  const byMinute = useMemo(() => new Map(rows.map((r) => [r.minute, r])), [rows]);

  const build = useCallback(
    (t: ChartTheme): EChartsOption => {
      const ranges = flaggedRanges(rows);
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
              line(t.ink, 'Views', num(shownViews(r))) +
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
          max: 59,
          interval: 10,
          axisLine: { lineStyle: { color: t.line } },
          axisTick: { show: false },
          splitLine: { show: false },
          axisLabel: { color: t.ink3, fontSize: 12, formatter: (v: number) => `${Math.round(v)}m`, hideOverlap: true },
        },
        yAxis: {
          type: 'value',
          min: 0,
          max: rows.every((r) => !r.dViews) ? 8 : undefined,
          splitNumber: 4,
          axisLine: { show: false },
          axisTick: { show: false },
          axisLabel: { color: t.ink3, fontSize: 12, formatter: axisNum },
          splitLine: { lineStyle: { color: t.line, width: 1 } },
        },
        series: [
          {
            name: 'Followers (est.)',
            type: 'line',
            stack: 'split',
            showSymbol: false,
            symbol: 'circle',
            symbolSize: 8,
            lineStyle: { width: 2, color: t.follower },
            itemStyle: { color: t.follower, borderColor: t.surface, borderWidth: 2 },
            areaStyle: { color: t.follower, opacity: 0.28 },
            emphasis: { disabled: true },
            data: rows.map((r) => [r.minute, r.estFollower]),
            markArea: {
              silent: true,
              data: ranges.map((g) => [
                { xAxis: g.from, itemStyle: { color: flagBandColor(g.quality, t) } },
                { xAxis: g.to },
              ]),
            },
          },
          {
            name: 'Non-followers (est.)',
            type: 'line',
            stack: 'split',
            showSymbol: false,
            symbol: 'circle',
            symbolSize: 8,
            lineStyle: { width: 2, color: t.nonFollower },
            itemStyle: { color: t.nonFollower, borderColor: t.surface, borderWidth: 2 },
            areaStyle: { color: t.nonFollower, opacity: 0.28 },
            emphasis: { disabled: true },
            data: rows.map((r) => [r.minute, r.estNonFollower]),
          },
          {
            name: 'Views',
            type: 'line',
            showSymbol: false,
            lineStyle: { width: 2, color: t.ink },
            itemStyle: { color: t.ink },
            emphasis: { disabled: true },
            z: 5,
            data: rows.map((r) => [r.minute, r.quality === 'gap' ? null : r.dViews]),
          },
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
      <ul className="list-none m-0 mt-3 p-0 flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-ink-2">
        <li className="inline-flex items-center gap-2"><Swatch kind="follower" /> Followers (estimated)</li>
        <li className="inline-flex items-center gap-2"><Swatch kind="nonFollower" /> Non-followers (estimated)</li>
        <li className="inline-flex items-center gap-2"><Swatch kind="views" /> Views (measured)</li>
      </ul>
      {flags.length > 0 ? (
        <ul className="list-none m-0 mt-2 p-0 flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-ink-2" aria-label="Flagged minutes">
          {flags.map((q) => (
            <li key={q} className="inline-flex items-center gap-2" title={QUALITY_FLAG[q].long}>
              <Swatch kind={q} /> Shaded: {QUALITY_FLAG[q].short}
            </li>
          ))}
        </ul>
      ) : null}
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
