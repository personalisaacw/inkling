import { formatExact } from '../../format';
import { vtName } from '../../motion';
import { METRIC_LABEL, bandSize, type MetricView } from '../../postView';
import { Delta } from './Delta';

const DESKTOP_SIZE = { lg: 'lg:text-[2rem]', md: 'lg:text-[1.5rem]', sm: 'lg:text-[1.125rem]' } as const;

/** The Simple view: one light tile, one row per metric below lg, one row of columns from lg. */
export function StatsBand({ metrics, postId }: { metrics: MetricView[]; postId?: string }) {
  const values = metrics.map((m) => formatExact(m.value));
  const sizeClass = DESKTOP_SIZE[bandSize(values)];
  return (
    <section
      aria-label="Stats"
      data-shared
      className="mt-4 tile text-ink px-[18px] py-1.5 lg:grid lg:px-2 lg:pt-[22px] lg:pb-5"
      style={{ gridTemplateColumns: `repeat(${metrics.length}, minmax(0, 1fr))` }}
    >
      {metrics.map((m, i) => {
        const value = values[i];
        return (
          <div
            key={m.key}
            className="flex items-center min-h-11 border-b border-line last:border-b-0 lg:flex-col lg:items-start lg:min-h-0 lg:min-w-0 lg:border-b-0 lg:border-l lg:px-3 lg:first:border-l-0"
          >
            <span className="min-w-0 flex-1 max-lg:truncate text-[0.9375rem] lg:order-2 lg:flex-none lg:mt-1.5 lg:text-[0.8125rem] lg:text-ink-2">
              {METRIC_LABEL[m.key]}
            </span>
            <span className="min-w-16 shrink-0 flex justify-end pl-2 lg:order-3 lg:min-w-0 lg:pl-0 lg:mt-1.5 lg:min-h-5">
              {m.cmp ? <Delta deltaPct={m.cmp.deltaPct} n={m.cmp.n} /> : null}
            </span>
            <span
              style={postId && m.key === 'views' ? { viewTransitionName: vtName('vv', postId) } : undefined}
              className={`num min-w-[68px] shrink-0 pl-3 text-right text-[1.0625rem] font-semibold lg:order-1 lg:min-w-0 lg:pl-0 lg:text-left lg:leading-[1.05] ${sizeClass}`}
            >
              {value}
            </span>
          </div>
        );
      })}
    </section>
  );
}
