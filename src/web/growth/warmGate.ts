// Which of Growth's charts the background warm-up has let mount. In the phone shell the Growth page's tree mounts
// first and each chart follows in its own queue job (a chart's construction is the heaviest part of the page, and
// two of them in one task would be one long frame). Outside the shell nothing is gated.
import { useContext, useSyncExternalStore } from 'react';
import { TabContext } from '../swipe/activity';

/** The charts GrowthPage renders: the follower line. Keep in step with the page; the warm-up plans one job per chart. */
export const GROWTH_CHARTS = 1;

let ready = 0;
const listeners = new Set<() => void>();

export function chartsReady(): number {
  return ready;
}

/** Lets chart `i` (0-based) and every earlier one mount. */
export function markChartReady(i: number): void {
  if (ready > i) return;
  ready = i + 1;
  for (const l of [...listeners]) l();
}

export function markAllChartsReady(): void {
  markChartReady(GROWTH_CHARTS - 1);
}

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};

/** True when chart `i` may mount: always outside the phone shell, else once the warm-up (or the page being shown) says so. */
export function useChartReady(i: number): boolean {
  const tab = useContext(TabContext);
  const n = useSyncExternalStore(subscribe, chartsReady, chartsReady);
  return tab === null || n > i;
}
