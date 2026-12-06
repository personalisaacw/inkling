import { useCallback, useMemo, useState } from 'react';
import type { PostDetail } from '../../../shared/api-types';
import { STAGES, STAGE_ORDER, autoStage, reachedStages, stagePoints, stepLabel, type Stage, type StagePoint } from '../../chartStages';
import {
  allViewsSeries,
  chartAriaLabel,
  hasAllViewsSteps,
  hasProjectedSteps,
  seriesFor,
  splitMarks,
  splitYMax,
} from '../../charts/postSeries';
import { BADGE_TEXT, BADGE_TONE, clockTime, splitSourceText, type SplitTone } from '../../charts/splitSource';
import type { ChartTheme } from '../../charts/theme';
import { type EChartsOption } from '../../charts/echarts';
import { SegmentedControl } from '../SegmentedControl';
import { EChart } from './EChart';

interface Props {
  data: Pick<PostDetail, 'minute' | 'fiveMin' | 'hourly' | 'metaUpdates'>;
  /** When the post went up (ms). */
  postedAt: number;
  /** Current time (ms), for the "unavailable for N min" copy. */
  now: number;
  /** Un-floored age of the post in minutes. */
  ageMin: number;
  /** Ages in minutes since posting of every snapshot, ascending. */
  snapshotAges: number[];
}

const MIN_MS = 60_000;

const BADGE_CSS: Record<SplitTone, string> = {
  signal: 'background:var(--signal-soft);color:var(--signal-text)',
  neutral: 'background:color-mix(in srgb,var(--ink) 8%,transparent);color:var(--ink-2)',
  warn: 'background:color-mix(in srgb,var(--warn) 14%,transparent);color:var(--warn)',
};
const badgeHtml = (text: string, tone: SplitTone) =>
  `<span style="display:inline-flex;align-items:center;font-size:11px;font-weight:600;letter-spacing:.02em;padding:1px 7px;border-radius:999px;${BADGE_CSS[tone]}">${text}</span>`;
const BADGE_CLASS: Record<SplitTone, string> = {
  signal: 'bg-signal-soft text-signal-text',
  neutral: 'bg-ink/8 text-ink-2',
  warn: 'bg-warn/14 text-warn',
};

const num = (n: number | null) => (n === null ? '–' : n >= 10 ? Math.round(n).toLocaleString('en-US') : (Math.round(n * 10) / 10).toString());

/**
 * Chart draw-in extras (DESIGN.md Motion). While drawing: the area starts hidden (EChart fades it in at
 * 0.3s) and the last point of the last series pops on a spring-like easing once the line gets there.
 */
function withEndDot(series: ReturnType<typeof seriesFor>, draw: boolean) {
  if (!draw) return series;
  // The pop goes on the last series that has data (all-views alone when nothing has a split).
  const lastWithData = series.reduce((acc, s, i) => (s.data.some((d) => d.value[1] !== null) ? i : acc), -1);
  return series.map((s, i) => {
    const hidden = { ...s, areaStyle: { ...s.areaStyle, opacity: 0 } };
    if (i !== lastWithData) return hidden;
    const end = [...s.data].reverse().find((d) => d.value[1] !== null)!;
    return {
      ...hidden,
      markPoint: {
        silent: true,
        animationDelay: 560,
        animationDuration: 300,
        animationEasing: 'elasticOut',
        symbol: 'circle',
        symbolSize: 5,
        itemStyle: end.itemStyle ?? { color: s.lineStyle.color },
        label: { show: false },
        data: [{ coord: end.value }],
      },
    };
  });
}

function SplitCell({ p, updates, now }: { p: StagePoint; updates: Props['data']['metaUpdates']; now: number }) {
  const src = splitSourceText({ split: p.split, mix: p.mix, splitUpdateAt: p.splitUpdateAt, updates, now });
  if (p.split === 'mixed') return <span className="text-ink-2">{src.headline}</span>;
  return <span className={`inline-flex items-center rounded-full px-2 py-px text-[11px] font-semibold ${BADGE_CLASS[src.badgeTone!]}`}>{src.badge}</span>;
}

export function StagedChart({ data, postedAt, now: clock, ageMin, snapshotAges }: Props) {
  // Whole minutes, so the chart is not rebuilt on every clock tick.
  const now = Math.floor(clock / MIN_MS) * MIN_MS;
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
      const key = (c: string, dashed: boolean) =>
        dashed
          ? `<span style="display:inline-block;width:14px;height:0;border-top:2px dashed ${c};vertical-align:middle;margin-right:8px"></span>`
          : `<span style="display:inline-block;width:14px;height:2px;background:${c};vertical-align:middle;margin-right:8px"></span>`;
      const line = (c: string, label: string, v: string, dashed = false) =>
        `<div style="display:flex;justify-content:space-between;gap:20px;margin-top:3px"><span style="color:${t.ink2}">${key(c, dashed)}${label}</span><b style="color:${t.ink};font-variant-numeric:tabular-nums">${v}</b></div>`;
      const small = (color: string, text: string) => `<div style="margin-top:6px;color:${color};white-space:normal">${text}</div>`;
      const max = cfg.split ? splitYMax(points) : points.every((p) => !p.total) ? 8 : undefined;
      return {
        animation: draw,
        animationDuration: 600,
        animationEasing: 'cubicOut',
        animationDurationUpdate: 0,
        textStyle: { fontFamily: t.font },
        grid: { left: 8, right: 12, top: 12, bottom: 0, containLabel: true },
        tooltip: {
          trigger: 'axis',
          // Escape the (short) chart box so the whole note shows on phones; clamped to the viewport below.
          appendToBody: true,
          confine: false,
          position: (pt: number[], _p: unknown, _dom: unknown, _r: unknown, size: { contentSize: number[] }) => {
            const box = document.querySelector('section[aria-label="Views chart"] [role="img"]')?.getBoundingClientRect() ?? { left: 0, top: 0 };
            const vw = document.documentElement.clientWidth;
            const vh = window.innerHeight;
            const [w, h] = size.contentSize;
            let x = box.left + pt[0] + 14;
            if (x + w > vw - 8) x = box.left + pt[0] - w - 14;
            x = Math.min(Math.max(x, 8), Math.max(8, vw - w - 8));
            let y = box.top + pt[1] - h / 2;
            y = Math.min(Math.max(y, 8), Math.max(8, vh - h - 8));
            return [x - box.left, y - box.top];
          },
          backgroundColor: t.surface,
          borderColor: t.line,
          borderWidth: 1,
          padding: [8, 12],
          extraCssText: 'box-shadow:none;border-radius:8px;width:250px;white-space:normal',
          textStyle: { color: t.ink, fontSize: 12, fontFamily: t.font },
          axisPointer: { type: 'line', lineStyle: { color: t.ink3, width: 1 } },
          formatter: (p: unknown) => {
            const hit = (p as { value: number[] }[]).find((q) => byX.has(q.value[0]));
            const pt = hit ? byX.get(hit.value[0]) : undefined;
            if (!pt) return '';
            const title = cfg.split && stage === '15m' ? `${stepLabel(stage, pt)} · ${clockTime(postedAt + pt.from * MIN_MS)}` : stepLabel(stage, pt);
            let html = `<div style="color:${t.ink2};margin-bottom:2px">${title}${pt.partial && stage === '1h' ? ' (so far)' : ''}</div>`;
            if (cfg.split) {
              const projected = pt.split === 'projected';
              const hasSplit = pt.split !== 'none' && pt.split !== 'unavailable';
              html += `<div style="display:flex;justify-content:space-between;gap:20px;margin-top:3px"><span style="color:${t.ink2}">Views <span style="color:${t.ink3}">· exact</span></span><b style="color:${t.ink};font-variant-numeric:tabular-nums">${num(pt.total)}</b></div>`;
              if (hasSplit) {
                const tilde = projected ? '~' : '';
                html += line(t.nonFollower, 'Non-followers', tilde + num(pt.nonFollower), projected);
                html += line(t.follower, 'Followers', tilde + num(pt.follower), projected);
              }
              const src = splitSourceText({ split: pt.split, mix: pt.mix, splitUpdateAt: pt.splitUpdateAt, updates: data.metaUpdates, now });
              const badges =
                pt.split === 'mixed'
                  ? (['measured', 'projected', 'none', 'unavailable'] as const)
                      .filter((k) => pt.mix[k] > 0)
                      .map((k) => `${badgeHtml(BADGE_TEXT[k], BADGE_TONE[k])} ${pt.mix[k]} min`)
                      .join(' ')
                  : `${badgeHtml(src.badge!, src.badgeTone!)}${src.headline ? ` <b style="color:${t.ink}">${src.headline}</b>` : ''}`;
              html += `<hr style="border:0;border-top:1px solid ${t.line};margin:8px 0 6px">`;
              html += `<div style="display:flex;flex-wrap:wrap;align-items:center;gap:4px 6px;font-weight:600;color:${t.ink2}">${badges}</div>`;
              if (src.note) html += `<div style="margin-top:2px;color:${t.ink3};white-space:normal">${src.note}</div>`;
              if (pt.flagged) html += small(t.ink, 'Data: includes missed or lower-quality minutes');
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
        series: cfg.split
          ? [
              ...withEndDot(
                [
                  ...seriesFor('Followers (est.)', t.follower, 0.28, t, points, (p) => p.follower),
                  ...seriesFor('Non-followers (est.)', t.nonFollower, 0.2, t, points, (p) => p.nonFollower),
                  ...allViewsSeries(t, points),
                ],
                draw,
              ),
              splitMarks(t, { points, metaUpdates: data.metaUpdates, postedAt, ageKey, windowMin: cfg.windowMin, yMax: max as number }),
            ]
          : withEndDot(seriesFor('Views', t.nonFollower, 0.2, t, points, (p) => p.total), draw),
      };
    },
    [points, byX, stage, cfg, data.metaUpdates, postedAt, now, ageKey],
  );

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
              {hasAllViewsSteps(points) ? (
                <li className="inline-flex items-center gap-2">
                  <span aria-hidden className="size-2.5 rounded-full bg-ink-3" /> All views
                </li>
              ) : null}
              {hasProjectedSteps(points) ? (
                <li className="inline-flex items-center gap-2">
                  <span aria-hidden className="size-2.5 rounded-full border-[1.8px] border-ink-2 bg-surface box-border" /> Projected
                </li>
              ) : null}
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
              label={chartAriaLabel(stage, split, points)}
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
                      <th className="px-3 py-2 font-medium text-right">Views</th>
                      <th className="px-3 py-2 font-medium text-right">Followers (est.)</th>
                      <th className="px-3 py-2 font-medium text-right">Non-followers (est.)</th>
                      <th className="px-3 py-2 font-medium">Split</th>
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
                        <td className="px-3 py-1.5 text-right">{num(p.total)}</td>
                        <td className="px-3 py-1.5 text-right">{(p.split === 'projected' ? '~' : '') + num(p.follower)}</td>
                        <td className="px-3 py-1.5 text-right">{(p.split === 'projected' ? '~' : '') + num(p.nonFollower)}</td>
                        <td className="px-3 py-1.5 whitespace-nowrap">
                          <SplitCell p={p} updates={data.metaUpdates} now={now} />
                        </td>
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
