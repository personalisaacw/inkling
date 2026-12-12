// TEST ONLY (loaded by main.tsx only when ?swipe-test=1&swipe-floor=1|post): the calibration page for the perf spec.
// It moves the same clips with the same gesture maths and the same transform writes as the shell, with no app behind
// them: no React, no queries, no controller. What a swipe costs here is the floor; the shell is measured against it.
//   ?swipe-floor=1     three empty pages in a track, dragged and settled like the tab pager
//   ?swipe-floor=post  an empty post over an empty list, dragged right like the back-swipe
import { SWIPE } from './params';
import { backCommits, releaseVelocity, rubber, settleTarget, springAtRest, springStep, springZeta, type Sample } from './physics';
import { testMark } from './testHooks';

const px = (n: number) => `${Math.round(n * 100) / 100}px`;
const div = (cls: string, parent?: HTMLElement) => {
  const el = document.createElement('div');
  el.className = cls;
  parent?.appendChild(el);
  return el;
};

export function mountFloor(kind: string): void {
  const root = document.getElementById('root')!;
  root.innerHTML = '';
  const holder = div('', root);
  holder.style.cssText = 'padding:16px 1rem 0';
  const clip = div('swipe-clip', holder);
  clip.style.height = '2000px';
  const reveal = div('swipe-reveal', clip);
  const track = div('swipe-track', reveal);
  const pages = [0, 1, 2].map((i) => {
    const p = div('swipe-page', track);
    p.dataset.i = String(i);
    p.style.height = '2000px';
    return p;
  });
  const W = clip.clientWidth;
  const post = kind === 'post';
  let dim: HTMLElement | null = null;
  let postEl: HTMLElement | null = null;
  if (post) {
    clip.dataset.mode = 'post';
    dim = div('swipe-dim', reveal);
    postEl = div('swipe-post', clip);
    postEl.style.height = '2000px';
    div('swipe-shadow', postEl);
  }
  const shadow = postEl?.firstElementChild as HTMLElement | null;
  const restTransform = (i: number) => (i === 0 ? '' : `translateX(${-i * 100}%)`);
  if (!post) track.style.transform = '';

  let g: { x0: number; y0: number; lock: 'pending' | 'h' | 'no'; x: number; samples: Sample[]; anchor: number } | null = null;
  let raf = 0;

  const setTrack = (x: number) => void (track.style.transform = `translate3d(${px(x)},0,0)`);
  const setBack = (x: number) => {
    const p = Math.max(0, Math.min(1, x / W));
    postEl!.style.transform = `translate3d(${px(x)},0,0)`;
    const rx = Math.min(x, W) - W;
    reveal.style.transform = `translate3d(${px(rx)},0,0)`;
    track.style.transform = `translate3d(${px(-W - SWIPE.backParallax * W * (1 - p) - rx)},0,0)`;
    dim!.style.opacity = String(Math.round(SWIPE.backDim * (1 - p) * 1000) / 1000);
  };
  // Like the shell: the layers go to the compositor at touchstart, before the finger has moved.
  const prepare = () => {
    track.style.willChange = 'transform';
    if (post) {
      reveal.style.willChange = 'transform';
      postEl!.style.willChange = 'transform';
      dim!.style.willChange = 'opacity';
      shadow!.style.willChange = 'opacity';
    }
  };
  const begin = () => {
    testMark('swipe:begin');
    if (post) {
      dim!.style.opacity = String(SWIPE.backDim);
      shadow!.style.opacity = '1';
      track.style.opacity = '1';
    }
  };
  const spring = (from: number, to: number, v0: number, zeta: number, write: (x: number) => void, done: () => void) => {
    let s = { x: from, v: v0 };
    let last = 0;
    const step = (t: number) => {
      const dt = last ? Math.min((t - last) / 1000, 0.05) : 1 / 60;
      last = t;
      s = springStep(s, to, dt, SWIPE.response, zeta);
      if (springAtRest(s.x, s.v, to)) return done();
      write(s.x);
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  };

  const onStart = (e: TouchEvent) => {
    if (g || e.touches.length > 1) return;
    cancelAnimationFrame(raf);
    prepare();
    const t = e.changedTouches[0];
    g = { x0: t.clientX, y0: t.clientY, lock: 'pending', x: 0, samples: [{ t: e.timeStamp, x: t.clientX }], anchor: 0 };
  };
  const onMove = (e: TouchEvent) => {
    if (!g || g.lock === 'no') return;
    const t = e.touches[0];
    const dx = t.clientX - g.x0;
    const dy = t.clientY - g.y0;
    g.samples.push({ t: e.timeStamp, x: t.clientX });
    if (g.samples.length > 8) g.samples.shift();
    if (g.lock === 'pending') {
      if (Math.abs(dx) < SWIPE.slop && Math.abs(dy) < SWIPE.slop) return;
      if (Math.abs(dx) < Math.abs(dy) * SWIPE.lockRatio) return void (g.lock = 'no');
      g.lock = 'h';
      g.anchor = dx;
      begin();
    }
    if (e.cancelable) e.preventDefault();
    const raw = (post ? 0 : curTab() * -W) + (dx - g.anchor);
    if (post) {
      g.x = raw >= 0 ? Math.min(raw, W) : -rubber(-raw, SWIPE.rubber, W);
      setBack(g.x);
    } else {
      g.x = raw > 0 ? rubber(raw, SWIPE.rubber, W) : raw < -2 * W ? -2 * W - rubber(-2 * W - raw, SWIPE.rubber, W) : raw;
      setTrack(g.x);
    }
  };
  let tab = 0;
  const curTab = () => tab;
  const onEnd = (e: TouchEvent) => {
    const cur = g;
    g = null;
    if (!cur || cur.lock !== 'h') return;
    const v = e.type === 'touchcancel' ? 0 : releaseVelocity(cur.samples, e.timeStamp);
    const zeta = springZeta(v, false);
    if (post) {
      const commit = e.type !== 'touchcancel' && backCommits(cur.x, v, W);
      spring(cur.x, commit ? W : 0, v * 1000, zeta, setBack, () => {
        setBack(commit ? W : 0);
        testMark('swipe:rest');
        if (!commit) {
          postEl!.style.transform = '';
          reveal.style.transform = '';
          track.style.transform = restTransform(1);
        }
        for (const el of [track, reveal, postEl!, dim!, shadow!]) el.style.willChange = '';
        testMark('swipe:rendered');
      });
      return;
    }
    const target = e.type === 'touchcancel' ? tab : settleTarget({ offset: cur.x + tab * W, v, width: W, index: tab, count: 3 });
    spring(cur.x, -target * W, v * 1000, zeta, setTrack, () => {
      testMark('swipe:rest');
      tab = target;
      track.style.transform = restTransform(tab);
      track.style.willChange = '';
      testMark('swipe:rendered');
    });
  };
  document.addEventListener('touchstart', onStart, { passive: true });
  document.addEventListener('touchmove', onMove, { passive: false });
  document.addEventListener('touchend', onEnd);
  document.addEventListener('touchcancel', onEnd);
  // The post rests at 0: nothing is written until the first move (like the shell, whose rest is the empty style).
  if (post) {
    postEl!.style.transform = '';
    reveal.style.transform = '';
    track.style.transform = restTransform(1);
    dim!.style.opacity = '';
  }
  document.body.dataset.swipeFloor = kind;
}
