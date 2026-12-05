import {
  cloneElement,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
  type Ref,
} from 'react';
import { createPortal } from 'react-dom';

const HOVER_DELAY_MS = 400;
const GAP = 8;
const NATIVELY_FOCUSABLE = new Set(['a', 'button', 'input', 'select', 'textarea', 'summary']);

interface Props {
  content: ReactNode;
  children: ReactElement<Record<string, unknown>>;
  /** Adds tabIndex=0 to a non-focusable child and describes it with the tooltip. Use false inside links. */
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

  const props = children.props;
  const childRef = props.ref as Ref<HTMLElement> | undefined;
  const mergedRef = useCallback(
    (el: HTMLElement | null) => {
      anchorRef.current = el;
      if (typeof childRef === 'function') childRef(el);
      else if (childRef) (childRef as { current: HTMLElement | null }).current = el;
    },
    [childRef],
  );

  const hide = useCallback(() => {
    clearTimeout(timer.current);
    setOpen(false);
    setPos(null);
  }, []);
  const showSoon = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setOpen(true), HOVER_DELAY_MS);
  };
  const showNow = () => {
    clearTimeout(timer.current);
    setOpen(true);
  };

  useEffect(() => () => clearTimeout(timer.current), []);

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

  const chain = (name: string, fn: () => void) => (e: never) => {
    (props[name] as Handler | undefined)?.(e);
    fn();
  };
  const type = typeof children.type === 'string' ? children.type : '';
  const addTabIndex = focusable && props.tabIndex === undefined && !NATIVELY_FOCUSABLE.has(type);
  const describedBy = focusable && open ? [props['aria-describedby'], id].filter(Boolean).join(' ') : undefined;

  const child = cloneElement(children, {
    ref: mergedRef,
    ...(describedBy ? { 'aria-describedby': describedBy } : {}),
    ...(addTabIndex ? { tabIndex: 0 } : {}),
    onMouseEnter: chain('onMouseEnter', showSoon),
    onMouseLeave: chain('onMouseLeave', hide),
    onFocus: chain('onFocus', showNow),
    onBlur: chain('onBlur', hide),
  });

  return (
    <>
      {child}
      {open
        ? createPortal(
            <span
              ref={tipRef}
              id={id}
              role="tooltip"
              className="tooltip"
              style={pos ? { left: pos.left, top: pos.top } : { left: 0, top: 0, visibility: 'hidden' }}
            >
              {content}
            </span>,
            document.body,
          )
        : null}
    </>
  );
}
