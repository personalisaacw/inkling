import { describe, expect, it } from 'vitest';
import { canvasSize, stackPills, tourHtml } from '../../scripts/showcase/templates';

describe('showcase templates', () => {
  it('sizes the canvas per scene kind', () => {
    expect(canvasSize('cover')).toEqual({ width: 1200, height: 630 });
    expect(canvasSize('phone')).toEqual({ width: 1200, height: 750 });
    expect(canvasSize('laptop')).toEqual({ width: 1200, height: 750 });
  });

  it('keeps pills level with their targets when there is room', () => {
    expect(stackPills([100, 300, 500], { height: 46, gap: 18, min: 16, max: 734 })).toEqual([77, 277, 477]);
  });

  it('pushes crowded pills apart without reordering or leaving the canvas', () => {
    const tops = stackPills([271, 297, 331], { height: 46, gap: 18, min: 16, max: 734 });
    for (let i = 1; i < tops.length; i++) expect(tops[i]! - tops[i - 1]!).toBeGreaterThanOrEqual(63.999);
    expect(tops[0]!).toBeGreaterThanOrEqual(16);
    expect(tops[2]! + 46).toBeLessThanOrEqual(734);
    expect(stackPills([5, 10], { height: 46, gap: 18, min: 16, max: 734 })[0]).toBe(16);
  });

  it('builds a themed phone image with a leader line per pill', () => {
    const pills = [{ text: 'vs your usual post', emphasis: '3.3×' }, { text: 'Live views' }];
    const args = { kind: 'phone' as const, img: 'data:image/png;base64,AA', imgSize: { width: 390, height: 932 }, pills, targets: [{ x: 300, y: 200 }, { x: 250, y: 500 }], title: 'T', caption: 'C' };
    const light = tourHtml({ ...args, scheme: 'light' });
    const dark = tourHtml({ ...args, scheme: 'dark' });
    expect(light).toContain('#F5F7FA');
    expect(light).toContain('#DDF3F0');
    expect(dark).toContain('#0B101B');
    expect(dark).toContain('#0E2F2E');
    expect((light.match(/<line /g) ?? []).length).toBe(2);
    expect(light).toContain('3.3×');
  });
});
