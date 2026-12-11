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
  noChangeYet,
  readout,
  POSTS_LEGEND,
  TABLE_SHOW,
  TABLE_HIDE,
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
    expect(shortDate(d(8), TZ)).toBe('8\u00A0Dec');
    expect(shortDate(d(8), TZ)).not.toMatch(/ /);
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
    expect(periodPhrase('all', d(3), d(3), NOW, TZ)).toBe('since 3 Dec');
  });
  it('short history says since you started', () => {
    const first = NOW - 4 * DAY_MS;
    expect(periodPhrase('week', first, first, NOW, TZ)).toBe('since you started on 7 Dec');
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
    expect(chipText({ kind: 'more' }, 'all')).toBeNull();
  });
});

describe('momentText', () => {
  it('single reel', () => {
    expect(momentText(moment(['a']), [post('a', 8, 'reel')], TZ)).toBe('in the 2 days after your 8 Dec reel');
  });
  it('two reels', () => {
    const posts = [post('a', 8, 'reel'), post('b', 8, 'reel')];
    expect(momentText(moment(['a', 'b']), posts, TZ)).toBe('in the 2 days after your 8 Dec reels');
  });
  it('mixed is posts', () => {
    const posts = [post('a', 8, 'post'), post('b', 8, 'reel')];
    expect(momentText(moment(['a', 'b']), posts, TZ)).toBe('in the 2 days after your 8 Dec posts');
  });
  it('in progress', () => {
    expect(momentText(moment(['a'], true), [post('a', 8, 'reel')], TZ)).toBe(
      'so far, since your 8 Dec reel went up',
    );
  });
  it('two stories', () => {
    const posts = [post('a', 8, 'story'), post('b', 8, 'story')];
    expect(momentText(moment(['a', 'b']), posts, TZ)).toBe('in the 2 days after your 8 Dec stories');
  });
  it('unresolvable posts fall back to post(s)', () => {
    expect(momentText(moment(['x']), [], TZ)).toBe('in the 2 days after your 8 Dec post');
    expect(momentText(moment(['x', 'y']), [], TZ)).toBe('in the 2 days after your 8 Dec posts');
  });
  it('story type word', () => {
    expect(momentText(moment(['a']), [post('a', 8, 'story')], TZ)).toBe('in the 2 days after your 8 Dec story');
  });
});

describe('small strings', () => {
  it('since-periods never read "in since"', () => {
    expect(headline(5, 'since 3 Dec')).toBe('You gained 5 followers since 3 Dec.');
    expect(headline(0, 'since you started on 7 Dec')).toBe("Your follower count didn't change since you started on 7 Dec.");
    expect(biggestNote('since 3 Dec')).toBe('Your biggest jump since 3 Dec');
    expect(NO_JUMPS('since 3 Dec')).toBe('None of your posts since 3 Dec were followed by a jump.');
  });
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
    expect(homeAria(null, null, false)).toBe('Followers. Open Growth');
    expect(homeAria(null, 3, false)).toBe('Followers. Open Growth');
  });
});

describe('chartAria', () => {
  it('summarises', () => {
    expect(chartAria('month', 'the past month', 1204, 1246, 3)).toBe(
      'Followers over the past month, from 1,204 to 1,246, 3 posts marked.',
    );
    expect(chartAria('month', 'the past month', 1204, 1246, 1)).toContain('1 post marked.');
  });
  it('reads naturally for week, All and since-start periods', () => {
    expect(chartAria('week', 'the past 7 days', 1, 2, 1)).toBe('Followers over the past 7 days, from 1 to 2, 1 post marked.');
    expect(chartAria('all', 'since 13 Aug', 1, 2, 0)).toBe('Followers since 13 Aug, from 1 to 2, 0 posts marked.');
    expect(chartAria('month', 'since you started on 7 Dec', 1, 2, 2)).toBe('Followers since you started on 7 Dec, from 1 to 2, 2 posts marked.');
  });
});

describe('new Growth strings', () => {
  it('are verbatim', () => {
    expect(noChangeYet('the past month')).toBe('Not enough checks in the past month to show a change yet.');
    expect(noChangeYet('since you started on 7 Dec')).toBe('Not enough checks since you started on 7 Dec to show a change yet.');
    expect(POSTS_LEGEND).toBe('○ your posts');
    expect(readout('25 Nov', '14,734 followers')).toBe('on 25 Nov: 14,734 followers');
    expect(TABLE_SHOW).toBe('Show as table');
    expect(TABLE_HIDE).toBe('Hide table');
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
    expect(SHEET.rebuilt('3 Dec')).toEqual({
      heading: 'Rebuilt days',
      body: "Before Inkling started counting on 3 Dec, we rebuilt your history from Instagram's daily counts of follows and unfollows. These days are close, not exact.",
    });
  });
});

describe('banned words', () => {
  const banned = /\b(net|delta|median|baseline|48h|7D|attribution|because|brought|drove)\b|%/i;
  const p = 'the past 7 days';
  const posts = [post('a', 8, 'reel'), post('b', 8, 'post'), post('c', 8, 'story')];
  const samples: Record<string, () => unknown[]> = {
    shortDate: () => [shortDate(d(8), TZ)],
    periodPhrase: () => [
      periodPhrase('all', d(3), d(3), NOW, TZ),
      periodPhrase('week', d(7), d(7), NOW, TZ),
      periodPhrase('week', NOW - 7 * DAY_MS, NOW - 90 * DAY_MS, NOW, TZ),
      periodPhrase('month', NOW - 30 * DAY_MS, NOW - 90 * DAY_MS, NOW, TZ),
      periodPhrase('3months', NOW - 90 * DAY_MS, NOW - 200 * DAY_MS, NOW, TZ),
    ],
    headline: () => [headline(5, p), headline(1, p), headline(-5, p), headline(-1, p), headline(0, p)],
    gettingStarted: () =>
      [gettingStarted(1, d(11, 8), NOW, TZ), gettingStarted(1, d(10, 20), NOW, TZ)].flatMap((g) => [g.title, g.body]),
    chipText: () => [
      ...(['more', 'about', 'less'] as const).flatMap((k) =>
        (['week', 'month', '3months', 'all'] as const).map((r) => chipText({ kind: k }, r)),
      ),
      chipText({ kind: 'learning', have: 1, need: 21 }, 'week'),
      chipText(null, 'week'),
    ],
    momentText: () => [
      momentText(moment(['a']), posts, TZ),
      momentText(moment(['a', 'b']), posts, TZ),
      momentText(moment(['c', 'c']), [posts[2], { ...posts[2], id: 'c2' }], TZ),
      momentText(moment(['a'], true), posts, TZ),
      momentText(moment(['a', 'b'], true), posts, TZ),
    ],
    biggestNote: () => [biggestNote(p)],
    homeHint: () => [homeHint(3, false), homeHint(-2, false), homeHint(0, false), homeHint(3, true), homeHint(null, false)],
    homeAria: () => [homeAria(58, 3, false), homeAria(58, -2, false), homeAria(58, 0, false), homeAria(58, 3, true), homeAria(58, null, false), homeAria(null, null, false)],
    chartAria: () => [chartAria('week', p, 1, 2, 1), chartAria('month', p, 1204, 1246, 3), chartAria('all', p, 1, 2, 0)],
    NO_JUMPS: () => [NO_JUMPS(p)],
    noChangeYet: () => [noChangeYet(p), noChangeYet('since 3 Dec')],
    readout: () => [readout('25 Nov', '14,734 followers')],
  };

  function collect(name: string, value: unknown): string[] {
    if (typeof value === 'string') return [value];
    if (name === 'SHEET') {
      const sheet = value as typeof SHEET;
      return [sheet.title, ...sheet.sections.flatMap((s) => [s.heading, s.body]), ...Object.values(sheet.rebuilt('3 Dec'))];
    }
    if (typeof value === 'function') {
      const make = samples[name];
      if (!make) throw new Error(`export ${name} has no banned-word sample`);
      return make().filter((x): x is string => typeof x === 'string');
    }
    throw new Error(`export ${name} is neither a string, a handled function, nor SHEET`);
  }

  it('no exported copy uses them', () => {
    for (const [name, value] of Object.entries(copy)) {
      const strings = collect(name, value);
      expect(strings.length).toBeGreaterThan(0);
      for (const s of strings) {
        const text = name === 'SHEET' ? s.replace('because of which post', '') : s;
        expect(text, `${name}: ${s}`).not.toMatch(banned);
      }
    }
  });
});
