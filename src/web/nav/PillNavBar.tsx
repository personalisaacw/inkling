import { useLayoutEffect, useRef } from 'react';
import { Link, useRouterState } from '@tanstack/react-router';
import { Icon } from '../components/Icon';
import { NAV_TABS, activeTabIndex } from './pillNav';

export function PillNav({ inert }: { inert?: boolean }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const glassRef = useRef<HTMLDivElement>(null);
  const active = activeTabIndex(pathname);

  useLayoutEffect(() => {
    const glass = glassRef.current;
    if (!glass) return;
    const measure = () => {
      const tab = active >= 0 ? glass.querySelectorAll<HTMLElement>('.pill-tab')[active] : undefined;
      if (!tab) {
        glass.style.setProperty('--bubble-w', '0px');
        return;
      }
      glass.style.setProperty('--bubble-x', `${tab.offsetLeft}px`);
      glass.style.setProperty('--bubble-w', `${tab.offsetWidth}px`);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(glass);
    return () => ro.disconnect();
  }, [active]);

  return (
    <nav aria-label="Primary" className="pill-nav" inert={inert}>
      <div className="pill-glass" ref={glassRef}>
        <span className="pill-bubble" aria-hidden="true" />
        {NAV_TABS.map((tab) => (
          <Link
            key={tab.to}
            to={tab.to}
            className="pill-tab"
            activeOptions={tab.to === '/' ? { exact: true } : undefined}
          >
            <Icon name={tab.icon} />
            <span className="pill-label">{tab.label}</span>
          </Link>
        ))}
      </div>
    </nav>
  );
}
