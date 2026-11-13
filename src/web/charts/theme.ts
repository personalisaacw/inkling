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

/** Diagonal-hatch tile used for flagged minutes. */
export function hatchPattern(color: string, dir: 'up' | 'down'): { image: HTMLCanvasElement; repeat: 'repeat' } {
  const size = 8;
  const c = document.createElement('canvas');
  c.width = size * 2;
  c.height = size * 2;
  const g = c.getContext('2d')!;
  g.scale(2, 2);
  g.strokeStyle = color;
  g.lineWidth = 1;
  g.globalAlpha = 0.55;
  g.beginPath();
  if (dir === 'up') {
    g.moveTo(0, size);
    g.lineTo(size, 0);
    g.moveTo(-1, 1);
    g.lineTo(1, -1);
    g.moveTo(size - 1, size + 1);
    g.lineTo(size + 1, size - 1);
  } else {
    g.moveTo(0, 0);
    g.lineTo(size, size);
    g.moveTo(-1, size - 1);
    g.lineTo(1, size + 1);
    g.moveTo(size - 1, -1);
    g.lineTo(size + 1, 1);
  }
  g.stroke();
  return { image: c, repeat: 'repeat' };
}

/** CSS equivalent of the hatch, for legend swatches. */
export function hatchCss(dir: 'up' | 'down'): string {
  return `repeating-linear-gradient(${dir === 'up' ? '45deg' : '135deg'}, var(--ink-3) 0 1px, transparent 1px 5px)`;
}
