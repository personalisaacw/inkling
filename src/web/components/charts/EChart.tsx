import { useEffect, useRef } from 'react';
import { echarts, type EChartsOption } from '../../charts/echarts';
import { readTheme, useColorScheme, type ChartTheme } from '../../charts/theme';

interface Props {
  build: (theme: ChartTheme) => EChartsOption;
  /** Accessible summary; the data is also available as a table next to the chart. */
  label: string;
  height: number | string;
}

/** Thin ECharts wrapper: sizes to its container, rebuilds when data or colour scheme change. */
export function EChart({ build, label, height }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const chart = useRef<ReturnType<typeof echarts.init> | null>(null);
  const scheme = useColorScheme();

  useEffect(() => {
    const el = box.current!;
    const c = echarts.init(el, undefined, { renderer: 'canvas' });
    chart.current = c;
    const ro = new ResizeObserver(() => c.resize());
    ro.observe(el);
    return () => {
      ro.disconnect();
      c.dispose();
      chart.current = null;
    };
  }, []);

  // `build` must be memoised by the caller. Data refreshes keep the user's zoom;
  // a colour-scheme change re-reads the CSS tokens.
  useEffect(() => {
    chart.current?.setOption(build(readTheme()), { replaceMerge: ['series'] });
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
