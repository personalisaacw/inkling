import type { Capture, ChartView, Gap } from '../../../shared/viewsSeries';
import type { plotMapper } from '../../charts/viewsOption';

type Active = { cap: Capture } | { gap: Gap; a: Capture; b: Capture; age: number } | { split: Gap; age: number };

const KNOB = 'absolute rounded-full pointer-events-none box-content border-surface';

/**
 * The guide line and the two knobs, positioned with the same geometry as the chart's grid.
 * The first knob is on this post's line (non-followers on the split view); the second sits on "Your usual" in
 * ink-3 on the All view, and on the follower line in its own colour on the split view.
 */
export function ViewsOverlay({
  active,
  view,
  map,
  usualAt,
}: {
  active: Active;
  view: ChartView;
  map: ReturnType<typeof plotMapper>;
  usualAt: (age: number) => number | null;
}) {
  const x = 'cap' in active ? map.x(active.cap.ageMin) : map.x(active.age);
  const guide = <div className="absolute w-px bg-ink-3 pointer-events-none" style={{ left: x, top: map.top, height: map.bottom - map.top }} />;
  if (!('cap' in active)) return guide;
  const c = active.cap;
  const first = view === 'all' ? c.views : c.nonFollower;
  const second = view === 'all' ? usualAt(c.ageMin) : c.follower;
  // Knob centres sit on the data point: half the content box plus the border, so offsets use the outer size.
  return (
    <>
      {guide}
      {second === null ? null : (
        <span
          data-knob="second"
          className={`${KNOB} border-[1.5px] ${view === 'all' ? 'bg-ink-3' : 'bg-series-follower'}`}
          style={{ width: 6, height: 6, left: x - 4.5, top: map.y(second) - 4.5 }}
        />
      )}
      {first === null ? null : <span data-knob="first" className={`${KNOB} border-2 bg-signal`} style={{ width: 8, height: 8, left: x - 6, top: map.y(first) - 6 }} />}
    </>
  );
}
