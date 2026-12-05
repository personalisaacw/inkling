import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { useSurface, type Surface } from './surface';

const OPTIONS: ReadonlyArray<{ id: Surface; name: string }> = [
  { id: 'depth', name: 'Soft depth' },
  { id: 'glass', name: 'Frosted glass' },
  { id: 'spotlight', name: 'Spotlight' },
];

/** A small static Home: a hero tile with a sparkline and two supporting tiles. Styled by [data-surface-preview] in switcher.css. */
function MiniHome({ surface }: { surface: Surface }) {
  return (
    <div className="sp-page" data-surface-preview={surface} aria-hidden="true">
      <div className="sp-tile sp-hero">
        <span className="sp-bar sp-bar-sm" />
        <span className="sp-bar sp-bar-xl" />
        <svg viewBox="0 0 100 32" preserveAspectRatio="none" className="sp-line" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d="M0 28 C 20 27, 30 24, 45 16 S 80 4, 100 3" />
        </svg>
      </div>
      <div className="sp-tile">
        <span className="sp-bar sp-bar-sm" />
        <span className="sp-bar sp-bar-lg" />
      </div>
      <div className="sp-tile">
        <span className="sp-bar sp-bar-sm" />
        <span className="sp-bar sp-bar-lg" />
      </div>
    </div>
  );
}

function Dialog({ onClose }: { onClose: () => void }) {
  const [current, setSurface] = useSurface();
  const root = useRef<HTMLDivElement>(null);
  const radios = useRef<Array<HTMLButtonElement | null>>([]);
  const [roving, setRoving] = useState(() => Math.max(0, OPTIONS.findIndex((o) => o.id === current)));

  // Remember the opener, move focus in, and give it back on close.
  useLayoutEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    radios.current[roving]?.focus();
    return () => {
      // The page wrapper is inert until this commit lands; refocus on the next frame.
      requestAnimationFrame(() => {
        if (opener?.isConnected) opener.focus();
      });
    };
    // Runs once, on open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const focusRadio = (i: number) => {
    const n = (i + OPTIONS.length) % OPTIONS.length;
    setRoving(n);
    radios.current[n]?.focus();
  };

  // Trap Tab between the current radio and Cancel; arrows move between radios.
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Tab') return;
    const items = [radios.current[roving], root.current?.querySelector<HTMLButtonElement>('[data-close]')].filter(
      (x): x is HTMLButtonElement => !!x,
    );
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = e.shiftKey ? (i <= 0 ? items.length - 1 : i - 1) : i === items.length - 1 ? 0 : i + 1;
    e.preventDefault();
    items[next]?.focus();
  };

  const choose = (s: Surface) => {
    setSurface(s);
    onClose();
  };

  return (
    <div
      ref={root}
      role="dialog"
      aria-modal="true"
      aria-label="Surface style"
      className="sw-dialog"
      onKeyDown={onKeyDown}
      onClick={(e) => {
        if (!(e.target as Element).closest('[role=radiogroup], button')) onClose();
      }}
    >
      <div className="sw-content">
        <p className="sw-title" aria-hidden="true">
          Choose a style
        </p>
        <div role="radiogroup" aria-label="Surface style" className="sw-group">
          {OPTIONS.map((o, i) => (
            <button
              key={o.id}
              ref={(el) => {
                radios.current[i] = el;
              }}
              type="button"
              role="radio"
              aria-checked={o.id === current}
              aria-label={o.name}
              tabIndex={i === roving ? 0 : -1}
              className="sw-option"
              onClick={() => choose(o.id)}
              onFocus={() => setRoving(i)}
              onKeyDown={(e) => {
                const step =
                  e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
                if (step) {
                  e.preventDefault();
                  focusRadio(i + step);
                }
              }}
            >
              <MiniHome surface={o.id} />
              <span className="sw-name" aria-hidden="true">
                {o.name}
              </span>
            </button>
          ))}
        </div>
        <button type="button" data-close className="sw-close" onClick={onClose}>
          Cancel
        </button>
      </div>
    </div>
  );
}

/** The style gallery: a modal radiogroup of mini Homes. Choosing applies and closes; Esc or the backdrop cancels. */
export function SurfaceGallery({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open || typeof document === 'undefined') return null;
  return createPortal(<Dialog onClose={onClose} />, document.body);
}
