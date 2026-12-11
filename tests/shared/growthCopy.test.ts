import { describe, expect, it } from 'vitest';
import * as copy from '../../src/shared/growthCopy';
import {
  HOW_WE_KNOW,
  NO_JUMPS,
  REBUILT_LEGEND,
  SHEET,
  biggestNote,
  chartAria,
  chipText,
  gettingStarted,
  headline,
  homeAria,
  homeHint,
  momentText,
  periodPhrase,
  shortDate,
} from '../../src/shared/growthCopy';
import { DAY_MS, type Moment, type PostRef } from '../../src/shared/growth';

const TZ = 'UTC';
const NOW = Date.UTC(2026, 11, 11, 12);
const d = (day: number, h = 12) => Date.UTC(2026, 11, day, h);
const post = (id: string, day: number, type: PostRef['type']): PostRef => ({
  id,
  postedAt: d(day),
  type,
  thumbnailUrl: null,
});
const moment = (ids: string[], inProgress = false): Moment => ({
  postIds: ids,
  start: d(8),
  end: d(10),
  change: 5,
  inProgress,
});

describe('shortDate', () => {
  it('formats D MMM in the zone', () => {
    expect(shortDate(d(8), TZ)).toBe('8 Dec');
  });
});

describe('periodPhrase', () => {
  it('names fixed ranges', () => {
    const first = NOW - 200 * DAY_MS;
    expect(periodPhrase('week', NOW - 7 * DAY_MS, first, NOW, TZ)).toBe('the past 7 days');
    expect(periodPhrase('month', NOW - 30 * DAY_MS, first, NOW, TZ)).toBe('the past month');
    expect(periodPhrase('3months', NOW - 90 * DAY_MS, first, NOW, TZ)).toBe('the past 3 months');
  });
  it('all uses the start date', () => {
    expect(periodPhrase('all', d(3), d(3), NOW, TZ)).toBe('since 3 Dec');
  });
  it('short history says since you started', () => {
    const first = NOW - 4 * DAY_MS;
    expect(periodPhrase('week', first, first, NOW, TZ)).toBe('since you started on 7 Dec');
  });
});

describe('headline', () => {
  const p = 'the past 7 days';
  it('covers gain, single, loss, flat, thousands', () => {
    expect(headline(13, p)).toBe('You gained 13 followers in the past 7 days.');
    expect(headline(1, p)).toBe('You gained 1 follower in the past 7 days.');
    expect(headline(-2, p)).toBe('You lost 2 followers in the past 7 days.');
    expect(headline(-1, p)).toBe('You lost 1 follower in the past 7 days.');
    expect(headline(0, p)).toBe("Your follower count didn't change in the past 7 days.");
    expect(headline(12431, p)).toContain('12,431');
  });
});

describe('gettingStarted', () => {
  const tail =
    " Check back tomorrow to see how you're growing and which posts stand out.";
  it('today', () => {
    expect(gettingStarted(58, d(11, 8), NOW, TZ)).toEqual({
      title: 'You have 58 followers.',
      body: 'We started counting today.' + tail,
    });
  });
  it('yesterday', () => {
    expect(gettingStarted(58, d(10, 20), NOW, TZ).body).toBe('We started counting yesterday.' + tail);
  });
});

describe('chipText', () => {
  it('maps kinds', () => {
    expect(chipText({ kind: 'more' }, 'week')).toBe('More than a usual week');
    expect(chipText({ kind: 'about' }, 'month')).toBe('About a usual month');
    expect(chipText({ kind: 'less' }, '3months')).toBe('Less than a usual 3 months');
    expect(chipText({ kind: 'learning', have: 8, need: 21 }, 'week')).toBe(
      "Learning what's usual for you · 8 of 21 days",
    );
    expect(chipText(null, 'all')).toBeNull();
  });
});

describe('momentText', () => {
  it('single reel', () => {
    expect(momentText(moment(['a']), [post('a', 8, 'reel')], TZ)).toBe('in the 2 days after your 8 Dec reel');
  });
  it('two reels', () => {
    const posts = [post('a', 8, 'reel'), post('b', 8, 'reel')];
    expect(momentText(moment(['a', 'b']), posts, TZ)).toBe('in the 2 days after your 8 Dec reels');
  });
  it('mixed is posts', () => {
    const posts = [post('a', 8, 'post'), post('b', 8, 'reel')];
    expect(momentText(moment(['a', 'b']), posts, TZ)).toBe('in the 2 days after your 8 Dec posts');
  });
  it('in progress', () => {
    expect(momentText(moment(['a'], true), [post('a', 8, 'reel')], TZ)).toBe(
      'so far, since your 8 Dec reel went up',
    );
  });
  it('story type word', () => {
    expect(momentText(moment(['a']), [post('a', 8, 'story')], TZ)).toBe('in the 2 days after your 8 Dec story');
  });
});

describe('small strings', () => {
  it('biggestNote, NO_JUMPS, constants', () => {
    expect(biggestNote('the past month')).toBe('Your biggest jump in the past month');
    expect(NO_JUMPS('the past 7 days')).toBe('None of your posts in the past 7 days were followed by a jump.');
    expect(HOW_WE_KNOW).toBe(
      "We line up your follower count with when you posted. Instagram doesn't tell us who followed or why.",
    );
    expect(REBUILT_LEGEND).toBe("Dashed: rebuilt from Instagram's daily counts");
  });
});

describe('homeHint / homeAria', () => {
  it('hint', () => {
    expect(homeHint(3, false)).toBe('+3 in the past 7 days');
    expect(homeHint(-2, false)).toBe('−2 in the past 7 days');
    expect(homeHint(0, false)).toBe('No change in the past 7 days');
    expect(homeHint(3, true)).toBe('+3 since you started');
    expect(homeHint(null, false)).toBeNull();
    expect(homeHint(null, true)).toBeNull();
  });
  it('aria', () => {
    expect(homeAria(58, 3, false)).toBe('Followers: 58, up 3 in the past 7 days. Open Growth');
    expect(homeAria(58, -2, false)).toBe('Followers: 58, down 2 in the past 7 days. Open Growth');
    expect(homeAria(58, 0, false)).toBe('Followers: 58, no change in the past 7 days. Open Growth');
    expect(homeAria(1204, 3, true)).toBe('Followers: 1,204, up 3 since you started. Open Growth');
    expect(homeAria(58, null, false)).toBe('Followers: 58. Open Growth');
  });
});

describe('chartAria', () => {
  it('summarises', () => {
    expect(chartAria('month', 'the past month', 1204, 1246, 3)).toBe(
      'Followers over the past month, from 1,204 to 1,246, 3 posts marked.',
    );
    expect(chartAria('month', 'the past month', 1204, 1246, 1)).toContain('1 post marked.');
  });
});

describe('SHEET', () => {
  it('matches the spec', () => {
    expect(SHEET.title).toBe('How Growth works');
    expect(SHEET.sections).toEqual([
      {
        heading: 'How we know',
        body: 'Inkling checks your follower count every few minutes. When it goes up soon after you post, we show it here.',
      },
      {
        heading: "What we can't know",
        body: "Instagram doesn't say who followed because of which post, or who unfollowed. A jump after a post is a good sign, not proof. Every number is followers gained minus followers lost.",
      },
      {
        heading: 'What "usual" means',
        body: 'We compare with your own past weeks or months, never with other accounts. It appears once we have about three times the period recorded.',
      },
      {
        heading: 'Gaps',
        body: "If Inkling couldn't check for a while, that stretch is left blank, never guessed.",
      },
    ]);
    expect(SHEET.rebuilt('3 Dec')).toEqual({
      heading: 'Rebuilt days',
      body: "Before Inkling started counting on 3 Dec, we rebuilt your history from Instagram's daily counts of follows and unfollows. These days are close, not exact.",
    });
  });
});

describe('banned words', () => {
  const banned = /\b(net|delta|median|baseline|48h|7D|attribution|because|brought|drove)\b|%/i;
  it('no page copy uses them', () => {
    const p = 'the past 7 days';
    const strings = [
      shortDate(d(8), TZ),
      periodPhrase('all', d(3), d(3), NOW, TZ),
      headline(5, p),
      headline(-5, p),
      headline(0, p),
      gettingStarted(5, NOW, NOW, TZ).title,
      gettingStarted(5, NOW, NOW, TZ).body,
      ...(['more', 'about', 'less'] as const).map((k) => chipText({ kind: k }, 'week')),
      chipText({ kind: 'learning', have: 1, need: 21 }, 'week'),
      momentText(moment(['a']), [post('a', 8, 'reel')], TZ),
      momentText(moment(['a'], true), [post('a', 8, 'reel')], TZ),
      biggestNote(p),
      NO_JUMPS(p),
      homeHint(3, false),
      homeHint(3, true),
      homeAria(58, 3, false),
      chartAria('week', p, 1, 2, 2),
      HOW_WE_KNOW,
      REBUILT_LEGEND,
    ];
    for (const s of strings) expect(s ?? '').not.toMatch(banned);
    expect(Object.keys(copy).length).toBeGreaterThan(10);
  });
  it('sheet avoids them except spec-verbatim "because" and "gained minus lost"', () => {
    const all = [SHEET.title, ...SHEET.sections.flatMap((s) => [s.heading, s.body]), SHEET.rebuilt('3 Dec').body].join(' ');
    expect(all.replace(/because of which post/, '')).not.toMatch(banned);
  });
});
