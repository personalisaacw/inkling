import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import { Link, useNavigate, useRouterState } from '@tanstack/react-router';
import { Icon } from '../components/Icon';
import { HOLD_MS, nearestEnabled, startsDrag, tryCapture } from '../components/segmented';
import { getSwipeHandle } from '../swipe/handle';
import { NAV_TABS, activeTabIndex, nextShrunk } from './pillNav';

interface Press {
  id: number;
  startX: number;
  startT: number;
  dragging: boolean;
  timer: number;
}

const NONE_DISABLED = NAV_TABS.map(() => false);

/** On a phone's tab pager a pill tap slides to the tab instead of navigating at once. True when it took the tap. */
function slideInstead(i: number): boolean {
  const h = getSwipeHandle();
  if (!h || h.mode() !== 'tabs' || (i === h.activeIndex() && !h.sliding())) return false;
  h.slideTo(i);
  return true;
}

export function PillNav({ inert }: { inert?: boolean }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const navigate = useNavigate();
  const glassRef = useRef<HTMLDivElement>(null);
  const press = useRef<Press | null>(null);
  const lastX = useRef<number | null>(null); // bubble centre while lifted, px from the glass's left
  const swallowClick = useRef(false);
  const [lifted, setLifted] = useState(false);
  const [shrunk, setShrunk] = useState(false);
  const active = activeTabIndex(pathname);

  const tabs = () => Array.from(glassRef.current?.querySelectorAll<HTMLElement>('.pill-tab') ?? []);

  const measure = useCallback(() => {
    const glass = glassRef.current;
    if (!glass || press.current?.dragging) return;
    const tab = active >= 0 ? tabs()[active] : undefined;
    if (!tab) {
      glass.style.setProperty('--bubble-w', '0px');
      return;
    }
    glass.style.setProperty('--bubble-x', `${tab.offsetLeft}px`);
    glass.style.setProperty('--bubble-w', `${tab.offsetWidth}px`);
  }, [active]);

  useLayoutEffect(() => {
    const glass = glassRef.current;
    if (!glass) return;
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(glass);
    return () => ro.disconnect();
  }, [measure]);

  // Phones only: scrolling down hides the labels; scrolling up, the top of the page, a width change or focus restore them.
  useEffect(() => {
    const phone = window.matchMedia('(max-width: 639.98px)');
    let lastY = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      const dy = y - lastY;
      lastY = y;
      if (!phone.matches) return;
      setShrunk((prev) => nextShrunk(prev, y, dy));
    };
    const onWidth = () => {
      if (!phone.matches) setShrunk(false);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    phone.addEventListener('change', onWidth);
    return () => {
      window.removeEventListener('scroll', onScroll);
      phone.removeEventListener('change', onWidth);
    };
  }, []);

  // The bubble centre follows the pointer, clamped to the glass's inner box (its 4px padding).
  const follow = (clientX: number) => {
    const glass = glassRef.current;
    if (!glass) return;
    const r = glass.getBoundingClientRect();
    const w = tabs()[Math.max(active, 0)]?.offsetWidth ?? 0;
    const left = Math.min(Math.max(clientX - r.left - w / 2, 4), r.width - w - 4);
    lastX.current = left + w / 2;
    glass.style.setProperty('--bubble-w', `${w}px`);
    glass.style.setProperty('--bubble-x', `${left}px`);
  };

  const lift = (clientX: number, p: Press) => {
    const glass = glassRef.current;
    if (!glass) return;
    window.clearTimeout(p.timer);
    // A press released elsewhere can reach here with a dead pointer: drop it instead of leaving it stuck.
    if (!tryCapture(glass, p.id)) {
      if (press.current === p) press.current = null;
      return;
    }
    p.dragging = true;
    setLifted(true);
    follow(clientX);
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (press.current) return;
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    const p: Press = { id: e.pointerId, startX: e.clientX, startT: performance.now(), dragging: false, timer: 0 };
    const x = e.clientX;
    p.timer = window.setTimeout(() => {
      if (press.current === p && !p.dragging) lift(x, p);
    }, HOLD_MS);
    press.current = p;
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const p = press.current;
    if (!p || e.pointerId !== p.id) return;
    if (!p.dragging) {
      if (startsDrag(performance.now() - p.startT, e.clientX - p.startX)) lift(e.clientX, p);
      return;
    }
    follow(e.clientX);
  };

  const endPress = (e: PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const p = press.current;
    if (!p || e.pointerId !== p.id) return;
    window.clearTimeout(p.timer);
    press.current = null;
    if (!p.dragging) return; // a plain tap: the Link's click handles it
    const glass = glassRef.current;
    if (glass?.hasPointerCapture(p.id)) glass.releasePointerCapture(p.id);
    const x = lastX.current;
    lastX.current = null;
    setLifted(false);
    // The click that follows a drag must not reach the Link underneath.
    swallowClick.current = true;
    window.setTimeout(() => (swallowClick.current = false), 0);
    const centres = tabs().map((t) => t.offsetLeft + t.offsetWidth / 2);
    const idx = cancelled || x === null ? -1 : nearestEnabled(centres, NONE_DISABLED, x);
    if (idx < 0 || idx === active) {
      measure();
      return;
    }
    // Settle the bubble on the target tab before the route resolves, so it never springs back to the old one.
    const tab = tabs()[idx];
    glass?.style.setProperty('--bubble-x', `${tab.offsetLeft}px`);
    glass?.style.setProperty('--bubble-w', `${tab.offsetWidth}px`);
    if (!slideInstead(idx)) navigate({ to: NAV_TABS[idx].to });
  };

  return (
    <>
    <div className="scroll-edge" aria-hidden="true" />
    <nav
      aria-label="Primary"
      className="pill-nav"
      inert={inert}
      data-shrunk={shrunk ? '' : undefined}
      onFocus={() => setShrunk(false)}
      onTransitionEnd={(e) => {
        // The tabs have finished resizing: settle the bubble on the final geometry.
        if ((e.target as HTMLElement).classList.contains('pill-tab')) measure();
      }}
    >
      <div
        className="pill-glass"
        ref={glassRef}
        data-lifted={lifted ? '' : undefined}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(e) => endPress(e, false)}
        onPointerCancel={(e) => endPress(e, true)}
        onLostPointerCapture={(e) => {
          // Capture lost without an up/cancel: end the lift and keep the route.
          if (press.current?.id === e.pointerId && press.current.dragging) endPress(e, true);
        }}
        onClickCapture={(e) => {
          if (!swallowClick.current) return;
          swallowClick.current = false;
          e.preventDefault();
          e.stopPropagation();
        }}
      >
        <span className="pill-bubble" aria-hidden="true" />
        {NAV_TABS.map((tab, i) => (
          <Link
            key={tab.to}
            to={tab.to}
            draggable={false}
            onClick={(e) => {
              if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
              if (slideInstead(i)) e.preventDefault();
            }}
            className="pill-tab"
            activeOptions={tab.to === '/' ? { exact: true } : undefined}
            // Home sub-screens (the goal calendar) are not the exact route, so mark the tab by hand.
            inactiveProps={i === active ? { 'data-status': 'active', 'aria-current': 'page' } : undefined}
          >
            <Icon name={tab.icon} />
            <span className="pill-label">{tab.label}</span>
          </Link>
        ))}
      </div>
    </nav>
    </>
  );
}
