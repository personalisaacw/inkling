import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Icon } from './Icon';

/** Header "Display options" menu. One item for now: Style…, the keyboard and pointer way into the gallery. */
export function HeaderMenu({ onOpenStyle }: { onOpenStyle: () => void }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const items = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    if (open) items.current[0]?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);

  const onButtonKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setOpen(true);
    }
  };

  const onMenuKey = (e: KeyboardEvent) => {
    const list = items.current.filter((x): x is HTMLButtonElement => !!x);
    const i = list.indexOf(document.activeElement as HTMLButtonElement);
    const go = (n: number) => {
      e.preventDefault();
      list[(n + list.length) % list.length]?.focus();
    };
    if (e.key === 'ArrowDown') go(i + 1);
    else if (e.key === 'ArrowUp') go(i - 1);
    else if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(list.length - 1);
    else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      button.current?.focus();
    } else if (e.key === 'Tab') setOpen(false);
  };

  return (
    <div ref={wrap} className="relative">
      <button
        ref={button}
        type="button"
        aria-label="Display options"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={onButtonKey}
        className="inline-flex size-11 items-center justify-center rounded-control border-0 bg-transparent text-ink-2 cursor-pointer hover:text-ink"
      >
        <Icon name="style" />
      </button>
      {open && (
        <div
          role="menu"
          aria-label="Display options"
          onKeyDown={onMenuKey}
          className="absolute right-0 top-full z-50 mt-1 min-w-40 rounded-control border border-line bg-surface p-1 shadow-[var(--tile-shadow)]"
        >
          <button
            ref={(el) => {
              items.current[0] = el;
            }}
            type="button"
            role="menuitem"
            onClick={() => {
              // Focus the opener first so the gallery remembers it, then hand over.
              button.current?.focus();
              setOpen(false);
              onOpenStyle();
            }}
            className="flex min-h-11 w-full items-center gap-2 rounded-[7px] border-0 bg-transparent px-3 text-left text-sm font-medium text-ink cursor-pointer hover:bg-signal-soft"
          >
            <Icon name="style" />
            Style…
          </button>
        </div>
      )}
    </div>
  );
}
