import { useState } from 'react';
import { useSurface } from './surface';

// Ambient colour for the glass style: the latest post's thumbnail, blurred, fixed behind the page.
// Content colours only; they never reach text, numbers or charts (DESIGN.md).
export function GlassBackdrop({ url }: { url: string | null }) {
  const [surface] = useSurface();
  const [failed, setFailed] = useState<string | null>(null);
  if (surface !== 'glass') return null;
  const fallback = url === null || failed === url;
  return (
    <div aria-hidden="true" className={`glass-backdrop${fallback ? ' backdrop-fallback' : ''}`}>
      {!fallback && <img src={url} alt="" decoding="async" onError={() => setFailed(url)} />}
    </div>
  );
}
