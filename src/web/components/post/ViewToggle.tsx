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
      className={`ml-auto shrink-0 size-11 grid place-items-center rounded-control border cursor-pointer ${
        pressed ? 'bg-ink text-paper border-ink' : 'bg-surface text-ink-2 border-line hover:border-ink-3'
      }`}
    >
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
        <path d="M4 16V10M10 16V4M16 16v-8" />
      </svg>
    </button>
  );
}
