import type { Quality } from '../../shared/types';

type Tone = 'good' | 'warn' | 'bad' | 'neutral' | 'signal';

export type HealthKind = 'ok' | 'error' | 'demo' | 'live' | 'tracking' | 'complete';

const QUALITY: Record<Quality, [string, Tone]> = {
  ok: ['OK', 'good'],
  baseline_missing: ['No baseline', 'warn'],
  no_account_data: ['No account data', 'warn'],
  gap: ['Gap', 'warn'],
  overlap: ['Overlaps another post', 'warn'],
};

const HEALTH: Record<HealthKind, [string, Tone]> = {
  ok: ['Capture healthy', 'good'],
  error: ['Capture error', 'bad'],
  demo: ['Demo data', 'neutral'],
  live: ['Live', 'signal'],
  tracking: ['Tracking', 'neutral'],
  complete: ['Complete', 'good'],
};

const TONE: Record<Tone, string> = {
  good: 'text-good',
  warn: 'text-warn',
  bad: 'text-bad',
  neutral: 'text-ink-2',
  signal: 'text-signal-text',
};

type Props =
  | { kind: 'quality'; value: Quality; label?: string }
  | { kind: 'health'; value: HealthKind; label?: string };

export function StatusBadge(props: Props) {
  const [text, tone] = props.kind === 'quality' ? QUALITY[props.value] : HEALTH[props.value];
  return (
    <span className={`inline-flex items-center gap-1.5 text-sm font-medium whitespace-nowrap ${TONE[tone]}`}>
      <span aria-hidden className="size-2 rounded-full bg-current" />
      {props.label ?? text}
    </span>
  );
}
