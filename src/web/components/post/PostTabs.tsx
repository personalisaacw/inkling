import { useRef, type KeyboardEvent } from 'react';

export type PostTab = 'overview' | 'audience';

const TABS: { key: PostTab; label: string }[] = [
  { key: 'overview', label: 'Overview' },
  { key: 'audience', label: 'Audience' },
];

export const tabId = (k: PostTab) => `post-tab-${k}`;
export const panelId = (k: PostTab) => `post-panel-${k}`;

/** Underline tabs: Overview | Audience (with a "Soon" badge). Arrow keys, Home and End move between them. */
export function PostTabs({ value, onChange }: { value: PostTab; onChange: (t: PostTab) => void }) {
  const refs = useRef<Record<PostTab, HTMLButtonElement | null>>({ overview: null, audience: null });
  const onKey = (e: KeyboardEvent) => {
    const i = TABS.findIndex((t) => t.key === value);
    let next = i;
    if (e.key === 'ArrowRight') next = (i + 1) % TABS.length;
    else if (e.key === 'ArrowLeft') next = (i - 1 + TABS.length) % TABS.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = TABS.length - 1;
    else return;
    e.preventDefault();
    onChange(TABS[next].key);
    refs.current[TABS[next].key]?.focus();
  };
  return (
    <div role="tablist" aria-label="Post sections" onKeyDown={onKey} className="mt-3 flex border-b border-line">
      {TABS.map((t) => {
        const on = t.key === value;
        return (
          <button
            key={t.key}
            ref={(el) => {
              refs.current[t.key] = el;
            }}
            id={tabId(t.key)}
            role="tab"
            aria-controls={panelId(t.key)}
            type="button"
            aria-selected={on}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(t.key)}
            className={`flex-1 min-h-11 text-[15px] -mb-px border-b-2 ${on ? 'text-ink font-semibold border-ink' : 'text-ink-3 border-transparent hover:text-ink-2'}`}
          >
            {t.label}
            {t.key === 'audience' ? (
              <span className="ml-1.5 align-[2px] inline-block rounded-pill bg-ink/10 px-1.5 py-px text-[11px] font-semibold text-ink-2">Soon</span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
