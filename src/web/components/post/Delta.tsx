import { deltaView } from '../../postView';

const ARROW_PATH = { up: 'M3 9l6-6M4.5 3H9v4.5', down: 'M3 3l6 6M9 4.5V9H4.5' } as const;

/** Percent against the average of earlier posts. Direction is shown by an arrow and screen-reader text, not colour alone. */
export function Delta({ deltaPct, n, onBand = false }: { deltaPct: number; n: number; onBand?: boolean }) {
  const v = deltaView(deltaPct);
  const color =
    v.dir === 'up'
      ? onBand
        ? 'text-band-good'
        : 'text-good'
      : v.dir === 'down'
        ? onBand
          ? 'text-band-bad'
          : 'text-bad'
        : onBand
          ? 'text-band-ink-2'
          : 'text-ink-2';
  return (
    <span className={`num inline-flex items-center gap-[3px] text-[0.8125rem] font-medium whitespace-nowrap ${color}`}>
      {v.dir === 'flat' ? null : (
        <svg
          className="size-3"
          viewBox="0 0 12 12"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d={ARROW_PATH[v.dir]} />
        </svg>
      )}
      {v.text}
      <span className="sr-only"> {v.sr(n)}</span>
    </span>
  );
}
