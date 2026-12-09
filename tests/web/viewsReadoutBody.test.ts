import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Readout } from '../../src/web/charts/readout';
import { ReadoutBody } from '../../src/web/components/charts/ViewsChart';

const html = (r: Readout, compact: boolean) => renderToStaticMarkup(createElement(ReadoutBody, { r, compact }));
const point: Readout = { kind: 'point', ageMin: 42, t: 1_000_000, views: 578, follower: '~55', nonFollower: '~523', usual: 280, note: 'Projected from the 9:41 PM update' };

describe('ReadoutBody', () => {
  it('compact point readout drops the note and keeps the parts on one line', () => {
    const out = html(point, true);
    expect(out).not.toContain('Projected from');
    expect(out).toContain('flex-nowrap');
    expect(out).not.toContain('flex-wrap');
  });
  it('full point readout keeps the note', () => {
    expect(html(point, false)).toContain('Projected from the 9:41 PM update');
  });
  it('picks the pill style from the rounded ratio (spec 5.1)', () => {
    const idle = (ratio: number): Readout => ({ kind: 'idle-all', views: 96, ageMin: 30, ratio });
    const rounded = html(idle(0.96), false);
    expect(rounded).toContain('↑');
    expect(rounded).toContain('1.0× your usual');
    expect(rounded).toContain('bg-signal-soft');
    const slow = html(idle(0.94), false);
    expect(slow).toContain('↓');
    expect(slow).not.toContain('bg-signal-soft');
  });
});
