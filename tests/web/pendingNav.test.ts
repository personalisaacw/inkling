import { describe, expect, it } from 'vitest';
import { PENDING_TTL_MS, PendingNav } from '../../src/web/swipe/pendingNav';

// The shell's routeChanged ignores a route change when consume() says it is its own navigate catching up, and slides
// to the route (a history pop) otherwise.
describe('PendingNav (the route catching up with our own navigate)', () => {
  it('swallows the route change of a navigate still resolving, so a slide to 2 is not pulled back to 1', () => {
    const p = new PendingNav();
    p.add(1); // slide to Posts came to rest, navigate(1) is resolving
    // ... the user taps Growth, a slide to 2 starts; the route reaches 1 before the promise resolves:
    expect(p.consume(1, 100)).toBe(true);
    // the later route change to 2 is ours too once its navigate is added
    p.add(2);
    expect(p.consume(2, 200)).toBe(true);
  });

  it('treats a route change with no pending navigate as a history pop', () => {
    expect(new PendingNav().consume(0, 0)).toBe(false);
  });

  it('a mark is used once', () => {
    const p = new PendingNav();
    p.add(1);
    expect(p.consume(1, 0)).toBe(true);
    expect(p.consume(1, 1)).toBe(false);
  });

  it('consuming a later target also retires the older marks it superseded', () => {
    const p = new PendingNav();
    p.add(1);
    p.add(2);
    expect(p.consume(2, 0)).toBe(true);
    expect(p.consume(1, 1)).toBe(false);
  });

  it('a settled mark expires, so it cannot swallow a later pop', () => {
    const p = new PendingNav();
    p.add(1);
    p.settled(1, 1000);
    expect(p.consume(1, 1000 + PENDING_TTL_MS + 1)).toBe(false);
  });

  it('a settled mark still counts inside its time to live', () => {
    const p = new PendingNav();
    p.add(1);
    p.settled(1, 1000);
    expect(p.consume(1, 1000 + PENDING_TTL_MS - 1)).toBe(true);
  });

  it('an unsettled mark never expires while the navigate is resolving', () => {
    const p = new PendingNav();
    p.add(1);
    expect(p.consume(1, 1e9)).toBe(true);
  });
});
