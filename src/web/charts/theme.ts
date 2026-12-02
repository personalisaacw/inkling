import { useSyncExternalStore } from 'react';

/** Chart colours, read from the CSS custom properties so light and dark both work. */
export interface ChartTheme {
  surface: string;
  ink: string;
  ink2: string;
  ink3: string;
  line: string;
  follower: string;
  nonFollower: string;
  font: string;
}

export function readTheme(): ChartTheme {
  const cs = getComputedStyle(document.documentElement);
  const v = (name: string) => cs.getPropertyValue(name).trim();
  return {
    surface: v('--surface'),
    ink: v('--ink'),
    ink2: v('--ink-2'),
    ink3: v('--ink-3'),
    line: v('--line'),
    follower: v('--series-follower'),
    nonFollower: v('--series-nonfollower'),
    font: cs.fontFamily,
  };
}

const query = '(prefers-color-scheme: dark)';

function subscribe(cb: () => void) {
  const mq = window.matchMedia(query);
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
}

/** 'dark' | 'light'; changes trigger a re-render so charts rebuild with the new tokens. */
export function useColorScheme(): 'dark' | 'light' {
  return useSyncExternalStore(
    subscribe,
    () => (window.matchMedia(query).matches ? 'dark' : 'light'),
    () => 'light',
  );
}
