import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { HOLD_MS, nearestEnabled, startsDrag, stepEnabled, tryCapture } from './segmented';

interface Option<T> {
  value: T;
  label: ReactNode;
  disabled?: boolean;
}

interface Props<T> {
  label: string;
  options: Option<T>[];
  value: T;
  onChange: (v: T) => void;
  className?: string;
}

interface Geo {
  lefts: number[];
  widths: number[];
}

interface Press {
  id: number;
  startX: number;
  startT: number;
  dragging: boolean;
  timer: number;
}

/** Segmented switch with a sliding pill. Press and hold, or move 6px, to lift the pill and drag it. */
export function SegmentedControl<T extends string | number>({ label, options, value, onChange, className = '' }: Props<T>) {
  const groupRef = useRef<HTMLDivElement>(null);
  const btnRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const press = useRef<Press | null>(null);
  const [geo, setGeo] = useState<Geo | null>(null);
  const [dragX, setDragXState] = useState<number | null>(null); // pill centre while dragging, px from the group's left
  const dragXRef = useRef<number | null>(null);
  const setDragX = (x: number | null) => {
    dragXRef.current = x;
    setDragXState(x);
  };

  const disabled = options.map((o) => !!o.disabled);
  const activeIdx = options.findIndex((o) => o.value === value);

  const measure = useCallback(() => {
    const btns = btnRefs.current.slice(0, options.length);
    if (btns.some((b) => !b)) return;
    setGeo({ lefts: btns.map((b) => b!.offsetLeft), widths: btns.map((b) => b!.offsetWidth) });
  }, [options.length]);

  const optionKey = options.map((o) => String(o.value)).join('|');
  // The first measurement comes from the ResizeObserver below (it fires once after the first layout), so mounting
  // the control does not force a layout in the middle of React's commit. Until then the active button paints its own fill.
  const mounted = useRef(false);
  useLayoutEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    measure();
  }, [measure, optionKey, options.length]);
  useEffect(() => {
    const el = groupRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [measure]);

  const centers = geo ? geo.lefts.map((l, i) => l + geo.widths[i] / 2) : [];

  // The dragged pill stays within the enabled options, so it never sits over a disabled one.
  const clampCenter = (x: number) => {
    const live = centers.filter((_, i) => !disabled[i]);
    return live.length ? Math.min(Math.max(x, live[0]), live[live.length - 1]) : x;
  };

  const beginDrag = (e: { clientX: number }, p: Press) => {
    const g = groupRef.current;
    if (!g || !geo) return;
    window.clearTimeout(p.timer);
    // A press released outside the group can reach here with a dead pointer: drop it instead of leaving it stuck.
    if (!tryCapture(g, p.id)) {
      if (press.current === p) press.current = null;
      return;
    }
    p.dragging = true;
    setDragX(clampCenter(e.clientX - g.getBoundingClientRect().left));
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (press.current) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const btn = (e.target as HTMLElement).closest('button');
    if (!btn || btn.disabled) return;
    const p: Press = { id: e.pointerId, startX: e.clientX, startT: performance.now(), dragging: false, timer: 0 };
    const x = e.clientX;
    p.timer = window.setTimeout(() => {
      if (press.current === p && !p.dragging) beginDrag({ clientX: x }, p);
    }, HOLD_MS);
    press.current = p;
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const p = press.current;
    const g = groupRef.current;
    if (!p || !g || e.pointerId !== p.id) return;
    if (!p.dragging) {
      if (startsDrag(performance.now() - p.startT, e.clientX - p.startX)) beginDrag(e, p);
      return;
    }
    setDragX(clampCenter(e.clientX - g.getBoundingClientRect().left));
  };

  const endPress = (e: PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const p = press.current;
    if (!p || e.pointerId !== p.id) return;
    window.clearTimeout(p.timer);
    press.current = null;
    if (!p.dragging) return; // a plain tap: the button's click handles it
    const g = groupRef.current;
    if (g?.hasPointerCapture(p.id)) g.releasePointerCapture(p.id);
    const x = dragXRef.current;
    setDragX(null);
    if (cancelled || x === null) return;
    const idx = nearestEnabled(centers, disabled, x);
    if (idx >= 0 && idx !== activeIdx) onChange(options[idx].value);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const fwd = e.key === 'ArrowRight' || e.key === 'ArrowDown';
    if (!fwd && e.key !== 'ArrowLeft' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const focused = btnRefs.current.findIndex((b) => b === document.activeElement);
    const from = focused >= 0 ? focused : activeIdx;
    const next = stepEnabled(disabled, from < 0 ? 0 : from, fwd ? 1 : -1);
    if (next === from) return;
    onChange(options[next].value);
    btnRefs.current[next]?.focus();
  };

  const dragging = dragX !== null;
  const litIdx = dragging ? nearestEnabled(centers, disabled, dragX) : activeIdx;
  const pillIdx = Math.max(activeIdx, 0);
  const pillX = geo ? (dragging ? dragX - geo.widths[pillIdx] / 2 : geo.lefts[pillIdx]) : 0;
  const showPill = !!geo && activeIdx >= 0;

  return (
    <div
      ref={groupRef}
      role="group"
      aria-label={label}
      data-swipe-seg=""
      onKeyDown={onKeyDown}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => endPress(e, false)}
      onPointerCancel={(e) => endPress(e, true)}
      onLostPointerCapture={() => {
        if (press.current) window.clearTimeout(press.current.timer);
        press.current = null;
        setDragX(null);
      }}
      className={`relative inline-flex gap-1 rounded-pill border border-line p-0.5 select-none ${className}`}
      style={{ touchAction: 'pan-y' }}
    >
      {showPill && (
        <span
          aria-hidden="true"
          className={`absolute left-0 top-0.5 bottom-0.5 rounded-pill bg-ink pointer-events-none ${dragging ? 'seg-pill-lifted' : 'seg-pill'}`}
          style={{ width: geo!.widths[pillIdx], ['--seg-x' as string]: `${pillX}px` }}
        />
      )}
      {options.map((o, i) => {
        const lit = i === litIdx;
        // Before the pill is measured (first render, SSR) the active button paints its own fill.
        const fill = !showPill && lit ? 'bg-ink text-paper' : '';
        const text = showPill && lit ? 'text-paper' : !showPill && lit ? '' : 'text-ink-2 hover:text-ink';
        return (
          <button
            key={String(o.value)}
            ref={(el) => {
              btnRefs.current[i] = el;
            }}
            type="button"
            disabled={o.disabled}
            aria-pressed={o.value === value}
            onClick={() => onChange(o.value)}
            className={`relative z-10 min-h-11 min-w-11 px-2.5 rounded-pill text-sm font-medium num transition-colors duration-150 ${fill} ${text} ${o.disabled ? 'opacity-40 cursor-not-allowed' : ''}`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
