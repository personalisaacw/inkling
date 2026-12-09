import { useEffect, useId, useRef, type ReactNode } from 'react';

interface Props {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}

/** Modal sheet on a native <dialog>: focus trap and Esc come from showModal(). */
export function BottomSheet({ open, onClose, title, children }: Props) {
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
      <h2 id={titleId}>{title}</h2>
      {children}
      <button type="button" className="sheet-close" onClick={() => ref.current?.close()}>
        Done
      </button>
    </dialog>
  );
}
