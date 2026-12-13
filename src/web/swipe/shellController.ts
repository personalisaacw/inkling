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
import { settleKeyframes } from './settleKeyframes';
import { PendingNav } from './pendingNav';
import { backgroundQueue } from './queue';
import type { Mode } from './arbiter';
import { setActivity } from './activity';
import type { SwipeEls, SwipeHandle } from './handle';
import { offsetFor, save, type Tab } from './scrollMemory';
import { meterSettled } from './meter';
import { SWIPE_ENGINE_OVERRIDE, testMark } from './testHooks';

/** The clip extends past the page by this much so tile shadows are not cut at the page edges. */
export const SLACK_TOP = 16;
export const SLACK_BOTTOM = 32;
const SLACK = SLACK_TOP + SLACK_BOTTOM;
const SCROLL_REST_MS = 120;
/** The latest a settled swipe keeps the gesture open for a route that has not rendered yet (the queue then waits its own quiet period). */
const GESTURE_CAP_MS = 300;

export interface ShellRefs {
  clip: HTMLElement;
  /** Clips the list (and its dim) to the strip left of the post while a back-swipe runs. */
  reveal: HTMLElement;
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
  /**
   * A slide or drag came to rest: finish whatever the background warm-up has not (Growth, when a fast swipe got
   * there first). Never mounts anything itself; it queues the remaining steps as high-priority jobs.
   */
  settled(): void;
  /** Navigates to the Posts list exactly as "← Posts" does, minus the view transition (the motion already happened). */
  back(): Promise<unknown> | void;
  reducedMotion(): boolean;
}

/**
 * How a tab settle is driven. 'raf' integrates the spring per frame; 'waapi' hands sampled keyframes to the compositor.
 * The back-swipe stays on rAF either way (post, clip, counter-moved track and dim must move in lockstep, and the clip
 * and shadow clamp at the page width, which one-animation-per-element keyframes would have to reproduce).
 */
export const SETTLE_ENGINE: 'raf' | 'waapi' = 'raf';

interface Slide {
  to: number;
  index: Tab;
  x: number;
  v: number;
  zeta: number;
  last: number;
  raf: number;
  go: boolean;
  /** waapi engine: the running animation, and when it started (for the state at an interrupt). */
  anim?: Animation;
  t0?: number;
  x0?: number;
  v0?: number;
}

interface BackSlide {
  commit: boolean;
  to: number;
  x: number;
  v: number;
  zeta: number;
  last: number;
  raf: number;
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
  private pendingNav = new PendingNav();
  /** A back-swipe's motion: the post follows the finger (backing), then springs (backSlide). */
  private backing = false;
  private backX = 0;
  private backSlide: BackSlide | null = null;
  /** A committed back-swipe has put the post off screen and is waiting for the route to follow. */
  private leaving = false;
  private gestureOn = false;
  /** will-change is set for a touch that has not started moving anything yet (prepare). */
  private prepared = false;
  private rolesRaf = 0;
  /** False until attach has placed everything for the first paint. */
  private attached = false;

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
    this.attached = true;
  }

  detach(): void {
    cancelAnimationFrame(this.rolesRaf);
    this.cancelSlide();
    document.documentElement.removeAttribute('data-swiping');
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
    return this.slide !== null || this.backSlide !== null;
  }

  width(): number {
    return this.pageW || window.innerWidth;
  }

  prepare(prePaint = false): void {
    if (this.prepared || this.moving) return;
    this.prepared = true;
    this.willChange('transform');
    if (prePaint && this.modeNow === 'post') this.prePaintList(true);
  }

  /** The list under the post is shown through the reveal clip, which at x = 0 sits entirely off screen: paint it now, hidden. */
  private prePaintList(on: boolean): void {
    const { track, reveal } = this.refs;
    const { dim, shadow } = this.els;
    if (on) {
      const W = this.width();
      track.style.opacity = '1';
      reveal.style.transform = `translate3d(${px(-W)},0,0)`;
      track.style.transform = `translate3d(${px(-SWIPE.backParallax * W)},0,0)`;
      if (dim) dim.style.opacity = String(SWIPE.backDim);
      if (shadow) shadow.style.opacity = '1';
      return;
    }
    track.style.opacity = '';
    reveal.style.transform = '';
    track.style.transform = restTransform(this.visible);
    if (dim) dim.style.opacity = '';
    if (shadow) shadow.style.opacity = '';
  }

  unprepare(): void {
    if (!this.prepared) return;
    this.prepared = false;
    if (!this.moving) {
      this.willChange('');
      if (this.modeNow === 'post') this.prePaintList(false);
    }
  }

  /** The will-change of every layer a gesture in the current mode moves (beginMotion / beginBack set the same). */
  private willChange(v: 'transform' | ''): void {
    const { track, reveal } = this.refs;
    track.style.willChange = v;
    if (this.modeNow !== 'post') return;
    reveal.style.willChange = v;
    const { postLayer, dim, shadow } = this.els;
    if (postLayer) postLayer.style.willChange = v;
    if (dim) dim.style.willChange = v && 'opacity';
    if (shadow) shadow.style.willChange = v && 'opacity';
  }

  grab(): number {
    const s = this.slide;
    if (s) {
      this.stopSlide(s);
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

  settleSwap(index: number): void {
    this.rest(clampTab(index), 'tabs', true, true);
  }

  slideTo(index: number, v0 = 0, zeta: number = SWIPE.zetaSettle): void {
    this.slideInternal(index, v0, true, zeta);
  }

  // ---------- mode and route changes (called from the shell's layout effect) ----------
  /** The route changed to `mode` / tab `index`. A tab change inside tab mode slides; anything else snaps. */
  routeChanged(mode: Mode, index: Tab): void {
    if (mode !== this.modeNow) {
      if (this.prepared) {
        // The full unprepare, while modeNow is still the mode that prepared: the list pre-painted for a post goes back.
        this.prepared = false;
        this.willChange('');
        if (this.modeNow === 'post') this.prePaintList(false);
      }
      this.cancelSlide();
      // A committed back-swipe has already put the list on screen: its role flip can wait a frame like a settle's.
      const afterBack = this.leaving && mode === 'tabs';
      this.leaving = false;
      this.modeNow = mode;
      this.pendingNav.clear();
      if (mode === 'tabs') this.routeTab = index;
      this.rest(index, mode, mode === 'tabs', afterBack);
      return;
    }
    if (mode !== 'tabs') return;
    this.routeTab = index;
    // The route catching up with a navigate this shell started is not a history pop: the pages already show it.
    if (this.pendingNav.consume(index, performance.now())) {
      // The user moved on while it resolved (dragged back to the old tab): put the URL where the pages are.
      if (!this.slide && !this.moving && this.visible !== index) this.navigateTo(this.visible);
      return;
    }
    if (this.slide ? this.slide.index !== index : this.moving || this.visible !== index) this.slideInternal(index, 0, false);
  }

  private navigateTo(tab: Tab): Promise<unknown> | void {
    if (tab === this.routeTab) return;
    this.pendingNav.add(tab);
    return this.deps.navigate(tab);
  }

  /** After the router has reset the window scroll for a navigation: put the visible tab back where it was left. */
  afterRender(samePath = false): void {
    testMark('swipe:rendered');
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
    // Stop first: under waapi only stopSlide brings prev.x / prev.v up to where the track is.
    if (prev) this.stopSlide(prev);
    const x0 = prev ? prev.x : this.moving ? this.curX : -this.visible * W;
    const v = prev ? prev.v : v0;
    const s: Slide = {
      to: -target * W,
      index: target,
      x: x0,
      v,
      zeta: this.deps.reducedMotion() ? SWIPE.zetaSettle : zeta,
      last: 0,
      raf: 0,
      go,
    };
    this.slide = s;
    if ((SWIPE_ENGINE_OVERRIDE ?? SETTLE_ENGINE) === 'waapi' && typeof this.refs.track.animate === 'function') this.startAnimation(s);
    else s.raf = requestAnimationFrame((t) => this.frame(t));
  }

  /** waapi engine: the whole settle as one transform animation on the track. */
  private startAnimation(s: Slide): void {
    const { keyframes, durationMs } = settleKeyframes({ from: s.x, to: s.to, v0: s.v / 1000, response: SWIPE.response, zeta: s.zeta });
    s.x0 = s.x;
    s.v0 = s.v;
    s.t0 = performance.now();
    this.setTrackX(s.x);
    const anim = this.refs.track.animate(keyframes, { duration: durationMs, fill: 'forwards' });
    s.anim = anim;
    anim.onfinish = () => {
      if (this.slide !== s) return;
      s.x = s.to;
      s.v = 0;
      this.setTrackX(s.to);
      anim.cancel();
      this.finish(s);
    };
  }

  /** Stops a running settle and leaves s.x / s.v at where it was (what a grab or a retarget continues from). */
  private stopSlide(s: Slide): void {
    cancelAnimationFrame(s.raf);
    const anim = s.anim;
    if (!anim) return;
    anim.onfinish = null;
    const m = new DOMMatrixReadOnly(getComputedStyle(this.refs.track).transform);
    const elapsedMs = Number(anim.currentTime ?? performance.now() - s.t0!);
    anim.cancel();
    s.anim = undefined;
    // Position from what is on screen; velocity from the same spring, advanced by the time elapsed.
    const r = springStep({ x: s.x0!, v: s.v0! }, s.to, Math.max(0, elapsedMs / 1000), SWIPE.response, s.zeta);
    s.x = m.m41;
    s.v = r.v;
    this.setTrackX(s.x);
  }

  private beginMotion(target: Tab): void {
    this.setMoving(true);
    this.prepared = false;
    this.holdY = window.scrollY;
    save(this.visible, this.holdY);
    setActivity({ gesture: true });
    backgroundQueue.gestureStart();
    this.place(window.scrollY);
    this.refs.track.style.willChange = 'transform';
    testMark('swipe:begin');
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
    testMark('swipe:rest');
    this.slide = null;
    this.setMoving(false);
    this.refs.track.style.willChange = '';
    this.settleSwap(s.index);
    this.deps.settled();
    let ended = false;
    const done = () => {
      if (ended) return;
      ended = true;
      // A slide or drag that started while the route resolved owns the flag now.
      if (this.slide || this.moving) return;
      setActivity({ gesture: false });
      backgroundQueue.gestureEnd();
      meterSettled();
    };
    const nav = s.go ? this.navigateTo(s.index) : undefined;
    if (!nav) return done();
    // The gesture ends when the route has rendered, or 300 ms after rest, whichever comes first: a slow route (a cold
    // Growth chunk on a bad network) must not keep the queue paused and the other pages frozen for as long as it takes.
    const cap = setTimeout(done, GESTURE_CAP_MS);
    // The route changes after rest; the pages stay frozen until it has rendered. A route that never reports
    // back must not swallow a later history pop, so the pending mark expires.
    const forget = () => {
      this.pendingNav.settled(s.index, performance.now());
      clearTimeout(cap);
      done();
    };
    void Promise.resolve(nav).then(forget, forget);
  }

  private cancelSlide(): void {
    const s = this.slide;
    if (this.backing) {
      if (this.backSlide) cancelAnimationFrame(this.backSlide.raf);
      this.backSlide = null;
      this.clearBack();
      this.setMoving(false);
      this.closeGesture();
      return;
    }
    if (!s && !this.moving) return;
    if (s) this.stopSlide(s);
    this.slide = null;
    this.setMoving(false);
    this.refs.track.style.willChange = '';
    setActivity({ gesture: false });
    backgroundQueue.gestureEnd();
    meterSettled();
  }

  // ---------- back-swipe (post over the Posts list) ----------
  backGrab(): number | null {
    if (this.modeNow !== 'post' || this.leaving) return null;
    const b = this.backSlide;
    if (b) {
      cancelAnimationFrame(b.raf);
      this.backX = b.x;
      this.backSlide = null;
    } else if (!this.backing) {
      this.beginBack();
    }
    return this.backX;
  }

  private beginBack(): void {
    const { clip, track } = this.refs;
    this.backing = true;
    this.setMoving(true);
    this.prepared = false;
    this.backX = 0;
    this.openGesture();
    // The list is laid out under the post at its own remembered offset: pin it against the post's scroll.
    this.place(window.scrollY);
    // A post shorter than the screen must still have the list behind its whole height.
    const room = window.innerHeight - clip.getBoundingClientRect().top;
    if (clip.offsetHeight < room) clip.style.minHeight = px(room);
    track.style.opacity = '1';
    track.style.willChange = 'transform';
    // The list is revealed through a clip that ends at the post's left edge, so the post is never painted opaque.
    this.refs.reveal.style.willChange = 'transform';
    const { postLayer, dim, shadow } = this.els;
    if (postLayer) {
      postLayer.style.willChange = 'transform';
    }
    if (dim) {
      dim.style.willChange = 'opacity';
      dim.style.opacity = String(SWIPE.backDim);
    }
    if (shadow) {
      shadow.style.willChange = 'opacity';
      shadow.style.opacity = '1';
    }
    testMark('swipe:begin');
  }

  setBackX(x: number): void {
    if (!this.backing) return;
    this.backX = x;
    const W = this.width();
    const p = Math.max(0, Math.min(1, x / W));
    const { postLayer, dim } = this.els;
    if (postLayer) postLayer.style.transform = `translate3d(${px(x)},0,0)`;
    // The clip is the strip left of the post: [x - W, x] in screen space, with the track counter-moved so the list
    // keeps its own position (-30% -> 0). Left of the start (x < 0) the clip is entirely off screen.
    const rx = Math.min(x, W) - W;
    this.refs.reveal.style.transform = `translate3d(${px(rx)},0,0)`;
    this.refs.track.style.transform = `translate3d(${px(-W - SWIPE.backParallax * W * (1 - p) - rx)},0,0)`;
    if (dim) dim.style.opacity = String(Math.round(SWIPE.backDim * (1 - p) * 1000) / 1000);
  }

  backTo(commit: boolean, v0 = 0, zeta: number = SWIPE.zetaSettle): void {
    if (!this.backing || this.leaving) return;
    if (this.backSlide) cancelAnimationFrame(this.backSlide.raf);
    const s: BackSlide = {
      commit,
      to: commit ? this.width() : 0,
      x: this.backX,
      v: v0,
      zeta: this.deps.reducedMotion() ? SWIPE.zetaSettle : zeta,
      last: 0,
      raf: 0,
    };
    this.backSlide = s;
    s.raf = requestAnimationFrame((t) => this.backFrame(t));
  }

  private backFrame(t: number): void {
    const s = this.backSlide;
    if (!s) return;
    const dt = s.last ? Math.min((t - s.last) / 1000, 0.05) : 1 / 60;
    s.last = t;
    const r = springStep({ x: s.x, v: s.v }, s.to, dt, SWIPE.response, s.zeta);
    s.x = r.x;
    s.v = r.v;
    if (springAtRest(s.x, s.v, s.to)) return this.finishBack(s);
    this.setBackX(s.x);
    s.raf = requestAnimationFrame((n) => this.backFrame(n));
  }

  private finishBack(s: BackSlide): void {
    testMark('swipe:rest');
    this.backSlide = null;
    this.setMoving(false);
    if (!s.commit) {
      this.clearBack();
      this.closeGesture();
      return;
    }
    // Off screen and at rest: now the route follows, with no motion of its own. The post stays where it went until
    // the route replaces it (routeChanged clears the rest).
    this.setBackX(s.to);
    this.leaving = true;
    const settle = () => {
      // The route did not leave the post (navigation failed or was superseded): bring the post back.
      if (this.leaving && this.modeNow === 'post' && !this.backSlide && !this.moving) {
        this.leaving = false;
        this.clearBack();
      }
      if (!this.backing && !this.moving) this.closeGesture();
    };
    void Promise.resolve(this.deps.back()).then(settle, settle);
  }

  /** Puts everything a back-swipe touched back to its resting style. */
  private clearBack(): void {
    this.backing = false;
    this.backX = 0;
    const { clip, track, reveal } = this.refs;
    clip.style.minHeight = '';
    reveal.style.transform = '';
    reveal.style.willChange = '';
    track.style.opacity = '';
    track.style.willChange = '';
    track.style.transform = restTransform(this.visible);
    const { postLayer, dim, shadow } = this.els;
    if (postLayer) {
      postLayer.style.transform = '';
      postLayer.style.willChange = '';
    }
    if (dim) {
      dim.style.opacity = '';
      dim.style.willChange = '';
    }
    if (shadow) {
      shadow.style.opacity = '';
      shadow.style.willChange = '';
    }
    this.curX = -this.visible * this.width();
    this.place(this.modeNow === 'tabs' ? window.scrollY : 0);
  }

  /** `moving` also marks <html>, so fixed chrome that lives outside the pages (the goal capsule) can step aside while they slide. */
  private setMoving(on: boolean): void {
    this.moving = on;
    document.documentElement.toggleAttribute('data-swiping', on);
  }

  private openGesture(): void {
    if (this.gestureOn) return;
    this.gestureOn = true;
    setActivity({ gesture: true });
    backgroundQueue.gestureStart();
  }

  private closeGesture(): void {
    if (!this.gestureOn) return;
    this.gestureOn = false;
    setActivity({ gesture: false });
    backgroundQueue.gestureEnd();
    meterSettled();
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
  private rest(index: Tab, mode: Mode, restore: boolean, deferRoles = false): void {
    const { clip, track, pages } = this.refs;
    this.visible = index;
    setActivity({ activeTab: index });
    // data-active and inert restyle everything under the two pages that change (hundreds of elements): at the end of
    // a swipe that is most of the role-swap frame, so it goes to the next frame. Nothing is moving then and a touch
    // cannot land in between (it would catch the page, which is already at rest).
    cancelAnimationFrame(this.rolesRaf);
    const flip = (list: number[]) =>
      list.forEach((i) => {
        const on = mode === 'tabs' && i === index;
        pages[i].toggleAttribute('data-active', on);
        pages[i].inert = !on;
      });
    const others = [0, 1, 2].filter((i) => i !== index);
    if (mode === 'post' && this.attached) {
      // Entering a post (inside the view transition's update when there is one). The list's names go now: the new
      // state is captured next and they would clash with the post's. Inert and the underlay's placement (its
      // innerHeight read forced a style and layout of everything in the update) wait two frames. Nothing on the pages
      // can be reached meanwhile because the post layer (z-index 2, covering the clip) takes every pointer; during a
      // view transition the transition does too.
      pages.forEach((p) => p.toggleAttribute('data-active', false));
      this.rolesRaf = requestAnimationFrame(() => {
        this.rolesRaf = requestAnimationFrame(() => {
          flip([index, ...others]);
          // A back-swipe that began meanwhile has placed the underlay against its own scroll.
          if (!this.moving) this.place(0);
          testMark('swipe:roles');
        });
      });
    } else if (deferRoles) {
      // One page per frame (about half the restyle each): the page that becomes the active one first.
      this.rolesRaf = requestAnimationFrame(() => {
        flip([index]);
        this.rolesRaf = requestAnimationFrame(() => {
          flip(others);
          testMark('swipe:roles');
        });
      });
    } else {
      flip([index, ...others]);
      testMark('swipe:roles');
    }
    track.style.transform = restTransform(index);
    this.curX = -index * this.width();
    if (mode === 'tabs') {
      clip.style.height = px(this.heights[index]);
      if (restore) this.scrollNow(this.offset(index));
      save(index, window.scrollY);
      this.place(window.scrollY);
    } else {
      clip.style.height = '';
      // Entering a post places the underlay with the role flip above; the first paint places it now.
      if (!this.attached) this.place(0);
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
