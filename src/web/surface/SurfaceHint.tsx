import { useEffect, useRef, useState } from 'react';

export const HINT_KEY = 'gd-surface-hint';
export const HINT_MS = 8000;

function seen(): boolean {
  try {
    return localStorage.getItem(HINT_KEY) !== null;
  } catch {
    return true;
  }
}

function markSeen() {
  try {
    localStorage.setItem(HINT_KEY, '1');
  } catch {
    // Private mode: the hint may show again next visit.
  }
}

/**
 * One-time tip about the hidden long-press gesture. Non-modal; only its own box takes pointer events.
 * The live region is mounted empty first and the text is added after mount, so screen readers announce it.
 */
export function SurfaceHint({ suppressed = false }: { suppressed?: boolean }) {
  const [visible, setVisible] = useState(false);
  const [paused, setPaused] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  // Added a beat after mount, not in the mount's own commit: a live region that already holds text when it
  // appears is not announced. (When other renders were in flight the gap used to come for free.)
  useEffect(() => {
    if (seen()) return;
    const t = window.setTimeout(() => setVisible(true), 300);
    return () => window.clearTimeout(t);
  }, []);

  const dismiss = () => {
    // Don't strand keyboard focus on a button that is about to unmount.
    if (box.current?.contains(document.activeElement)) {
      const main = document.querySelector<HTMLElement>('main');
      if (main) {
        if (!main.hasAttribute('tabindex')) main.tabIndex = -1;
        main.focus({ preventScroll: true });
      }
    }
    markSeen();
    setVisible(false);
  };

  // Auto-hide after 8s; hover or focus inside the hint holds the timer, leaving restarts it.
  useEffect(() => {
    if (!visible || paused) return;
    const t = window.setTimeout(dismiss, HINT_MS);
    return () => window.clearTimeout(t);
  }, [visible, paused]);

  // Opening the switcher means the tip did its job.
  useEffect(() => {
    if (suppressed && visible) dismiss();
  }, [suppressed, visible]);

  return (
    <div
      ref={box}
      role="status"
      className={visible ? 'surface-hint' : undefined}
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      {visible && (
        <>
          <span>Tip: press and hold the background to change the style.</span>
          <button type="button" onClick={dismiss}>
            Dismiss
          </button>
        </>
      )}
    </div>
  );
}
