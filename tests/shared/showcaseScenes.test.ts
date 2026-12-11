import { describe, expect, it } from 'vitest';
import { SCENES, resolveCallout, scenarioError } from '../../scripts/showcase/scenes';

describe('showcase scenes', () => {
  it('has unique scene ids', () => {
    const ids = SCENES.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('gives every scene 2-3 callouts with short text', () => {
    for (const s of SCENES) {
      expect(s.callouts.length, s.id).toBeGreaterThanOrEqual(2);
      expect(s.callouts.length, s.id).toBeLessThanOrEqual(3);
      for (const c of s.callouts) {
        expect((c.emphasis ? `${c.emphasis} ` : '').length + c.text.length, `${s.id}: ${c.text}`).toBeLessThanOrEqual(32);
      }
    }
  });

  it('defines the cover: dark only, desktop and mobile Home, three callouts in order', () => {
    const cover = SCENES.find((s) => s.id === 'cover');
    expect(cover).toBeDefined();
    expect(cover!.kind).toBe('cover');
    expect(cover!.schemes).toEqual(['dark']);
    expect(cover!.shots.map((s) => [s.route, s.viewport])).toEqual([
      ['/', 'cover'],
      ['/', 'mobile'],
    ]);
    expect(cover!.callouts).toHaveLength(3);
    expect(cover!.callouts[1]!.text).toBe('Weekly posting goal');
    expect(cover!.callouts[2]!.text).toBe('Live views, by the minute');
  });

  it('reads the ratio for the first cover pill from the badge text', () => {
    const cover = SCENES.find((s) => s.id === 'cover')!;
    const first = resolveCallout(cover.callouts[0]!, '↑ 3.3× your usual');
    expect(`${first.emphasis} ${first.text}`).toMatch(/^\d+(\.\d)?× vs your usual post$/);
    expect(first.emphasis).toBe('3.3×');
    expect(resolveCallout(cover.callouts[0]!, '↓ 0.9× your usual').emphasis).toBe('0.9×');
  });

  it('fails loudly when the badge text has no ratio', () => {
    const cover = SCENES.find((s) => s.id === 'cover')!;
    expect(() => resolveCallout(cover.callouts[0]!, 'nothing here')).toThrow(/Showcase/);
  });

  it('adds the five tour scenes after the cover, in order, light and dark', () => {
    expect(SCENES.map((s) => s.id).slice(1)).toEqual(['first-hour', 'audience', 'why-it-worked', 'growth', 'weekly-goal']);
    expect(SCENES.slice(1).map((s) => s.kind)).toEqual(['phone', 'phone', 'laptop', 'phone', 'phone']);
    for (const s of SCENES.slice(1)) expect(s.schemes, s.id).toEqual(['light', 'dark']);
  });

  it('serves first-hour and audience from the live scenario, and why-it-worked from a post that beat its usual (demo-live-1)', () => {
    const byId = (id: string) => SCENES.find((s) => s.id === id)!;
    expect(byId('first-hour').shots[0]!.scenario).toBe('live');
    expect(byId('audience').shots[0]!.scenario).toBe('live');
    expect(byId('audience').shots[0]!.route).toBe('/posts/demo-live-1');
    expect(byId('audience').shots[0]!.click).toContain('Follower vs Non-follower');
    expect(byId('why-it-worked').shots[0]!.route).toBe('/posts/demo-live-1');
    expect(byId('why-it-worked').shots[0]!.scenario).toBe('live');
    expect(byId('growth').shots[0]!.route).toBe('/growth');
  });

  it('gives every tour scene a title and a caption', () => {
    for (const s of SCENES.slice(1)) {
      expect(s.title, s.id).toBeTruthy();
      expect(s.caption, s.id).toBeTruthy();
      expect(`${s.title}${s.caption}`, s.id).not.toMatch(/—/);
    }
  });

  it('names the scenario a server is missing, and passes when the seed is there', () => {
    const now = Date.parse('2026-12-11T12:00:00Z');
    const min = 60_000;
    const live = { id: 'demo-live-1', postedAt: now - 36 * min };
    const base = { id: 'demo-seed-1', postedAt: now - 5 * 3_600_000 };
    expect(scenarioError([base], 'live', now)).toMatch(/demo:seed:live/);
    expect(scenarioError([live, base], 'live', now)).toBeNull();
    expect(scenarioError([live, base], 'default', now)).toBeNull();
    expect(scenarioError([], 'default', now)).toMatch(/demo:reset/);
  });

  it('fails a live shot when demo-live-1 is more than 55 minutes old, naming the reseed command', () => {
    const now = Date.parse('2026-12-11T12:00:00Z');
    const old = { id: 'demo-live-1', postedAt: now - 70 * 60_000 };
    expect(scenarioError([old], 'live', now)).toMatch(/70 min old.*demo:seed:live/s);
    expect(scenarioError([{ ...old, postedAt: now - 55 * 60_000 }], 'live', now)).toBeNull();
  });
});
