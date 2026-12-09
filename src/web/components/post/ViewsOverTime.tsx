import { useEffect, useMemo, useRef, useState } from 'react';
import type { PostDetail } from '../../../shared/api-types';
import {
  WINDOW_ORDER,
  captures,
  defaultWindow,
  findGaps,
  resample,
  unlockedWindows,
  type ChartView,
  type WindowKey,
} from '../../../shared/viewsSeries';
import { formatAge } from '../../charts/readout';
import { clockTime } from '../../charts/splitSource';
import { plottedFor } from '../../charts/viewsOption';
import { useFlags } from '../../flags';
import { formatEstimate, formatExact } from '../../format';
import { BottomSheet } from '../BottomSheet';
import { ViewsChart } from '../charts/ViewsChart';
import { SegmentedControl } from '../SegmentedControl';

const MIN_MS = 60_000;
const HINT_FLAG = 'gap-hint';

interface Props {
  data: PostDetail;
  now: number;
}


export function InfoIcon() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <circle cx="8" cy="8" r="6.25" />
      <path d="M8 7.25v3.5" />
      <circle cx="8" cy="5" r="0.4" fill="currentColor" />
    </svg>
  );
}

function Key({ label, color, dashed = false }: { label: string; color: string; dashed?: boolean }) {
  return (
    <li className="inline-flex items-center">
      <i
        className="inline-block w-4 mr-1.5 align-middle"
        style={dashed ? { borderTop: `2px dashed ${color}` } : { height: 3, borderRadius: 2, background: color }}
        aria-hidden
      />
      {label}
    </li>
  );
}

const chip = (on: boolean) =>
  `min-h-11 px-3.5 rounded-pill border text-sm font-semibold text-ink ${on ? 'bg-ink/12 border-transparent' : 'border-line hover:bg-ink/5'}`;

export function ViewsOverTime({ data, now }: Props) {
  const { post } = data;
  const nowAgeMin = (now - post.postedAt) / MIN_MS;
  const all = useMemo(() => captures(data.points, data.minute, post.postedAt), [data.points, data.minute, post.postedAt]);
  const ageMin = Math.max(0, nowAgeMin);

  const [view, setView] = useState<ChartView>('all');
  const [chosen, setChosen] = useState<WindowKey | null>(null);
  const [sheet, setSheet] = useState(false);
  const { flags, set } = useFlags();

  const unlocked = unlockedWindows(ageMin, view);
  const preferred = chosen ?? defaultWindow(ageMin);
  const win: WindowKey = unlocked.includes(preferred) ? preferred : view === 'split' ? '1h' : unlocked[unlocked.length - 1] ?? '15m';

  const caps = useMemo(() => resample(all, win), [all, win]);
  const gaps = useMemo(() => findGaps(all, nowAgeMin), [all, nowAgeMin]);
  const liveGap = gaps.find((g) => g.live) ?? null;
  const usual = data.usual;
  const plotted = useMemo(() => plottedFor(caps, win), [caps, win]);
  const showHint = liveGap !== null && flags !== null && !flags.has(HINT_FLAG);
  // Fade the hint out before unmounting it (the 200 ms fade), keeping the last gap so its text stays while it fades.
  const [hintMounted, setHintMounted] = useState(showHint);
  const lastGap = useRef(liveGap);
  if (liveGap) lastGap.current = liveGap;
  if (showHint && !hintMounted) setHintMounted(true);
  const hintLeaving = hintMounted && !showHint;
  useEffect(() => {
    if (!hintLeaving) return;
    const id = setTimeout(() => setHintMounted(false), 200);
    return () => clearTimeout(id);
  }, [hintLeaving]);
  const hintGap = liveGap ?? lastGap.current;
  const projectedOnScreen = view === 'split' && plotted.some((c) => c.projected && c.follower !== null);

  const last = plotted[plotted.length - 1];
  const label = last
    ? `Views over time. ${formatExact(last.views)} views at ${formatAge(last.ageMin)}.`
    : 'Views over time. No captures yet.';

  return (
    <section className="tile p-4 sm:p-5" aria-labelledby="vot-heading" data-testid="views-over-time">
      <h2 id="vot-heading" className="text-[17px] font-semibold flex items-center gap-1">
        Views over time
        <button
          type="button"
          onClick={() => setSheet(true)}
          aria-label="About this chart"
          className="inline-flex items-center justify-center size-11 -my-2 rounded-pill text-ink-3 hover:text-ink"
        >
          <InfoIcon />
        </button>
      </h2>

      {all.length < 2 ? (
        <p className="mt-2 text-sm text-ink-2" data-testid="vot-just-started">
          Just started. The line appears once a couple of captures are in.
        </p>
      ) : (
        <>
          <div className="mt-1 flex flex-wrap gap-2">
            <button type="button" aria-pressed={view === 'all'} className={chip(view === 'all')} onClick={() => setView('all')}>
              All
            </button>
            <button type="button" aria-pressed={view === 'split'} className={chip(view === 'split')} onClick={() => setView('split')}>
              Follower vs Non-follower
            </button>
          </div>
          <SegmentedControl
            label="Time window"
            className="mt-2.5"
            value={win}
            onChange={(k) => setChosen(k)}
            options={WINDOW_ORDER.map((k) => ({ value: k, label: k, disabled: !unlocked.includes(k) }))}
          />
          <ViewsChart view={view} win={win} caps={caps} gaps={gaps} usual={usual} nowAgeMin={nowAgeMin} label={label} />
          <ul className="list-none m-0 mt-2 p-0 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-ink-2" aria-label="Legend">
            {view === 'all' ? (
              <>
                <Key label="This post" color="var(--signal)" />
                {usual ? <Key label="Your usual" color="var(--ink-3)" dashed /> : null}
              </>
            ) : (
              <>
                <Key label="Non-followers" color="var(--signal)" />
                <Key label="Followers" color="var(--series-follower)" />
                {projectedOnScreen ? <Key label="Projected" color="var(--ink-3)" dashed /> : null}
              </>
            )}
          </ul>
          {hintMounted && hintGap ? (
            <div data-leaving={hintLeaving ? '' : undefined} className="gap-hint mt-2.5 rounded-[14px] border border-line px-3 py-2.5 text-[13px] leading-[1.45] text-ink-2" data-testid="gap-hint">
              <b className="text-ink">Why the line stops:</b> Instagram hasn't sent new numbers since {clockTime(post.postedAt + hintGap.fromMin * MIN_MS)}. The
              striped area is the time with no data. We keep trying every minute and fill the line in once it's back. You can find this again under (i).
              <br />
              <button
                type="button"
                onClick={() => void set(HINT_FLAG)}
                className="mt-2 min-h-11 px-3 rounded-pill bg-ink/10 text-[13px] font-semibold text-ink"
              >
                Got it
              </button>
            </div>
          ) : null}
        </>
      )}

      <BottomSheet open={sheet} onClose={() => setSheet(false)} title="Views over time">
        <p><b className="text-ink">This post</b> is total views since posting. Drag along the line to see the exact number at any moment, split into followers and non-followers (estimated from Instagram's account counts).</p>
        <p><b className="text-ink">Your usual</b> is the median of your last 10 posts at the same age, so one viral post doesn't skew it.</p>
        <p><b className="text-ink">Striped area</b>: a time with no data. While it's happening, we keep trying every minute.</p>
        <p><b className="text-ink">Dotted line</b>: a stretch we couldn't capture; it joins the captures either side.</p>
        <p><b className="text-ink">Followers vs non-followers</b>: estimated from Instagram's account counts, so shown with ~. Available for the first hour only.</p>
        <details>
          <summary className="min-h-11 flex items-center cursor-pointer text-ink">Show as table</summary>
          <table className="num w-full border-collapse text-[13px] mt-2">
            <thead>
              <tr className="text-left">
                <th className="py-1.5 px-1 font-medium">Age</th>
                <th className="py-1.5 px-1 font-medium text-right">Views</th>
                {view === 'split' ? (
                  <>
                    <th className="py-1.5 px-1 font-medium text-right">Followers</th>
                    <th className="py-1.5 px-1 font-medium text-right">Non-followers</th>
                  </>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {plotted.map((c) => (
                <tr key={c.ageMin} className="border-t border-line">
                  <td className="py-1.5 px-1">{formatAge(c.ageMin)}</td>
                  <td className="py-1.5 px-1 text-right">{formatExact(c.views)}</td>
                  {view === 'split' ? (
                    <>
                      <td className="py-1.5 px-1 text-right">{formatEstimate(c.follower)}</td>
                      <td className="py-1.5 px-1 text-right">{formatEstimate(c.nonFollower)}</td>
                    </>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      </BottomSheet>
    </section>
  );
}
