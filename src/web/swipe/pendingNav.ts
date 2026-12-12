// Bookkeeping for tab navigations the shell started itself. The route catching up with one of them is not a history
// pop: the pages already show it. A mark expires shortly after its navigate settled, so a route that never reports
// back cannot swallow a later real pop.
export const PENDING_TTL_MS = 500;

interface Mark {
  tab: number;
  /** null while the navigate is still resolving. */
  until: number | null;
}

export class PendingNav {
  private marks: Mark[] = [];

  add(tab: number): void {
    this.marks.push({ tab, until: null });
  }

  /** The navigate to `tab` has settled (resolved or failed): its mark now has a time to live. */
  settled(tab: number, now: number): void {
    const m = this.marks.find((x) => x.tab === tab && x.until === null);
    if (m) m.until = now + PENDING_TTL_MS;
  }

  /** True when the route reaching `tab` is one of ours (it and every older mark are used up). */
  consume(tab: number, now: number): boolean {
    this.marks = this.marks.filter((m) => m.until === null || m.until > now);
    const i = this.marks.findIndex((m) => m.tab === tab);
    if (i < 0) return false;
    this.marks.splice(0, i + 1);
    return true;
  }

  clear(): void {
    this.marks = [];
  }
}
