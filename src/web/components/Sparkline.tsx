import { downsample } from '../charts/downsample';

interface Props {
  points: { t: number; count: number }[];
  width?: number;
  height?: number;
  label: string;
}

/** Tiny inline trend line: 2px signal stroke, end marker, no axes. */
export function Sparkline({ points: raw, width = 160, height = 44, label }: Props) {
  const points = downsample(raw, 30);
  if (points.length < 2) {
    return <span className="text-sm text-ink-3">Collecting data</span>;
  }
  const pad = 7;
  const t0 = points[0].t;
  const t1 = points[points.length - 1].t;
  const lo = Math.min(...points.map((p) => p.count));
  const hi = Math.max(...points.map((p) => p.count));
  const x = (t: number) => pad + ((t - t0) / Math.max(1, t1 - t0)) * (width - pad * 2);
  const y = (c: number) => (hi === lo ? height / 2 : height - pad - ((c - lo) / (hi - lo)) * (height - pad * 2));
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)} ${y(p.count).toFixed(1)}`).join(' ');
  const last = points[points.length - 1];
  return (
    <svg role="img" aria-label={label} viewBox={`0 0 ${width} ${height}`} width={width} height={height} className="shrink-0">
      <path d={d} fill="none" stroke="var(--signal)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={x(last.t)} cy={y(last.count)} r={3.5} fill="var(--signal)" stroke="var(--paper)" strokeWidth={2} />
    </svg>
  );
}
