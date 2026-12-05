import type { ReactNode } from 'react';
import { formatCompact, formatExact } from '../format';
import { Icon, type IconName } from './Icon';

interface Props {
  label: string;
  /** Raw number (formatted compactly, exact value in title) or ready-made text. */
  value: number | string | null;
  icon?: IconName;
  hint?: ReactNode;
  size?: 'sm' | 'md' | 'hero';
}

export function MetricCard({ label, value, icon, hint, size = 'md' }: Props) {
  const text = typeof value === 'string' ? value : formatCompact(value);
  const title = typeof value === 'number' ? formatExact(value) : value === null ? 'No data' : undefined;
  return (
    <div className="min-w-0">
      <div className="label flex items-center gap-1.5">
        {icon ? <Icon name={icon} className="shrink-0 text-ink-2" /> : null}
        {label}
      </div>
      <div
        className={`metric mt-1 ${size === 'hero' ? 'text-[length:var(--text-hero)]' : size === 'sm' ? 'text-[1.5rem]' : 'text-[length:var(--text-metric)]'}`}
        title={title}
      >
        {text}
      </div>
      {hint ? <div className="text-sm text-ink-2 mt-1">{hint}</div> : null}
    </div>
  );
}
