import { useEffect, useState } from 'react';
import { BottomSheet } from '../components/BottomSheet';
import { Button } from '../components/Button';
import { deviceTimeZone, useSaveGoal } from '../api';
import type { GoalResponse } from '../../shared/api-types';
import { sheetHelper } from './goalModel';

interface Props {
  open: boolean;
  onClose: () => void;
  goal: GoalResponse;
}

const MIN = 1;
const MAX = 21;
const clamp = (n: number) => Math.min(MAX, Math.max(MIN, Math.round(n)));

function zones(current: string): string[] {
  const list = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [];
  return list.includes(current) ? list : [current, ...list];
}

export function GoalSheet({ open, onClose, goal }: Props) {
  const initialTz = goal.timeZone ?? deviceTimeZone();
  const [target, setTarget] = useState(goal.pending?.target ?? goal.target ?? 3);
  const [tz, setTz] = useState(initialTz);
  const save = useSaveGoal();

  // Reset the form each time the sheet opens, not on every background refetch.
  useEffect(() => {
    if (!open) return;
    setTarget(goal.pending?.target ?? goal.target ?? 3);
    setTz(goal.timeZone ?? deviceTimeZone());
    save.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const valid = Number.isInteger(target) && target >= MIN && target <= MAX;
  const step = 'inline-flex items-center justify-center size-11 rounded-control border border-line text-lg font-semibold text-ink cursor-pointer disabled:opacity-40 disabled:cursor-default';

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    save.mutate({ target, timeZone: tz }, { onSuccess: onClose });
  };

  return (
    <BottomSheet open={open} onClose={onClose} title="Weekly posting goal" hideDone>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <div className="flex items-center gap-2">
          <button type="button" className={step} aria-label="Decrease goal" disabled={target <= MIN} onClick={() => setTarget(clamp((Number.isNaN(target) ? 1 : target) - 1))}>
            −
          </button>
          <input
            type="number"
            inputMode="numeric"
            min={MIN}
            max={MAX}
            step={1}
            value={Number.isNaN(target) ? '' : target}
            aria-label="Posts per week"
            onChange={(e) => setTarget(e.target.value === '' ? NaN : Number(e.target.value))}
            className="w-20 min-h-11 text-center text-xl font-semibold tabular-nums bg-transparent text-ink border border-line rounded-control"
          />
          <button type="button" className={step} aria-label="Increase goal" disabled={target >= MAX} onClick={() => setTarget(clamp((Number.isNaN(target) ? 1 : target) + 1))}>
            +
          </button>
          <span className="text-sm text-ink-2">posts per week</span>
        </div>
        {!valid && <p className="text-sm text-ink-2">Enter a number from 1 to 21.</p>}
        <label className="flex flex-col gap-1 text-sm text-ink-2">
          Time zone
          <select
            value={tz}
            onChange={(e) => setTz(e.target.value)}
            className="min-h-11 px-2 bg-transparent text-ink border border-line rounded-control"
          >
            {zones(tz).map((z) => (
              <option key={z} value={z}>
                {z}
              </option>
            ))}
          </select>
        </label>
        <p className="text-sm text-ink-2">Changing the time zone regroups all past posts into that zone&apos;s days and weeks.</p>
        <p className="text-sm text-ink-2">{sheetHelper(goal, valid ? target : MIN)}</p>
        {save.error && (
          <p role="alert" style={{ color: 'var(--bad)' }}>
            {save.error.message}
          </p>
        )}
        <div className="flex gap-2">
          <Button type="submit" variant="primary" disabled={save.isPending || !valid}>
            {save.isPending ? 'Saving…' : 'Save'}
          </Button>
          <Button type="button" onClick={onClose} disabled={save.isPending}>
            Cancel
          </Button>
        </div>
      </form>
    </BottomSheet>
  );
}
