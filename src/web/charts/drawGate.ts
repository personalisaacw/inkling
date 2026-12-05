/**
 * Decides when a chart draws in. One gate per chart instance: `reset()` when the chart is created
 * (first render, stage change remount, a StrictMode re-init), `take()` on every setOption.
 * Only the first take after a reset can draw, so polling updates never do.
 * Under reduced motion the first take is still consumed, so the draw is not saved up for later.
 */
export class DrawGate {
  private fresh = true;
  reset() {
    this.fresh = true;
  }
  take(reduced: boolean): boolean {
    const draw = this.fresh && !reduced;
    this.fresh = false;
    return draw;
  }
}
