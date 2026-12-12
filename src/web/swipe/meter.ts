// Debug frame meter for checking a swipe on a real phone (including Low Power Mode). Off unless the URL carries
// ?swipe-meter=1 (remembered in localStorage 'swipe-meter'; ?swipe-meter=0 forgets it). While off it costs nothing:
// no rAF loop, no listeners, no element. While on, one rAF loop measures page frame pacing and a badge shows the rAF
// rate plus, for the last swipe, the frames, the worst interval, the late frames and Apple's hitch time ratio.
const KEY = 'swipe-meter';

export function meterEnabled(): boolean {
  try {
    const q = /[?&]swipe-meter=(0|1)(&|$)/.exec(location.search)?.[1];
    if (q === '1') localStorage.setItem(KEY, '1');
    else if (q === '0') localStorage.removeItem(KEY);
    return q === '1' || (q === undefined && localStorage.getItem(KEY) === '1');
  } catch {
    return false;
  }
}

let hook: () => void = () => {};
/** The shell calls this when a swipe or slide has come to rest; the measured gesture ends 300 ms later. */
export function meterSettled(): void {
  hook();
}

const median = (a: number[]): number => {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.floor(s.length / 2)];
};

/** Starts the meter when it is enabled. Returns what stops it (or null when it is off and nothing was started). */
export function startMeterIfEnabled(): (() => void) | null {
  if (!meterEnabled()) return null;
  const badge = document.createElement('pre');
  badge.setAttribute('data-frame-meter', '');
  badge.style.cssText =
    'position:fixed;left:6px;top:calc(env(safe-area-inset-top) + 52px);margin:0;padding:3px 5px;font:10px/1.25 ui-monospace,monospace;background:black;opacity:.75;color:lime;border-radius:5px;pointer-events:none;z-index:75;white-space:pre';
  document.body.appendChild(badge);
  const stop = startMeter(badge);
  return () => {
    stop();
    badge.remove();
  };
}

function startMeter(badge: HTMLElement): () => void {
  let raf = 0;
  let last = 0;
  let lastDraw = 0;
  const stamps: number[] = [];
  const rest: number[] = [];
  let fps = 0;
  let touching = false;
  let g: { t0: number; dts: number[] } | null = null;
  let endTimer = 0;
  let report = 'swipe: (none yet)';

  const finish = () => {
    if (!g) return;
    const dts = g.dts;
    const dur = (performance.now() - g.t0) / 1000;
    const exp = median(rest.length >= 10 ? rest : dts) || 16.7;
    let hitch = 0;
    let late = 0;
    let worst = 0;
    for (const d of dts) {
      worst = Math.max(worst, d);
      if (d > 1.5 * exp) {
        late++;
        hitch += d - exp;
      }
    }
    const ratio = dur > 0 ? hitch / dur : 0;
    report = `swipe: ${dts.length} fr  worst ${worst.toFixed(1)}ms\nlate ${late}  hitch ${ratio.toFixed(1)} ms/s\n(exp ${exp.toFixed(1)}ms, ${dur.toFixed(1)}s)`;
    g = null;
    lastDraw = 0;
  };
  const arm = (ms: number) => {
    window.clearTimeout(endTimer);
    endTimer = window.setTimeout(finish, ms);
  };
  const onStart = () => {
    touching = true;
    window.clearTimeout(endTimer);
    g = { t0: performance.now(), dts: [] };
  };
  const onEnd = (e: TouchEvent) => {
    if (e.touches.length) return;
    touching = false;
    arm(1500); // fallback for a touch that never settles (a plain vertical scroll)
  };
  hook = () => {
    if (g && !touching) arm(300);
  };

  const frame = (t: number) => {
    raf = requestAnimationFrame(frame);
    stamps.push(t);
    while (t - stamps[0] > 500) stamps.shift();
    if (last) {
      const dt = t - last;
      if (dt < 250) {
        if (g) g.dts.push(dt);
        else {
          rest.push(dt);
          if (rest.length > 90) rest.shift();
        }
      }
    }
    last = t;
    if (t - lastDraw > 250) {
      lastDraw = t;
      fps = stamps.length > 1 ? ((stamps.length - 1) * 1000) / (t - stamps[0]) : 0;
      badge.textContent = `rAF ${fps.toFixed(0)} fps\n${report}`;
    }
  };
  raf = requestAnimationFrame(frame);
  document.addEventListener('touchstart', onStart, { capture: true, passive: true });
  document.addEventListener('touchend', onEnd, { capture: true, passive: true });
  document.addEventListener('touchcancel', onEnd, { capture: true, passive: true });
  return () => {
    cancelAnimationFrame(raf);
    window.clearTimeout(endTimer);
    document.removeEventListener('touchstart', onStart, true);
    document.removeEventListener('touchend', onEnd, true);
    document.removeEventListener('touchcancel', onEnd, true);
    hook = () => {};
  };
}
