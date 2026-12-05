import type { ReactNode } from 'react';
import { formatCompact, formatExact } from '../format';
import { Icon, type IconName } from './Icon';
import { RollingNumber } from './RollingNumber';
import { Tooltip } from './Tooltip';

interface Props {
  label: string;
  /** Raw number (formatted compactly, exact value in a tooltip) or ready-made text. */
  value: number | string | null;
  icon?: IconName;
  hint?: ReactNode;
  size?: 'sm' | 'md' | 'hero';
  /** view-transition-name on the value, so the figure morphs into post detail. */
  transitionName?: string;
}

export function MetricCard({ label, value, icon, hint, size = 'md', transitionName }: Props) {
  const text = typeof value === 'string' ? value : formatCompact(value);
  const tip = typeof value === 'number' ? formatExact(value) : value === null ? 'No data' : undefined;
  const valueEl = (
    <div
      style={{
        ...(transitionName ? { viewTransitionName: transitionName } : {}),
        // Words ("No gaps") are not figures: the tight display tracking only suits digits.
        ...(typeof value === 'string' && /[a-z]/i.test(value) ? { letterSpacing: 'normal' } : {}),
      }}
      className={`metric mt-1 w-fit max-w-full ${size === 'hero' ? 'text-[length:var(--text-hero)]' : size === 'sm' ? 'text-[1.5rem]' : 'text-[length:var(--text-metric)]'}`}
    >
      {size === 'hero' && typeof value !== 'string' ? <RollingNumber value={value} /> : text}
    </div>
  );
  return (
    <div className="min-w-0">
      <div className="label flex items-center gap-1.5">
        {icon ? <Icon name={icon} className="shrink-0 text-ink-2" /> : null}
        {label}
      </div>
      {tip ? <Tooltip content={tip}>{valueEl}</Tooltip> : valueEl}
      {hint ? <div className="text-sm text-ink-2 mt-1">{hint}</div> : null}
    </div>
  );
}
