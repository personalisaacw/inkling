import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { useGoal } from '../api';
import { Button } from '../components/Button';
import { Skeleton } from '../components/Skeleton';
import { GoalSheet } from '../goal/GoalSheet';
import { segments, tileModel, type TileDay } from '../goal/goalModel';
import type { GoalResponse } from '../../shared/api-types';

const TILE = 'goal-tile tile p-5 col-span-2 lg:col-span-4';

function Segments({ total, target }: { total: number; target: number }) {
  const s = segments(total, target);
  if (s.kind === 'bar') {
    return (
      <div className="goal-bar" aria-hidden="true">
        <span style={{ width: `${s.fraction * 100}%` }} />
      </div>
    );
  }
  return (
    <div className="goal-segments" style={{ gap: s.gapPx }} aria-hidden="true">
      {Array.from({ length: s.count }, (_, i) => (
        <span key={i} data-filled={i < s.filled ? '' : undefined} />
      ))}
    </div>
  );
}

function DayCell({ day }: { day: TileDay }) {
  return (
    <li className="goal-day" data-today={day.today ? '' : undefined}>
      <span className="sr-only">{day.aria}</span>
      <span className="goal-dots" aria-hidden="true">
        {day.future ? <i className="goal-dot goal-dot-future" /> : null}
        {Array.from({ length: day.dots }, (_, i) => (
          <i key={i} className="goal-dot" />
        ))}
        {day.extra > 0 ? <b className="goal-extra">+{day.extra}</b> : null}
      </span>
      <span className="goal-letter" aria-hidden="true">
        {day.letter}
      </span>
    </li>
  );
}

function ActiveTile({ goal, onEdit }: { goal: GoalResponse; onEdit: () => void }) {
  const m = tileModel(goal);
  const target = goal.target;
  return (
    <>
      <div className="flex items-start justify-between gap-3">
        <h2 className="label !text-ink-2">
          <Link to="/goal" className="goal-link" aria-label={m.aria}>
            {m.label}
          </Link>
        </h2>
        <Button className="goal-edit" onClick={onEdit}>
          Edit goal
        </Button>
      </div>
      <div className="flex items-baseline justify-between gap-3 mt-1">
        <p className="metric text-[length:var(--text-metric)]">
          {m.metric}
          {m.unit ? <span className="metric-unit"> {m.unit}</span> : null}
        </p>
        <p className="text-sm text-ink-2 text-right">{m.sub}</p>
      </div>
      {m.kind === 'active' && target !== null ? <Segments total={goal.week.total} target={target} /> : null}
      {m.pendingLine ? <p className="text-sm text-ink-3 mt-2">{m.pendingLine}</p> : null}
      <ul className="goal-strip">
        {m.days.map((d) => (
          <DayCell key={d.dayName} day={d} />
        ))}
      </ul>
    </>
  );
}

export function GoalTile({ cardRef }: { cardRef?: React.Ref<HTMLElement> }) {
  const goal = useGoal();
  const [open, setOpen] = useState(false);

  if (!goal.data) {
    return (
      <section ref={cardRef} data-goal-tile data-tile="support" aria-label="Weekly posting goal" className={TILE}>
        {goal.isError ? (
          <div className="flex items-center justify-between gap-3">
            <p className="text-ink-2 text-sm">Goal unavailable: {goal.error.message}</p>
            <Button onClick={() => void goal.refetch()} disabled={goal.isFetching}>
              Retry
            </Button>
          </div>
        ) : (
          <div role="status">
            <span className="sr-only">Loading</span>
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-10 w-24 mt-3" />
            <Skeleton className="h-2 w-full mt-3" />
            <Skeleton className="h-10 w-full mt-4" />
          </div>
        )}
      </section>
    );
  }

  const m = tileModel(goal.data);
  return (
    <section ref={cardRef} data-goal-tile data-tile="support" aria-label="Weekly posting goal" className={TILE}>
      {m.kind === 'no_goal' ? (
        <>
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="label !text-ink-2">
                <Link to="/goal" className="goal-link" aria-label={m.aria}>
                  {m.label}
                </Link>
              </h2>
              <p className="text-sm text-ink-2 mt-2">{m.sub}</p>
            </div>
            <Button variant="primary" className="goal-set" onClick={() => setOpen(true)}>
              Set goal
            </Button>
          </div>
        </>
      ) : (
        <ActiveTile goal={goal.data} onEdit={() => setOpen(true)} />
      )}
      <GoalSheet open={open} onClose={() => setOpen(false)} goal={goal.data} />
    </section>
  );
}
