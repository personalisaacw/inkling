import type { CDPSession, Page } from '@playwright/test';

export const FRAME = 17;
export type Pt = { x: number; y: number };

/** Real CDP touch: any number of fingers, one move per frame so pointer and touch events fire like on a phone. */
export class Touches {
  private pts = new Map<number, Pt>();
  private constructor(private cdp: CDPSession) {}
  static async on(page: Page) {
    return new Touches(await page.context().newCDPSession(page));
  }
  private send(type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel', only?: number) {
    // touchStart/touchMove list every finger down; touchEnd lists the finger(s) that lift; touchCancel lists none.
    const list = type === 'touchCancel' ? [] : [...this.pts].filter(([id]) => only === undefined || id === only);
    return this.cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: list.map(([id, p]) => ({ x: p.x, y: p.y, id })),
    });
  }
  down(p: Pt, id = 1) {
    this.pts.set(id, p);
    return this.send('touchStart');
  }
  async move(p: Pt, id = 1) {
    this.pts.set(id, p);
    await this.send('touchMove');
  }
  /** Straight line from the finger's last position, `steps` frames long. */
  async drag(to: Pt, steps: number, id = 1) {
    const from = this.pts.get(id)!;
    for (let i = 1; i <= steps; i++) {
      // Frame pacing: at least one frame between moves (the dispatch itself can take longer on a busy machine).
      await Promise.all([
        this.move({ x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps }, id),
        new Promise((r) => setTimeout(r, FRAME)),
      ]);
    }
  }
  /** Move by (dx, dy) per frame for `frames` frames. */
  async creep(dx: number, dy: number, frames: number, id = 1) {
    const from = this.pts.get(id)!;
    await this.drag({ x: from.x + dx * frames, y: from.y + dy * frames }, frames, id);
  }
  pause(ms: number) {
    return new Promise((r) => setTimeout(r, ms));
  }
  async up(id = 1) {
    await this.send('touchEnd', id);
    this.pts.delete(id);
  }
  async cancel() {
    await this.send('touchCancel');
    this.pts.clear();
  }
}
