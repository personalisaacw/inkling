// The phone shell's imperative half: geometry, the pill-tap slide and the role swap. React renders the DOM once;
// everything that moves is written here, straight to style, never through state.
//
// Layout (see styles.css .swipe-*):
//  - .swipe-clip is the only in-flow box. Its height is set (not measured) to the active page's cached height, so
//    the window's scroll range is the active page's, exactly as before, and a role swap needs no measuring.
//  - Pages are absolute and side by side inside .swipe-track (never hidden: real size, real layout).
//  - The window scroll belongs to the active page. A neighbour shows at its own remembered offset through
//    translateY(scroll - offset), written at rest only.
import { SWIPE } from './params';
import { springAtRest, springStep } from './physics';
import { backgroundQueue } from './queue';
import type { Mode } from './arbiter';
import { setActivity } from './activity';
import type { SwipeEls, SwipeHandle } from './handle';
import { offsetFor, save, type Tab } from './scrollMemory';

/** The clip extends past the page by this much so tile shadows are not cut at the page edges. */
export const SLACK_TOP = 16;
export const SLACK_BOTTOM = 32;
const SLACK = SLACK_TOP + SLACK_BOTTOM;
const SCROLL_REST_MS = 120;

export interface ShellRefs {
  clip: HTMLElement;
  track: HTMLElement;
  pages: HTMLElement[];
  /** The `.page-root` that holds the header, the clip and the bottom padding. */
  root: HTMLElement;
  post(): HTMLElement | null;
  dim(): HTMLElement | null;
  shadow(): HTMLElement | null;
}

export interface ShellDeps {
  /** Navigates to the tab (after a slide came to rest). */
  navigate(tab: Tab): Promise<unknown> | void;
  /** Make sure the Growth page is mounted (it is lazy). */
  ensureGrowth(): void;
  reducedMotion(): boolean;
}

interface Slide {
  to: number;
  index: Tab;
  x: number;
  v: number;
  zeta: number;
  last: number;
  raf: number;
  go: boolean;
}

const px = (n: number) => `${Math.round(n * 100) / 100}px`;
const restTransform = (index: number) => (index === 0 ? '' : `translateX(${-index * 100}%)`);

export class ShellController implements SwipeHandle {
  private modeNow: Mode = 'tabs';
  private visible: Tab = 0;
  private heights = [0, 0, 0];
  private chrome = 0;
  private pageW = 0;
  private slide: Slide | null = null;
  private scrollTimer = 0;
  private ro: ResizeObserver | null = null;
  private lastY: (string | null)[] = [null, null, null];
  /** The window scroll when the running slide began: the router's reset to top must not move the page sliding away. */
  private holdY = 0;
  private cleanup: Array<() => void> = [];
  /** True from the first frame of a gesture or slide until it has come to rest. */
  private moving = false;
  /** The track's x right now (px), kept for a slide that starts from a drag. */
  private curX = 0;
  /** The tab the route is on, and the tabs this shell has navigated to that the route has not reached yet. */
  private routeTab: Tab = 0;
  private navTargets: Tab[] = [];

  constructor(
    private refs: ShellRefs,
    private deps: ShellDeps,
  ) {}

  get els(): SwipeEls {
    const { track, pages } = this.refs;
    return {
      track,
      pages,
      postLayer: this.refs.post(),
      underlay: this.modeNow === 'post' ? pages[1] : null,
      dim: this.refs.dim(),
      shadow: this.refs.shadow(),
    };
  }

  // ---------- lifecycle ----------
  attach(mode: Mode, index: Tab): void {
    const { clip, pages } = this.refs;
    this.pageW = clip.clientWidth;
    this.heights = pages.map((p) => p.offsetHeight);
    this.ro = new ResizeObserver((entries) => this.onResize(entries));
    for (const el of [clip, ...pages]) this.ro.observe(el);
    const onScroll = () => this.onScroll();
    const onResize = () => {
      this.pageW = clip.clientWidth;
      this.measureChrome();
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize);
    this.cleanup.push(
      () => window.removeEventListener('scroll', onScroll),
      () => window.removeEventListener('resize', onResize),
    );
    this.modeNow = mode;
    this.visible = index;
    this.routeTab = index;
    if (mode === 'tabs') clip.style.height = px(this.heights[index]);
    this.measureChrome();
    // First paint: nothing to restore (the browser owns the scroll of a reload); just place everything.
    this.rest(index, mode, false);
  }

  detach(): void {
    this.cancelSlide();
    this.ro?.disconnect();
    clearTimeout(this.scrollTimer);
    for (const c of this.cleanup.splice(0)) c();
    setActivity({ activeTab: null, gesture: false });
  }

  // ---------- SwipeHandle ----------
  mode(): Mode {
    return this.modeNow;
  }
  activeIndex(): number {
    return this.visible;
  }
  sliding(): boolean {
    return this.slide !== null;
  }

  width(): number {
    return this.pageW || window.innerWidth;
  }

  grab(): number {
    const s = this.slide;
    if (s) {
      cancelAnimationFrame(s.raf);
      this.curX = s.x;
      this.slide = null;
    } else if (!this.moving) {
      this.beginMotion(Math.min(2, this.visible + 1) as Tab);
      this.curX = -this.visible * this.width();
    }
    return this.curX;
  }

  setTrackX(x: number): void {
    this.curX = x;
    this.refs.track.style.transform = `translate3d(${px(x)},0,0)`;
  }

  syncNeighbours(): void {
    this.place(window.scrollY);
  }

  settleSwap(index: number): void {
    this.rest(clampTab(index), 'tabs', true);
  }

  slideTo(index: number, v0 = 0, zeta: number = SWIPE.zetaSettle): void {
    this.slideInternal(index, v0, true, zeta);
  }

  // ---------- mode and route changes (called from the shell's layout effect) ----------
  /** The route changed to `mode` / tab `index`. A tab change inside tab mode slides; anything else snaps. */
  routeChanged(mode: Mode, index: Tab): void {
    if (mode !== this.modeNow) {
      this.cancelSlide();
      this.modeNow = mode;
      this.navTargets = [];
      if (mode === 'tabs') this.routeTab = index;
      this.rest(index, mode, mode === 'tabs');
      return;
    }
    if (mode !== 'tabs') return;
    this.routeTab = index;
    // The route catching up with a navigate this shell started is not a history pop: the pages already show it.
    const pending = this.navTargets.indexOf(index);
    if (pending >= 0) {
      this.navTargets.splice(0, pending + 1);
      // The user moved on while it resolved (dragged back to the old tab): put the URL where the pages are.
      if (!this.slide && !this.moving && this.visible !== index) this.navigateTo(this.visible);
      return;
    }
    if (this.slide ? this.slide.index !== index : this.moving || this.visible !== index) this.slideInternal(index, 0, false);
  }

  private navigateTo(tab: Tab): Promise<unknown> | void {
    if (tab === this.routeTab) return;
    this.navTargets.push(tab);
    return this.deps.navigate(tab);
  }

  /** After the router has reset the window scroll for a navigation: put the visible tab back where it was left. */
  afterRender(samePath = false): void {
    // Tapping the tab you are on scrolls it to the top, as today: leave the router's reset alone.
    const busy = this.slide !== null || this.moving;
    if (this.modeNow !== 'tabs' || (samePath && !busy)) return;
    const y = busy ? this.holdY : this.offset(this.visible);
    if (Math.abs(window.scrollY - y) > 1) this.scrollNow(y);
  }

  // ---------- slide ----------
  private slideInternal(index: number, v0: number, go: boolean, zeta: number = SWIPE.zetaSettle): void {
    if (this.modeNow !== 'tabs') return;
    const target = clampTab(index);
    if (!this.slide && !this.moving && target === this.visible) return;
    if (!this.slide && !this.moving) this.beginMotion(target);
    const W = this.width();
    const prev = this.slide;
    const x = prev ? prev.x : this.moving ? this.curX : -this.visible * W;
    const v = prev ? prev.v : v0;
    if (prev) cancelAnimationFrame(prev.raf);
    const s: Slide = {
      to: -target * W,
      index: target,
      x,
      v,
      zeta: this.deps.reducedMotion() ? SWIPE.zetaSettle : zeta,
      last: 0,
      raf: 0,
      go,
    };
    this.slide = s;
    s.raf = requestAnimationFrame((t) => this.frame(t));
  }

  private beginMotion(target: Tab): void {
    this.moving = true;
    this.holdY = window.scrollY;
    save(this.visible, this.holdY);
    setActivity({ gesture: true });
    backgroundQueue.gestureStart();
    if (target === 2) this.deps.ensureGrowth();
    this.place(window.scrollY);
    this.refs.track.style.willChange = 'transform';
  }

  private frame(t: number): void {
    const s = this.slide;
    if (!s) return;
    const dt = s.last ? Math.min((t - s.last) / 1000, 0.05) : 1 / 60;
    s.last = t;
    const r = springStep({ x: s.x, v: s.v }, s.to, dt, SWIPE.response, s.zeta);
    s.x = r.x;
    s.v = r.v;
    if (springAtRest(s.x, s.v, s.to)) {
      this.finish(s);
      return;
    }
    this.setTrackX(s.x);
    s.raf = requestAnimationFrame((n) => this.frame(n));
  }

  private finish(s: Slide): void {
    this.slide = null;
    this.moving = false;
    this.refs.track.style.willChange = '';
    this.settleSwap(s.index);
    const done = () => {
      // A slide or drag that started while the route resolved owns the flag now.
      if (this.slide || this.moving) return;
      setActivity({ gesture: false });
      backgroundQueue.gestureEnd();
    };
    const nav = s.go ? this.navigateTo(s.index) : undefined;
    if (!nav) return done();
    // The route changes after rest; the pages stay frozen until it has rendered. A route that never reports
    // back must not swallow a later history pop, so the pending mark expires.
    const forget = () => {
      setTimeout(() => {
        const i = this.navTargets.indexOf(s.index);
        if (i >= 0) this.navTargets.splice(i, 1);
      }, 500);
      done();
    };
    void Promise.resolve(nav).then(forget, forget);
  }

  private cancelSlide(): void {
    const s = this.slide;
    if (!s && !this.moving) return;
    if (s) cancelAnimationFrame(s.raf);
    this.slide = null;
    this.moving = false;
    this.refs.track.style.willChange = '';
    setActivity({ gesture: false });
    backgroundQueue.gestureEnd();
  }

  // ---------- geometry ----------
  private docHeight(tab: number): number {
    return this.chrome + this.heights[tab] - SLACK;
  }

  private offset(tab: Tab): number {
    return offsetFor(tab, this.docHeight(tab), window.innerHeight);
  }

  private scrollNow(y: number): void {
    window.scrollTo({ top: y, left: 0, behavior: 'instant' });
  }

  /** What the page-root holds besides the clip: header, paddings, the body's bottom padding for the pill. */
  private measureChrome(): void {
    const { clip, root } = this.refs;
    const bodyPad = parseFloat(getComputedStyle(document.body).paddingBottom) || 0;
    this.chrome = root.offsetHeight - (clip.offsetHeight - SLACK) + bodyPad;
  }

  /**
   * Makes `index` the page that owns the window scroll (tabs) or parks the pages under the post (post).
   * `restore` puts the window at the page's remembered offset; the neighbours are pinned against the result.
   */
  private rest(index: Tab, mode: Mode, restore: boolean): void {
    const { clip, track, pages } = this.refs;
    this.visible = index;
    setActivity({ activeTab: index });
    pages.forEach((p, i) => {
      const on = mode === 'tabs' && i === index;
      p.toggleAttribute('data-active', on);
      p.inert = !on;
    });
    track.style.transform = restTransform(index);
    this.curX = -index * this.width();
    if (mode === 'tabs') {
      clip.style.height = px(this.heights[index]);
      if (restore) this.scrollNow(this.offset(index));
      save(index, window.scrollY);
      this.place(window.scrollY);
    } else {
      clip.style.height = '';
      this.place(0);
    }
  }

  /** Pin each neighbour at its remembered offset against window scroll `s`. A style write; no layout. */
  private place(s: number): void {
    this.refs.pages.forEach((p, i) => {
      const tab = i as Tab;
      const active = this.modeNow === 'tabs' && tab === this.visible;
      const next = active ? '' : `translateY(${px(s - this.offset(tab))})`;
      if (this.lastY[i] === next) return;
      this.lastY[i] = next;
      p.style.transform = next;
    });
  }

  // ---------- observers ----------
  private onResize(entries: ResizeObserverEntry[]): void {
    let visibleChanged = false;
    for (const e of entries) {
      const size = e.borderBoxSize?.[0];
      if (e.target === this.refs.clip) {
        const w = size?.inlineSize ?? this.pageW;
        if (w !== this.pageW) this.pageW = w;
        continue;
      }
      const i = this.refs.pages.indexOf(e.target as HTMLElement);
      if (i < 0) continue;
      const h = size?.blockSize ?? (e.target as HTMLElement).offsetHeight;
      if (h === this.heights[i]) continue;
      this.heights[i] = h;
      if (i === this.visible && this.modeNow === 'tabs') visibleChanged = true;
    }
    if (visibleChanged) this.refs.clip.style.height = px(this.heights[this.visible]);
    // A neighbour's clamp depends on its height; re-pin at rest only.
    if (!this.slide && !this.moving) this.place(this.modeNow === 'tabs' ? window.scrollY : 0);
  }

  private onScroll(): void {
    if (this.modeNow !== 'tabs' || this.slide || this.moving) return;
    save(this.visible, window.scrollY);
    clearTimeout(this.scrollTimer);
    this.scrollTimer = window.setTimeout(() => this.place(window.scrollY), SCROLL_REST_MS);
  }
}

function clampTab(i: number): Tab {
  return Math.max(0, Math.min(2, Math.round(i))) as Tab;
}
