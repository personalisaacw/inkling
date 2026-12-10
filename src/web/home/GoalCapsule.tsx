import { Link } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useGoal } from '../api';
import { capsuleModel } from '../goal/goalModel';

const PHONE = '(max-width: 639px)';

/** Phones only: a small glass capsule at the top centre once the goal tile has scrolled fully off the top. */
export function GoalCapsule({ tile }: { tile: HTMLElement | null }) {
  const goal = useGoal();
  const [phone, setPhone] = useState(() => window.matchMedia(PHONE).matches);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia(PHONE);
    const onChange = () => setPhone(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (!tile || !phone) {
      setShown(false);
      return;
    }
    const io = new IntersectionObserver((entries) => {
      const e = entries[entries.length - 1];
      setShown(!e.isIntersecting && e.boundingClientRect.top < 0);
    });
    io.observe(tile);
    return () => io.disconnect();
  }, [tile, phone]);

  const m = goal.data ? capsuleModel(goal.data) : null;
  if (!phone || !m) return null;

  const seg = m.segments;
  return (
    <Link
      to="/goal"
      data-goal-capsule
      className={`goal-capsule ${shown ? 'is-shown' : 'is-hidden'}`}
      aria-label={m.aria}
      aria-hidden={shown ? undefined : true}
      inert={!shown}
      tabIndex={shown ? undefined : -1}>
      <span className="goal-capsule-count" aria-hidden="true">
        <b>{m.n}</b>/{m.target}
      </span>
      {seg.kind === 'bar' ? (
        <span className="goal-capsule-bar" aria-hidden="true">
          <span style={{ width: `${seg.fraction * 100}%` }} />
        </span>
      ) : (
        <span className="goal-capsule-segs" style={{ gap: seg.gapPx }} aria-hidden="true">
          {Array.from({ length: seg.count }, (_, i) => (
            <span key={i} data-filled={i < seg.filled ? '' : undefined} />
          ))}
        </span>
      )}
      <span className="goal-capsule-label" aria-hidden="true">
        this week
      </span>
    </Link>
  );
}
