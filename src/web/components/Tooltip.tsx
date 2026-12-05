import {
  cloneElement,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
} from 'react';

const HOVER_DELAY_MS = 400;
const GAP = 8;
const NATIVELY_FOCUSABLE = new Set(['a', 'button', 'input', 'select', 'textarea', 'summary']);

interface Props {
  content: ReactNode;
  children: ReactElement<Record<string, unknown>>;
  /** Adds tabIndex=0 to a non-focusable child. Use false inside links. */
  focusable?: boolean;
}

type Handler = (e: never) => void;

export function Tooltip({ content, children, focusable = true }: Props) {
  const id = useId();
  const anchorRef = useRef<HTMLElement | null>(null);
  const tipRef = useRef<HTMLSpanElement | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  const clear = () => clearTimeout(timer.current);
  const hide = useCallback(() => {
    clearTimeout(timer.current);
    setOpen(false);
    setPos(null);
  }, []);
  const showSoon = () => {
    clear();
    timer.current = setTimeout(() => setOpen(true), HOVER_DELAY_MS);
  };
  const showNow = () => {
    clear();
    setOpen(true);
  };

  useEffect(() => clear, []);

  // Dismiss on Esc from anywhere while open (hover has no focus to listen on).
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') hide();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, hide]);

  // Place above the anchor, flip below if clipped, keep inside the viewport.
  useLayoutEffect(() => {
    if (!open || !anchorRef.current || !tipRef.current) return;
    const a = anchorRef.current.getBoundingClientRect();
    const t = tipRef.current.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    let top = a.top - t.height - GAP;
    if (top < GAP) top = a.bottom + GAP;
    const left = Math.max(GAP, Math.min(a.left + a.width / 2 - t.width / 2, vw - GAP - t.width));
    setPos({ left, top });
  }, [open]);

  const props = children.props;
  const chain = (name: string, fn: (e: never) => void) => (e: never) => {
    (props[name] as Handler | undefined)?.(e);
    fn(e);
  };
  const type = typeof children.type === 'string' ? children.type : '';
  const addTabIndex = focusable && props.tabIndex === undefined && !NATIVELY_FOCUSABLE.has(type);

  const child = cloneElement(children, {
    ref: (el: HTMLElement | null) => {
      anchorRef.current = el;
      const r = (children as unknown as { ref?: unknown }).ref;
      if (typeof r === 'function') r(el);
      else if (r && typeof r === 'object') (r as { current: unknown }).current = el;
    },
    'aria-describedby': id,
    ...(addTabIndex ? { tabIndex: 0 } : {}),
    onMouseEnter: chain('onMouseEnter', (_e: MouseEvent) => showSoon()),
    onMouseLeave: chain('onMouseLeave', (_e: MouseEvent) => hide()),
    onFocus: chain('onFocus', (_e: FocusEvent) => showNow()),
    onBlur: chain('onBlur', (_e: FocusEvent) => hide()),
  });

  return (
    <>
      {child}
      {open ? (
        <span
          ref={tipRef}
          id={id}
          role="tooltip"
          className="tooltip"
          style={pos ? { left: pos.left, top: pos.top } : { left: 0, top: 0, visibility: 'hidden' }}
        >
          {content}
        </span>
      ) : null}
    </>
  );
}
