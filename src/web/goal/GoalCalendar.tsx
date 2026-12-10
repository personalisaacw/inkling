import { Link, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useGoal, useGoalMonth } from '../api';
import { Button } from '../components/Button';
import { QueryError } from '../components/QueryError';
import { Skeleton } from '../components/Skeleton';
import type { DaySummary, GoalMonthResponse, WeekSummary } from '../../shared/api-types';
import { GoalSheet } from './GoalSheet';
import { dayAria, goalButtonLabel, monthTitle, tintOf, weekResult, weekStatusWords } from './goalModel';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const dateNum = (d: string) => String(Number(d.slice(8, 10)));
const shortWeek = (start: string) => `${dateNum(start)} ${MONTHS[Number(start.slice(5, 7)) - 1]}`;

function Chevron({ dir }: { dir: 'left' | 'right' }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={dir === 'left' ? 'm15 18-6-6 6-6' : 'm9 18 6-6-6-6'} />
    </svg>
  );
}

function Metric({ label, value, unit }: { label: string; value: number; unit?: string }) {
  return (
    <div className="min-w-0">
      <p className="label">{label}</p>
      <p className="metric text-[length:var(--text-metric)] mt-1">
        {value}
        {unit ? <span className="metric-unit"> {unit}</span> : null}
      </p>
    </div>
  );
}

function DayCell({ day }: { day: DaySummary }) {
  return (
    <td
      className="cal-day"
      data-tint={tintOf(day.count)}
      data-today={day.today ? '' : undefined}
      data-future={day.future ? '' : undefined}
      data-tracked={String(day.tracked)}
      data-out={day.inMonth ? undefined : ''}
    >
      <span className="sr-only">{dayAria(day)}</span>
      <span className="cal-date" aria-hidden="true">
        {dateNum(day.date)}
      </span>
      {day.count > 0 ? (
        <span className="cal-count num" aria-hidden="true">
          {day.count}
        </span>
      ) : null}
    </td>
  );
}

function WeekResult({ week }: { week: WeekSummary }) {
  const r = weekResult(week);
  return (
    <td className="cal-week" data-week-result data-status={week.status}>
      <span className="sr-only">{r.aria}</span>
      {r.pill ? (
        <span className="cal-pill" aria-hidden="true">
          {r.pill}
        </span>
      ) : null}
      {r.text ? (
        <>
          <span className="cal-long num" aria-hidden="true">
            {r.text}
          </span>
          <span className="cal-short num" aria-hidden="true">
            {r.short}
          </span>
        </>
      ) : null}
    </td>
  );
}

function GridTable({ weeks }: { weeks: WeekSummary[] }) {
  return (
    <table className="cal-table" data-view="grid">
      <caption className="sr-only">Posts per day, with a result for each week</caption>
      <thead>
        <tr>
          {DAYS.map((d) => (
            <th key={d} scope="col" className="label">
              <span className="sr-only">{d}</span>
              <span aria-hidden="true">{d.slice(0, 3)}</span>
            </th>
          ))}
          <th scope="col" className="label cal-week-head">
            Week
          </th>
        </tr>
      </thead>
      <tbody>
        {weeks.map((w) => (
          <tr key={w.start}>
            {w.days.map((d) => (
              <DayCell key={d.date} day={d} />
            ))}
            <WeekResult week={w} />
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ListTable({ weeks }: { weeks: WeekSummary[] }) {
  return (
    <table className="cal-list" data-view="table">
      <caption className="sr-only">Posts per day and result for each week</caption>
      <thead>
        <tr>
          <th scope="col">Week</th>
          {DAYS.map((d) => (
            <th key={d} scope="col" className="cal-num">
              <span className="sr-only">{d}</span>
              <span aria-hidden="true">{d[0]}</span>
            </th>
          ))}
          <th scope="col" className="cal-num">
            Total
          </th>
          <th scope="col" className="cal-num">
            Target
          </th>
          <th scope="col">Status</th>
        </tr>
      </thead>
      <tbody>
        {weeks.map((w) => (
          <tr key={w.start}>
            <th scope="row">
              <span className="sr-only">{weekResult(w).aria.split(':')[0]}</span>
              <span aria-hidden="true">{shortWeek(w.start)}</span>
            </th>
            {w.days.map((d) => (
              <td key={d.date} className="cal-num num" data-muted={d.inMonth ? undefined : ''}>
                {d.count}
              </td>
            ))}
            <td className="cal-num num">{w.total}</td>
            <td className="cal-num num">{w.target ?? '–'}</td>
            <td>{weekStatusWords(w)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Legend({ showNotTracked, table, onToggle }: { showNotTracked: boolean; table: boolean; onToggle: () => void }) {
  return (
    <div className="cal-legend text-sm text-ink-2">
      {table ? null : (
        <>
          <span>
            <i className="cal-swatch" data-tint="0" aria-hidden="true" /> No posts
          </span>
          <span>
            <i className="cal-swatch" data-tint="1" aria-hidden="true" /> 1 post
          </span>
          <span>
            <i className="cal-swatch" data-tint="2" aria-hidden="true" /> 2 or more
          </span>
          {showNotTracked ? (
            <span>
              <i className="cal-swatch" data-tracked="false" aria-hidden="true" /> Not tracked: before the first full week of capture
            </span>
          ) : null}
        </>
      )}
      <button type="button" className="cal-toggle" onClick={onToggle}>
        {table ? 'Show as calendar' : 'Show as table'}
      </button>
    </div>
  );
}

function CalendarSkeleton() {
  return (
    <div role="status">
      <span className="sr-only">Loading</span>
      <Skeleton className="h-7 w-48" />
      <div className="flex gap-8 mt-5">
        <Skeleton className="h-12 w-28" />
        <Skeleton className="h-12 w-28" />
        <Skeleton className="h-12 w-28" />
      </div>
      <div className="grid gap-1 mt-6">
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} className="h-12 w-full" />
        ))}
      </div>
    </div>
  );
}

function Body({ data }: { data: GoalMonthResponse }) {
  const [table, setTable] = useState(false);
  const notTracked = data.weeks.some((w) => w.days.some((d) => !d.tracked));
  return (
    <>
      <div className="cal-metrics">
        <Metric label="Weeks met in a row" value={data.streak} />
        <Metric label="Posts this month" value={data.summary.posts} />
        <Metric label="Weeks met this month" value={data.summary.weeksMet} unit={`of ${data.summary.weeksCounted} finished`} />
      </div>
      {table ? <ListTable weeks={data.weeks} /> : <GridTable weeks={data.weeks} />}
      <Legend showNotTracked={notTracked} table={table} onToggle={() => setTable((t) => !t)} />
    </>
  );
}

export function GoalCalendar({ month }: { month: string | undefined }) {
  const q = useGoalMonth(month);
  const goal = useGoal();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const data = q.data;
  const go = (m: string | null) => m && void navigate({ to: '/goal', search: { m } });

  if (q.isError && !data) return <QueryError error={q.error} onRetry={() => void q.refetch()} retrying={q.isFetching} />;

  return (
    <section className="goal-cal" aria-label="Posting calendar">
      <Link to="/" className="cal-home">
        <span aria-hidden="true">←</span> Home
      </Link>
      <div className="tile cal-card">
        {!data ? (
          <CalendarSkeleton />
        ) : (
          <>
            <div className="cal-head">
              <div className="cal-title">
                <button type="button" className="cal-step" aria-label="Previous month" disabled={!data.prev} onClick={() => go(data.prev)}>
                  <Chevron dir="left" />
                </button>
                <h1>{monthTitle(data.month)}</h1>
                <button type="button" className="cal-step" aria-label="Next month" disabled={!data.next} onClick={() => go(data.next)}>
                  <Chevron dir="right" />
                </button>
              </div>
              {goal.data ? (
                <Button className="cal-goal" onClick={() => setOpen(true)}>
                  {goalButtonLabel(goal.data)}
                </Button>
              ) : null}
            </div>
            <Body data={data} />
          </>
        )}
      </div>
      {goal.data ? <GoalSheet open={open} onClose={() => setOpen(false)} goal={goal.data} /> : null}
    </section>
  );
}
