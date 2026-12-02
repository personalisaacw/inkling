import { formatExact } from '../../format';
import { GRID_LABEL, type MetricView, type Range } from '../../postView';
import { Delta } from './Delta';

const W = 160;
const LINE_H = 26;
const BAR_H = 40;
const GAP = 10;
const TOP = LINE_H + GAP;

function pts(values: number[]): string {
  const min = Math.min(...values);
  const span = Math.max(...values) - min;
  return values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * W;
      const y = span === 0 ? LINE_H / 2 : LINE_H - ((v - min) / span) * (LINE_H - 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
}

/** This post's value since posting (line), then one bar per earlier post with this post last, and the average as a dashed line. */
function CellChart({ m }: { m: MetricView }) {
  const n = m.bars.length;
  const all = [...m.bars, m.value];
  const max = Math.max(...all, 1);
  const step = W / (n + 1);
  const bw = step * 0.68;
  const label =
    n === 0
      ? `${GRID_LABEL[m.key]}: trend since posting`
      : `${GRID_LABEL[m.key]}: trend since posting, then the last ${n} posts and this post`;
  return (
    <svg
      className="block w-full mt-2 overflow-visible"
      viewBox={`0 0 ${W} ${n === 0 ? LINE_H : TOP + BAR_H}`}
      preserveAspectRatio="none"
      role="img"
      aria-label={label}
    >
      {m.line.length > 1 ? (
        <polyline points={pts(m.line)} fill="none" stroke="var(--ink)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
      ) : null}
      {n === 0
        ? null
        : all.map((x, j) => {
            const h = Math.max(2, (x / max) * BAR_H);
            const mine = j === n;
            return (
              <rect
                key={j}
                x={(j * step + (step - bw) / 2).toFixed(1)}
                y={(TOP + BAR_H - h).toFixed(1)}
                width={bw}
                height={h.toFixed(1)}
                rx={n > 5 ? 1 : 2}
                fill={mine ? 'var(--accent)' : 'var(--ink-3)'}
                opacity={mine ? 1 : 0.38}
              />
            );
          })}
      {m.cmp ? (
        <line
          x1="0"
          x2={W}
          y1={(TOP + BAR_H - (m.cmp.avg / max) * BAR_H).toFixed(1)}
          y2={(TOP + BAR_H - (m.cmp.avg / max) * BAR_H).toFixed(1)}
          stroke="var(--ink-2)"
          strokeDasharray="3 3"
          strokeWidth="1"
          vectorEffect="non-scaling-stroke"
        />
      ) : null}
    </svg>
  );
}

function RangeSwitch({ range, onRange }: { range: Range; onRange: (r: Range) => void }) {
  const btn = (r: Range, text: string) => (
    <button
      type="button"
      aria-pressed={range === r}
      onClick={() => onRange(r)}
      className={`min-h-11 px-3.5 rounded-[6px] text-[0.8125rem] font-medium cursor-pointer ${
        range === r ? 'bg-ink text-paper' : 'text-ink-2 hover:text-ink'
      }`}
    >
      {text}
    </button>
  );
  return (
    <div role="group" aria-label="Compare with" className="mt-4 inline-flex p-0.5 border border-line rounded-control bg-surface">
      {btn(5, 'Last 5 posts')}
      {btn(15, 'Last 15 posts')}
    </div>
  );
}

export function MetricGrid({ metrics, range, onRange }: { metrics: MetricView[]; range: Range; onRange: (r: Range) => void }) {
  const total = metrics.length;
  const lastRow = (i: number, cols: number) => i >= total - (total % cols || cols);
  // Six metrics fill two rows of three at lg; any other count uses four columns.
  const lg = total === 6 ? 3 : 4;
  return (
    <section aria-label="Metrics compared">
      <RangeSwitch range={range} onRange={onRange} />
      <div className={`mt-2 grid grid-cols-2 ${lg === 3 ? 'lg:grid-cols-3' : 'lg:grid-cols-4'} bg-surface border border-line rounded-panel overflow-hidden`}>
        {metrics.map((m, i) => {
          const edge = [
            (i + 1) % 2 === 0 ? 'border-r-0' : 'border-r',
            (i + 1) % lg === 0 ? 'lg:border-r-0' : 'lg:border-r',
            lastRow(i, 2) ? 'border-b-0' : 'border-b',
            lastRow(i, lg) ? 'lg:border-b-0' : 'lg:border-b',
          ].join(' ');
          return (
            <div key={m.key} className={`min-w-0 border-line px-3.5 pt-3 pb-2.5 lg:px-[18px] lg:pt-4 lg:pb-3.5 ${edge}`}>
              <div className="flex justify-between items-baseline gap-1.5">
                <span className="label whitespace-nowrap overflow-hidden text-ellipsis">{GRID_LABEL[m.key]}</span>
                {m.cmp ? <Delta deltaPct={m.cmp.deltaPct} n={m.cmp.n} /> : null}
              </div>
              <div className="num mt-0.5 text-[1.375rem] font-semibold leading-[1.15] lg:text-[1.75rem]">{formatExact(m.value)}</div>
              <div className="text-xs text-ink-2">
                {m.cmp ? (
                  <>
                    avg of last {m.cmp.n}: <span className="num">{formatExact(Math.round(m.cmp.avg))}</span>
                  </>
                ) : (
                  'No earlier posts to compare'
                )}
              </div>
              <CellChart m={m} />
              {m.cmp ? (
                <div className="flex justify-between text-xs text-ink-3 mt-[3px]">
                  <span>last {m.cmp.n} posts</span>
                  <span>this post</span>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </section>
  );
}
