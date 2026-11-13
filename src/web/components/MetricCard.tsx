import type { ReactNode } from 'react';
import { formatCompact, formatExact } from '../format';

interface Props {
  label: string;
  /** Raw number (formatted compactly, exact value in title) or ready-made text. */
  value: number | string | null;
  hint?: ReactNode;
  size?: 'sm' | 'md' | 'hero';
}

export function MetricCard({ label, value, hint, size = 'md' }: Props) {
  const text = typeof value === 'string' ? value : formatCompact(value);
  const title = typeof value === 'number' ? formatExact(value) : value === null ? 'No data' : undefined;
  return (
    <div className="min-w-0">
      <div className="label">{label}</div>
      <div
        className={`num font-semibold leading-[1.05] mt-1 ${size === 'hero' ? 'text-[length:var(--text-hero)]' : size === 'sm' ? 'text-[1.5rem]' : 'text-[length:var(--text-metric)]'}`}
        title={title}
      >
        {text}
      </div>
      {hint ? <div className="text-sm text-ink-2 mt-1">{hint}</div> : null}
    </div>
  );
}
