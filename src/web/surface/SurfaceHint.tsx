import { useEffect, useState } from 'react';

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

/** One-time tip about the hidden long-press gesture. Non-modal; only its own box takes pointer events. */
export function SurfaceHint({ suppressed = false }: { suppressed?: boolean }) {
  const [visible, setVisible] = useState(() => typeof localStorage !== 'undefined' && !seen());

  const dismiss = () => {
    markSeen();
    setVisible(false);
  };

  useEffect(() => {
    if (!visible) return;
    const t = window.setTimeout(dismiss, HINT_MS);
    return () => window.clearTimeout(t);
  }, [visible]);

  // Opening the switcher means the tip did its job.
  useEffect(() => {
    if (suppressed && visible) dismiss();
  }, [suppressed, visible]);

  if (!visible) return null;
  return (
    <div role="status" className="surface-hint">
      <span>Tip: press and hold the background to change the style.</span>
      <button type="button" onClick={dismiss}>
        Dismiss
      </button>
    </div>
  );
}
