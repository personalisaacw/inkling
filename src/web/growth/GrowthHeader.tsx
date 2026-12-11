import type { Comparison, GrowthRange } from '../../shared/growth';
import { chipText } from '../../shared/growthCopy';

/** The sentence that answers "how am I doing?" and the comparison chip under it. Less than usual is neutral, never red. */
export function GrowthHeader({ sentence, comparison, range }: { sentence: string; comparison: Comparison; range: GrowthRange }) {
  const chip = chipText(comparison, range);
  const more = comparison !== null && comparison.kind === 'more';
  return (
    <div className="px-1">
      <p className="m-0 text-[1.25rem] leading-[1.3] font-[650] tracking-[-0.015em] text-ink text-balance">{sentence}</p>
      {chip ? (
        <span
          className={`mt-2 inline-block rounded-pill px-[9px] py-[3px] text-[11px] font-semibold ${more ? 'bg-signal-soft text-signal-text' : 'bg-ink/7 text-ink-2'}`}
        >
          {chip}
        </span>
      ) : null}
    </div>
  );
}
