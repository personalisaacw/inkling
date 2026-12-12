import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { PostDetail } from '../../../shared/api-types';
import type { Capture, ChartView, Gap, WindowKey } from '../../../shared/viewsSeries';
import { WINDOWS } from '../../../shared/viewsSeries';
import { formatExact } from '../../format';
import { clockTime } from '../../charts/splitSource';
import { formatAge, idleReadout, nearest, pointReadout, type Readout } from '../../charts/readout';
import { plotMapper, plottedFor, usualAtFor, viewsOption, yMaxFor } from '../../charts/viewsOption';
import { swipeOwnsEdge } from '../../swipe/owned';
import { EChart } from './EChart';
import { ViewsOverlay } from './ViewsOverlay';

export interface ViewsChartProps {
  view: ChartView;
  win: WindowKey;
  caps: Capture[];
  gaps: Gap[];
  /** Split view only: the stretch from posting to the first follower split, when Meta's counts came late. */
  splitGap?: Gap | null;
  usual: PostDetail['usual'];
  nowAgeMin: number;
  label: string;
  compact?: boolean;
}

type Active = { cap: Capture } | { gap: Gap; a: Capture; b: Capture; age: number } | { split: Gap; age: number } | null;

const Dot = ({ color }: { color: string }) => <i className="inline-block size-2 rounded-full mr-1.5 align-[1px]" style={{ background: color }} />;
const Num = ({ children }: { children: React.ReactNode }) => <b className="num font-semibold text-ink">{children}</b>;

function Parts({ r }: { r: { nonFollower: string; follower: string } }) {
  return (
    <>
      <span><Dot color="var(--series-nonfollower)" />Non-followers <Num>{r.nonFollower}</Num></span>
      <span><Dot color="var(--series-follower)" />Followers <Num>{r.follower}</Num></span>
    </>
  );
}

export function ReadoutBody({ r, compact }: { r: Readout; compact: boolean }) {
  const parts = 'flex flex-wrap gap-x-3 text-[13px] text-ink-2 mt-0.5';
  if (r.kind === 'gap') {
    // Compact slot is 64px: two single lines, ellipsised; the dotted-line sentence is full-size only.
    const clip = compact ? ' truncate' : '';
    return (
      <>
        <div className={`text-[13px] text-ink-2${clip}`}>{formatAge(r.fromMin)} – {formatAge(r.toMin)} after posting</div>
        <div className={`text-[15px] mt-1${clip}`}>No captures here.</div>
        {compact ? null : <div className={parts}>The dotted line joins the captures either side ({formatExact(r.a)} and {formatExact(r.b)} views).</div>}
      </>
    );
  }
  if (r.kind === 'split-gap') {
    const clip = compact ? ' truncate' : '';
    return (
      <>
        <div className={`text-[13px] text-ink-2${clip}`}>0 – {formatAge(r.toMin)} after posting</div>
        <div className={`text-[15px] mt-1${clip}`}>No follower split here.</div>
        {compact ? null : <div className={parts}>Instagram's follower counts didn't cover this stretch. Total views are still exact in All.</div>}
      </>
    );
  }
  if (r.kind === 'point') {
    return (
      <>
        <div className="text-[13px] text-ink-2">{formatAge(r.ageMin)} after posting · {clockTime(r.t)}</div>
        <div className={`num font-bold leading-[1.15] ${compact ? 'text-xl' : 'text-[28px]'}`}>
          {formatExact(r.views)} <span className="text-sm font-medium text-ink-2">views</span>
        </div>
        <div className={compact ? 'flex flex-nowrap gap-x-2.5 whitespace-nowrap overflow-hidden text-xs text-ink-2 mt-0.5' : parts}>
          {r.showParts ? <Parts r={r} /> : null}
          {r.usual !== null ? <span>Usual <Num>{formatExact(Math.round(r.usual))}</Num></span> : null}
        </div>
        {r.note && !compact ? <div className="text-[13px] text-ink-3 mt-0.5">{r.note}</div> : null}
      </>
    );
  }
  if (r.kind === 'idle-split') {
    return (
      <>
        <div className="text-[15px] text-ink-2 pt-1.5">
          {r.nonFollowerPct === null ? <>No follower split yet at {formatAge(r.ageMin)}</> : <><Num>{r.nonFollowerPct}%</Num> of views from non-followers at {formatAge(r.ageMin)}</>}
        </div>
        <div className={`${parts} mt-1.5`}><Parts r={r} /></div>
      </>
    );
  }
  const ratio = r.ratio === null ? null : Math.round(r.ratio * 10) / 10; // spec 5.1: arrow and tone follow the rounded value
  const up = ratio !== null && ratio >= 1;
  return (
    <>
      <div className="text-[15px] text-ink-2 pt-1.5 flex flex-wrap items-center gap-x-1.5">
        <span><Num>{formatExact(r.views)}</Num> views at {formatAge(r.ageMin)}</span>
        {ratio === null || compact ? null : (
          <>
            <span aria-hidden>·</span>
            <span className={`inline-flex items-center rounded-pill px-2 py-0.5 text-xs font-semibold ${up ? 'bg-signal-soft text-signal-text' : 'bg-ink/8 text-ink-2'}`}>
              {up ? '↑' : '↓'} {ratio.toFixed(1)}× your usual
            </span>
          </>
        )}
      </div>
      {compact ? null : <div className="text-[13px] text-ink-3 mt-1.5">Drag the chart for followers vs non-followers</div>}
    </>
  );
}

export function ViewsChart({ view, win, caps, gaps, splitGap = null, usual, nowAgeMin, label, compact = false }: ViewsChartProps) {
  const height = compact ? 200 : 230;
  const box = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<Active>(null);
  // Pointer moves would flood a screen reader, so the slot only announces keyboard steps and the return to idle.
  const [pointerDriven, setPointerDriven] = useState(false);

  // Width is only read once someone points at the chart. The observer reports it right after the first layout, so
  // there is no need to force a layout while the screen is still being committed.
  useEffect(() => {
    const el = box.current!;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const pts = useMemo(() => plottedFor(caps, win), [caps, win]);
  const usualAt = useMemo(() => usualAtFor(usual), [usual]);
  const yMax = useMemo(() => yMaxFor({ view, win, caps, usual }), [view, win, caps, usual]);
  const map = useMemo(() => plotMapper(width, height, compact, WINDOWS[win].maxMin, yMax), [width, height, compact, win, yMax]);
  const build = useCallback(
    (theme: Parameters<typeof viewsOption>[0]['theme'], draw: boolean) => viewsOption({ view, win, caps, gaps, splitGap, usual, nowAgeMin, theme, draw, compact }),
    [view, win, caps, gaps, splitGap, usual, nowAgeMin, compact],
  );

  // A new window or view starts clean: no stale readout from the old axis.
  const [seen, setSeen] = useState(`${view}-${win}`);
  if (seen !== `${view}-${win}`) {
    setSeen(`${view}-${win}`);
    setActive(null);
  }

  const readout: Readout = useMemo(() => {
    if (active && 'split' in active) return { kind: 'split-gap', fromMin: active.split.fromMin, toMin: active.split.toMin };
    if (active && 'gap' in active) return { kind: 'gap', fromMin: active.gap.fromMin, toMin: active.gap.toMin, a: active.a.views, b: active.b.views };
    if (active) return pointReadout(view, active.cap, usualAt);
    return idleReadout(view, pts, usualAt);
  }, [active, view, pts, usualAt]);

  const move = (clientX: number) => {
    if (pts.length === 0) return;
    const r = box.current!.getBoundingClientRect();
    const age = map.age(clientX - r.left);
    const hit = nearest(pts, age, gaps, view === 'split' ? splitGap : null);
    setPointerDriven(true);
    setActive('cap' in hit ? hit : { ...hit, age });
  };
  const clear = () => {
    dragging.current = false;
    setPointerDriven(false);
    setActive(null);
  };
  const onDown = (e: PointerEvent) => {
    if (swipeOwnsEdge(e.clientX)) return; // an edge swipe owns this touch
    dragging.current = true;
    box.current!.setPointerCapture(e.pointerId);
    move(e.clientX);
  };
  const onMove = (e: PointerEvent) => {
    if (dragging.current || e.pointerType === 'mouse') move(e.clientX);
  };
  const onUp = (e: PointerEvent) => (e.pointerType === 'mouse' ? void (dragging.current = false) : clear());
  const onLeave = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') clear();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') return clear();
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const step = e.key === 'ArrowRight' ? 1 : -1;
    const at = active && 'cap' in active ? pts.findIndex((c) => c.ageMin === active.cap.ageMin) : -1;
    const next = at < 0 ? (step > 0 ? 0 : pts.length - 1) : Math.min(pts.length - 1, Math.max(0, at + step));
    if (pts[next]) {
      setPointerDriven(false);
      setActive({ cap: pts[next] });
    }
  };

  return (
    <div>
      <div className={`${compact ? 'h-16' : 'h-[92px]'} mt-2 overflow-hidden`} aria-live={pointerDriven ? "off" : "polite"}>
        <ReadoutBody r={readout} compact={compact} />
      </div>
      <div
        ref={box}
        tabIndex={0}
        role="group"
        data-swipe-ignore=""
        aria-label="Chart values. Drag, or use the arrow keys to step through points."
        className="relative mt-1 select-none touch-pan-y outline-none focus-visible:ring-2 focus-visible:ring-ink-3 rounded-control"
        style={{ height }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={clear}
        onPointerLeave={onLeave}
        onKeyDown={onKey}
        onBlur={clear}
      >
        <EChart key={`${view}-${win}`} build={build} label={label} height={height} />
        {active && width > 0 ? <ViewsOverlay active={active} view={view} map={map} usualAt={usualAt} /> : null}
      </div>
    </div>
  );
}
