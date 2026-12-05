import { useEffect, useRef } from 'react';
import { DrawGate } from '../../charts/drawGate';
import { echarts, type EChartsOption } from '../../charts/echarts';
import { readTheme, useColorScheme, type ChartTheme } from '../../charts/theme';
import { prefersReducedMotion } from '../../motion';

interface Props {
  /** `draw` is true only for the first option of a new chart (and never under reduced motion). */
  build: (theme: ChartTheme, draw: boolean) => EChartsOption;
  /** Accessible summary; the data is also available as a table next to the chart. */
  label: string;
  height: number | string;
}

/**
 * Thin ECharts wrapper: sizes to its container, rebuilds when data or colour scheme change.
 * Draw-in belongs to the chart instance: the gate is reset when the chart is created, so a remount
 * (stage change via `key`, StrictMode's second init) draws in and polling updates never do.
 */
export function EChart({ build, label, height }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const chart = useRef<ReturnType<typeof echarts.init> | null>(null);
  const gate = useRef(new DrawGate());
  const fade = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const scheme = useColorScheme();

  useEffect(() => {
    const el = box.current!;
    const c = echarts.init(el, undefined, { renderer: 'canvas' });
    chart.current = c;
    gate.current.reset();
    const ro = new ResizeObserver(() => c.resize());
    ro.observe(el);
    return () => {
      ro.disconnect();
      clearTimeout(fade.current);
      c.dispose();
      chart.current = null;
    };
  }, []);

  // `build` must be memoised by the caller. Data refreshes keep the user's zoom;
  // a colour-scheme change re-reads the CSS tokens.
  useEffect(() => {
    const c = chart.current;
    if (!c) return;
    clearTimeout(fade.current);
    const theme = readTheme();
    const draw = gate.current.take(prefersReducedMotion());
    // While drawing, the area starts hidden (build sets opacity 0) and fades in once the line is half drawn.
    c.setOption(build(theme, draw), { replaceMerge: ['series'] });
    if (draw) {
      fade.current = setTimeout(() => {
        const full = build(theme, false).series as { areaStyle?: unknown }[];
        c.setOption({ animation: true, animationDurationUpdate: 300, series: full.map((s) => ({ areaStyle: s.areaStyle })) });
      }, 300);
    }
  }, [build, scheme]);

  return (
    <div
      ref={box}
      role="img"
      aria-label={label}
      data-scheme={scheme}
      style={{ height, touchAction: 'pan-y', overflow: 'hidden' }}
      className="w-full"
    />
  );
}
