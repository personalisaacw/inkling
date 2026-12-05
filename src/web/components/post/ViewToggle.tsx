import type { ViewMode } from '../../postView';

export function ViewToggle({ mode, onChange }: { mode: ViewMode; onChange: (m: ViewMode) => void }) {
  const pressed = mode === 'analytical';
  return (
    <button
      type="button"
      aria-label="Analytical view"
      title="Analytical view"
      aria-pressed={pressed}
      onClick={() => onChange(pressed ? 'simple' : 'analytical')}
      className={`ml-auto shrink-0 size-11 grid place-items-center rounded-pill cursor-pointer transition-colors duration-150 ${
        pressed ? 'bg-ink text-paper' : 'bg-surface shadow-[var(--tile-shadow)] text-ink-2 hover:text-ink'
      }`}
    >
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true">
        <path d="M3 13V8.5M8 13V3M13 13V6" />
      </svg>
    </button>
  );
}
