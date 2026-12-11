import type { DayRow } from '../../shared/growth';
import { useState } from 'react';
import { SHEET, shortDate, TABLE_HIDE, TABLE_SHOW } from '../../shared/growthCopy';
import { Chevron } from '../components/Chevron';
import { BottomSheet } from '../components/BottomSheet';
import { formatExact } from '../format';

const MINUS = '−';

function signed(change: number | null): string {
  if (change === null) return '–';
  if (change === 0) return '0';
  return `${change > 0 ? '+' : MINUS}${formatExact(Math.abs(change))}`;
}

/** The "More" sheet: how we know, what we can't know, and every day as a table. */
export function GrowthSheet({
  open,
  onClose,
  days,
  hasRebuilt,
  firstRecordedAt,
  tz,
}: {
  open: boolean;
  onClose: () => void;
  days: DayRow[];
  hasRebuilt: boolean;
  firstRecordedAt: number | null;
  tz: string;
}) {
  const [tableOpen, setTableOpen] = useState(false);
  const sections = [...SHEET.sections, ...(hasRebuilt && firstRecordedAt !== null ? [SHEET.rebuilt(shortDate(firstRecordedAt, tz))] : [])];
  return (
    <BottomSheet open={open} onClose={onClose} title={SHEET.title}>
      {sections.map((s) => (
        <p key={s.heading}>
          <b className="text-ink">{s.heading}.</b> {s.body}
        </p>
      ))}
      <details open={tableOpen} onToggle={(e) => setTableOpen(e.currentTarget.open)}>
        <summary className="min-h-11 flex items-center gap-1.5 cursor-pointer text-ink list-none [&::-webkit-details-marker]:hidden">
          {tableOpen ? TABLE_HIDE : TABLE_SHOW}
          <Chevron className={`transition-transform duration-150 motion-reduce:transition-none ${tableOpen ? 'rotate-90' : ''}`} />
        </summary>
        <table className="num w-full border-collapse text-[13px] mt-2">
          <thead>
            <tr className="text-left">
              <th className="py-1.5 px-1 font-medium">Date</th>
              <th className="py-1.5 px-1 font-medium text-right">Followers</th>
              <th className="py-1.5 px-1 font-medium text-right">Change</th>
            </tr>
          </thead>
          <tbody>
            {days.map((d) => (
              <tr key={d.date} className="border-t border-line">
                <td className="py-1.5 px-1">
                  {shortDate(Date.parse(`${d.date}T12:00:00Z`), 'UTC')}
                  {d.rebuilt ? <span className="text-ink-3"> · rebuilt</span> : null}
                </td>
                <td className="py-1.5 px-1 text-right">{formatExact(d.followers)}</td>
                <td className="py-1.5 px-1 text-right">{signed(d.change)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </BottomSheet>
  );
}
