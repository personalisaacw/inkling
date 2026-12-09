import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Readout } from '../../src/web/charts/readout';
import { ReadoutBody } from '../../src/web/components/charts/ViewsChart';

const html = (r: Readout, compact: boolean) => renderToStaticMarkup(createElement(ReadoutBody, { r, compact }));
const point: Readout = { kind: 'point', ageMin: 42, t: 1_000_000, views: 578, follower: '~55', nonFollower: '~523', usual: 280, note: 'Projected from the 9:41 PM update', showParts: true };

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
  it('compact idle readout leaves the usual ratio to the hero chip', () => {
    const idle: Readout = { kind: 'idle-all', views: 96, ageMin: 30, ratio: 1.4 };
    expect(html(idle, true)).not.toContain('your usual');
    expect(html(idle, false)).toContain('1.4× your usual');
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

describe('ReadoutBody without a split (M1)', () => {
  const none: Readout = { ...(point as Extract<Readout, { kind: 'point' }>), follower: '–', nonFollower: '–', note: null, showParts: false };
  it('omits the Followers / Non-followers row and any note', () => {
    for (const compact of [true, false]) {
      const out = html(none, compact);
      expect(out).not.toContain('Non-followers');
      expect(out).not.toContain('Followers');
      expect(out).not.toContain('No follower split yet');
      expect(out).toContain('Usual');
    }
  });
  it('still shows the parts when there is a split', () => {
    expect(html(point, false)).toContain('Non-followers');
  });
});

describe('ReadoutBody gap readout (compact)', () => {
  const gap: Readout = { kind: 'gap', fromMin: 22, toMin: 27, a: 900, b: 1500 };
  it('shows only the two first lines, one line each, truncated', () => {
    const out = html(gap, true);
    expect(out).toContain('after posting');
    expect(out).toContain('No captures here.');
    expect(out).not.toContain('The dotted line');
    expect(out.match(/truncate/g)).toHaveLength(2);
  });
  it('full gap readout keeps the dotted-line sentence', () => {
    const out = html(gap, false);
    expect(out).toContain('The dotted line joins the captures either side');
    expect(out).not.toContain('truncate');
  });
});

describe('ReadoutBody split-gap readout', () => {
  const sg: Readout = { kind: 'split-gap', fromMin: 0, toMin: 40.33 };
  it('full readout has the age range, the headline and the explanation', () => {
    const out = html(sg, false);
    expect(out).toContain('0 – 40 min after posting');
    expect(out).toContain('No follower split here.');
    expect(out).toContain("Instagram&#x27;s follower counts didn&#x27;t cover this stretch. Total views are still exact in All.");
    expect(out).not.toContain('truncate');
  });
  it('compact readout keeps two truncated lines and drops the explanation', () => {
    const out = html(sg, true);
    expect(out).toContain('No follower split here.');
    expect(out).not.toContain('Total views are still exact');
    expect(out.match(/truncate/g)).toHaveLength(2);
  });
});
