import { useEffect, useId, useRef, type ReactNode } from 'react';

interface Props {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  /** Omit the built-in Done button when the content has its own actions. */
  hideDone?: boolean;
}

/** Modal sheet on a native <dialog>: focus trap and Esc come from showModal(). */
export function BottomSheet({ open, onClose, title, children, hideDone = false }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const openRef = useRef(open);
  openRef.current = open;

  useEffect(() => {
    const dlg = ref.current;
    if (!dlg) return;
    if (open && !dlg.open) dlg.showModal();
    else if (!open && dlg.open) dlg.close();
  }, [open]);

  // The dialog's close event also fires when the parent closes it; only report user-initiated closes.
  const requestClose = () => {
    if (openRef.current) onClose();
  };

  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-labelledby={titleId}
      onClose={requestClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) ref.current?.close();
      }}
    >
      <div className="flex items-start justify-between gap-2">
        <h2 id={titleId}>{title}</h2>
        <button
          type="button"
          aria-label="Close"
          onClick={() => ref.current?.close()}
          className="inline-flex items-center justify-center size-11 -mt-2.5 -mr-2.5 shrink-0 rounded-pill text-ink-3 hover:text-ink"
        >
          <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden>
            <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" />
          </svg>
        </button>
      </div>
      {children}
      {!hideDone && (
        <button type="button" className="sheet-close" onClick={() => ref.current?.close()}>
          Done
        </button>
      )}
    </dialog>
  );
}
