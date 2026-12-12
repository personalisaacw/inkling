import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { GrowthPoint, GrowthRange, PostRef } from '../../../shared/growth';
import { FOLLOWERS_NOW } from '../../../shared/growthCopy';
import { GROWTH_GEOMETRY, growthMapper, growthOption, readoutText } from '../../charts/growthOption';
import type { ChartTheme } from '../../charts/theme';
import { swipeOwnsEdge } from '../../swipe/owned';
import { EChart } from './EChart';

const HEIGHT = 200;
export const GROWTH_CHART_HEIGHT = HEIGHT;

interface Props {
  points: GrowthPoint[];
  posts: PostRef[];
  range: GrowthRange;
  tz: string;
  label: string;
  /** The current count, shown beside the slot that says the unit until a point is being read. */
  count: React.ReactNode;
}

/**
 * The follower line with post markers. Drag (or arrow keys) reads a point: the slot above the chart swaps its idle text
 * for "8 Dec · 58 followers", and a guide and knob follow the finger. Nothing is hover-only.
 */
export function GrowthChart({ points, posts, range, tz, label, count }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const [width, setWidth] = useState(0);
  const [at, setAt] = useState<number | null>(null);
  const [pointerDriven, setPointerDriven] = useState(false);

  // Width is only read once someone points at the chart. The observer reports it right after the first layout, so
  // there is no need to force a layout while the screen is still being committed.
  useEffect(() => {
    const el = box.current!;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const build = useCallback(
    (theme: ChartTheme, draw: boolean) => growthOption({ points, posts, theme, draw, range, tz }),
    [points, posts, range, tz],
  );
  const map = useMemo(() => growthMapper(width, HEIGHT, points), [width, points]);
  const active = at !== null && points[at] ? points[at] : null;

  const nearest = (clientX: number): number => {
    const t = map.t(clientX - box.current!.getBoundingClientRect().left);
    let best = 0;
    points.forEach((p, i) => {
      if (Math.abs(p.t - t) < Math.abs(points[best].t - t)) best = i;
    });
    return best;
  };
  const clear = () => {
    dragging.current = false;
    setPointerDriven(false);
    setAt(null);
  };
  const move = (clientX: number) => {
    setPointerDriven(true);
    setAt(nearest(clientX));
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') return clear();
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const step = e.key === 'ArrowRight' ? 1 : -1;
    setPointerDriven(false);
    setAt((cur) => (cur === null ? (step > 0 ? 0 : points.length - 1) : Math.min(points.length - 1, Math.max(0, cur + step))));
  };

  return (
    <>
      <div className="flex flex-wrap items-baseline gap-x-2.5 min-h-[2.1rem]">
        <span className={`transition-opacity duration-150 motion-reduce:transition-none ${active ? 'opacity-40' : ''}`}>{count}</span>
        <span className="text-sm text-ink-3" aria-live={pointerDriven ? 'off' : 'polite'}>
          {active ? <span className="num text-ink-2">{readoutText(active, range, tz)}</span> : FOLLOWERS_NOW}
        </span>
      </div>
      <div
        ref={box}
        tabIndex={0}
        role="group"
        data-swipe-ignore=""
        aria-label="Chart values. Drag, or use the arrow keys to step through points."
        className="relative mt-1 select-none touch-pan-y outline-none focus-visible:ring-2 focus-visible:ring-ink-3 rounded-control"
        style={{ height: HEIGHT }}
        onPointerDown={(e: PointerEvent) => {
          if (swipeOwnsEdge(e.clientX)) return; // an edge swipe owns this touch
          dragging.current = true;
          box.current!.setPointerCapture(e.pointerId);
          move(e.clientX);
        }}
        onPointerMove={(e: PointerEvent) => {
          if (dragging.current || e.pointerType === 'mouse') move(e.clientX);
        }}
        onPointerUp={(e: PointerEvent) => (e.pointerType === 'mouse' ? void (dragging.current = false) : clear())}
        onPointerCancel={clear}
        onPointerLeave={(e: PointerEvent) => {
          if (e.pointerType === 'mouse') clear();
        }}
        onKeyDown={onKey}
        onBlur={clear}
      >
        <EChart build={build} label={label} height={HEIGHT} />
        {active && width > GROWTH_GEOMETRY.left ? (
          <>
            <div className="absolute w-px bg-ink-3 pointer-events-none" style={{ left: map.x(active.t), top: map.top, height: map.bottom - map.top }} />
            <span
              data-knob
              className="absolute rounded-full pointer-events-none box-content border-2 border-surface bg-signal"
              style={{ width: 8, height: 8, left: map.x(active.t) - 6, top: map.y(active.followers) - 6 }}
            />
          </>
        ) : null}
      </div>
    </>
  );
}
