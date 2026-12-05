import { useState } from 'react';
import { useSurface } from './surface';

// The layer itself, always rendered (so it can be tested without a DOM).
export function GlassBackdropLayer({ url }: { url: string | null }) {
  const [failed, setFailed] = useState<string | null>(null);
  const fallback = url === null || failed === url;
  return (
    <div aria-hidden="true" className={`glass-backdrop${fallback ? ' backdrop-fallback' : ''}`}>
      {!fallback && <img src={url} alt="" decoding="async" onError={() => setFailed(url)} />}
    </div>
  );
}

// Ambient colour for the glass style: the latest post's thumbnail, blurred, fixed behind the page.
// Content colours only; they never reach text, numbers or charts (DESIGN.md).
export function GlassBackdrop({ url }: { url: string | null }) {
  const [surface] = useSurface();
  return surface === 'glass' ? <GlassBackdropLayer url={url} /> : null;
}
