import { describe, expect, it } from 'vitest';
import { SCENES, resolveCallout } from '../../scripts/showcase/scenes';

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
      ['/', 'desktop'],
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
});
