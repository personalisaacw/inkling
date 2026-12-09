import { useState, type ReactNode } from 'react';
import type { PostDetail } from '../../../shared/api-types';
import { BREAKOUT_MULTIPLIER } from '../../../shared/metrics';
import { formatPercent } from '../../format';
import { paceRow, ratioRow, sharesSavesRow, type Verdict } from '../../post/driving';
import { BottomSheet } from '../BottomSheet';
import { InfoIcon } from './ViewsOverTime';

const one = (n: number) => n.toFixed(1);
const two = (n: number) => n.toFixed(2);

function Row({ name, value, verdict, note, plain = false }: { name: string; value: ReactNode; verdict?: 'Faster' | 'Slower' | Verdict | null; note?: string | null; plain?: boolean }) {
  const up = verdict === 'Faster' || verdict === 'Higher';
  return (
    <div className="flex items-center gap-3 min-h-[58px] border-t border-line first:border-t-0">
      <dt className="text-[15px]">{name}</dt>
      <dd className={`num m-0 ml-auto text-right ${plain ? 'text-[15px] font-normal' : 'text-[17px] font-bold'}`}>
        {value}
        {note ? <span className="block text-[13px] font-medium text-ink-2">{note}</span> : null}
        {verdict ? (
          <span className="block text-[13px] font-medium" style={{ color: up ? 'var(--signal-text)' : 'var(--ink-2)' }}>
            {verdict}
          </span>
        ) : null}
      </dd>
    </div>
  );
}

const DASH = <span className="text-ink-3">–</span>;

export function DrivingPanel({ data }: { data: PostDetail }) {
  const [sheet, setSheet] = useState(false);
  const { traction: t, previous, post } = data;
  const pace = paceRow(data.pace);
  // Cold start (no ratio yet): a plain sentence at body size, not a bold figure. Number and unit never split.
  const coldStart = data.pace !== null && data.pace.ratio === null;
  const latest = post.latest;
  const ss = latest ? sharesSavesRow(latest, previous) : { value: null, verdict: null };
  const reach = latest ? ratioRow(latest, previous) : { value: null, verdict: null };
  return (
    <section className="tile p-4 sm:p-5 min-w-0" aria-labelledby="drv-heading" data-testid="driving-panel">
      <h2 id="drv-heading" className="text-[17px] font-semibold flex items-center gap-1">
        What's driving it
        <button
          type="button"
          onClick={() => setSheet(true)}
          aria-label="About these numbers"
          className="inline-flex items-center justify-center size-11 -my-2 rounded-pill text-ink-3 hover:text-ink"
        >
          <InfoIcon />
        </button>
      </h2>
      <p className="m-0 mt-0.5 mb-1 text-sm text-ink-2">Compared with your usual post at the same age.</p>
      <dl className="m-0">
        <Row
          name="Pace"
          value={pace.value === '–' ? DASH : coldStart ? pace.value.replace(/(\d) (min|h)\b/g, '$1\u00A0$2') : pace.value}
          verdict={pace.verdict}
          note={pace.note}
          plain={coldStart}
        />
        <Row name="Breakout minute" value={t.breakoutMinute === null ? DASH : `Min ${t.breakoutMinute}`} />
        <Row name="Non-follower share" value={t.nonFollowerShare === null ? DASH : formatPercent(t.nonFollowerShare)} />
        <Row name="Shares + saves per 100 views" value={ss.value === null ? DASH : one(ss.value)} verdict={ss.verdict} />
        <Row name="Reach / views" value={reach.value === null ? DASH : two(reach.value)} verdict={reach.verdict} />
        <Row name="Follows per 1k non-follower views" value={t.followsPer1kNonFollower === null ? DASH : one(t.followsPer1kNonFollower)} />
      </dl>
      <BottomSheet open={sheet} onClose={() => setSheet(false)} title="What's driving it">
        <p><b className="text-ink">Pace</b>: views in the latest stretch (15 min in hour 1, 1 h to 12 h, 6 h after) vs the median your earlier posts got in that same stretch.</p>
        <p><b className="text-ink">Breakout minute</b>: first minute views jumped to {BREAKOUT_MULTIPLIER}× the recent average (10+ views).</p>
        <p><b className="text-ink">Non-follower share</b>: share of first-hour views from people who don't follow you, estimated.</p>
        <p><b className="text-ink">Higher / Lower</b>: compared with your usual post at the same age.</p>
      </BottomSheet>
    </section>
  );
}
