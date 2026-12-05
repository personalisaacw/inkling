import { useRef } from 'react';
import { formatCompact } from '../format';

interface Props {
  value: number | null;
  format?: (n: number | null) => string;
  className?: string;
}

/**
 * Renders format(value) as one span per character, so textContent is exactly the formatted text.
 * A digit that changes remounts (its key includes it) and rolls in with a CSS transform + opacity.
 * Digits are tabular, so the width does not jump. Instant under reduced motion (see styles.css).
 */
export function RollingNumber({ value, format = formatCompact, className }: Props) {
  const text = format(value);
  // The previous text is kept until the text changes again, so re-renders do not drop the roll class
  // mid-animation. Writing to the ref during render is idempotent for a given text.
  const track = useRef<{ text: string; prev: string | null }>({ text, prev: null });
  if (track.current.text !== text) track.current = { text, prev: track.current.text };
  const before = track.current.prev === null ? null : [...track.current.prev];
  const chars = [...text];
  return (
    <span role="img" aria-label={text} className={`rolling-number${className ? ` ${className}` : ''}`}>
      {chars.map((ch, i) => {
        const fromRight = chars.length - 1 - i;
        const was = before?.[before.length - 1 - fromRight];
        const changed = before !== null && was !== ch && /\d/.test(ch);
        return (
          <span key={`${fromRight}:${ch}`} aria-hidden="true" className={changed ? 'roll-digit roll-digit-in' : 'roll-digit'}>
            {ch}
          </span>
        );
      })}
    </span>
  );
}
