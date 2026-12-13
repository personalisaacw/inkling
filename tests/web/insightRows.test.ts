import { describe, expect, it } from 'vitest';
import type { PostInsight } from '../../src/shared/api-types';
import { insightRows, parseSeconds, type Row } from '../../src/web/post/insightRows';

const PARTIAL = 'Some hours are missing, so this is a low guess.';
const base = (o: Partial<PostInsight> = {}): PostInsight => ({
  isReel: true,
  skipRate: 0.39,
  avgWatchMs: 12600,
  lengthMs: 26000,
  lengthSource: 'file',
  views: 5400,
  reach: 4200,
  shares: 80,
  reposts: 6,
  totalInteractions: 410,
  profileVisits: { value: 31.4, partial: false, soFar: false },
  newFollowers: { value: 9.2, partial: false, soFar: false },
  profileVisitsCount: null,
  followsCount: null,
  usual: { hook: 0.5, watch: 10000, watchShare: null, viewsPerAccount: 1.1, sharesPerReach: 0.01, interactionsPerReach: 0.05 },
  watchSource: 'tracked',
  backfillAt: null,
  ...o,
});
const AGE = 3000;
const find = (rows: Row[] | null, name: string): Row => rows!.find((r) => r.name === name)!;

describe('insightRows', () => {
  it('turns skip rate 0.39 into 61% watched past 3 seconds, worked out', () => {
    const r = find(insightRows(base(), AGE).watch, 'Watched past 3 seconds');
    expect(r.value).toBe('61%');
    expect(r.source).toBe('Worked out');
    expect(r.verdict).toBe('Higher');
    expect(r.sheet.how).toContain('39%');
    expect(r.sheet.how).toContain('61%');
  });
  it('shows average watch time in seconds with the reel length as a unit', () => {
    const r = find(insightRows(base(), AGE).watch, 'Average watch time');
    expect(r.value).toBe('12.6 s');
    expect(r.unit).toBe('of 26 s');
    expect(r.verdict).toBe('Higher');
  });
  it('drops the unit when the reel length is unknown', () => {
    const r = find(insightRows(base({ lengthMs: null }), AGE).watch, 'Average watch time');
    expect(r.value).toBe('12.6 s');
    expect(r.unit).toBeUndefined();
    expect(r.sheet.how).not.toContain('NaN');
  });
  describe('reel length copy and the share verdict', () => {
    const avg = (o: Partial<PostInsight> = {}) => find(insightRows(base(o), AGE).watch, 'Average watch time');
    const usual = (o: Partial<PostInsight['usual']>) => ({ ...base().usual, ...o });
    it('no length: asks for it and says what it unlocks', () => {
      expect(avg({ lengthMs: null, lengthSource: null }).sheet.know).toContain("Instagram doesn't give this reel's length. Add it below to see how much of it a typical view watched.");
    });
    it('manual length: says the owner entered it', () => {
      const k = avg({ lengthSource: 'manual' }).sheet.know;
      expect(k.startsWith("You entered the reel's length.")).toBe(true);
      expect(k).not.toContain('video file');
    });
    it('file length keeps the video-file text, including old rows with a length but no source', () => {
      expect(avg({ lengthSource: 'file' }).sheet.know.startsWith("The reel's length is read from the video file.")).toBe(true);
      expect(avg({ lengthSource: null }).sheet.know.startsWith("The reel's length is read from the video file.")).toBe(true);
    });
    it('uses the share verdict when both this reel and earlier reels have lengths', () => {
      // 12.6 / 26 = 0.485. Seconds (12.6 vs 10) would say Higher; share (0.485 vs 0.6) says Lower.
      const r = avg({ usual: usual({ watch: 10000, watchShare: 0.6 }) });
      expect(r.verdict).toBe('Lower');
      expect(r.sheet.know).toContain('Higher and Lower compare how much of the reel a typical view watched with your other reels.');
      expect(avg({ usual: usual({ watch: 10000, watchShare: 0.3 }) }).verdict).toBe('Higher');
    });
    it('keeps the seconds verdict when this reel has a length but no earlier reel does', () => {
      const r = avg({ usual: usual({ watch: 10000, watchShare: null }) });
      expect(r.verdict).toBe('Higher');
      expect(r.sheet.know).toContain('Higher and Lower compare seconds watched until another reel has a length.');
    });
    it('keeps the seconds verdict and the existing note when this reel has no length', () => {
      const r = avg({ lengthMs: null, lengthSource: null, usual: usual({ watch: 20000, watchShare: 0.3 }) });
      expect(r.verdict).toBe('Lower');
      expect(r.sheet.know).toContain('Higher and Lower compare this post with your usual post.');
    });
    it('keeps the unit and the 36% explanation when a length exists', () => {
      const r = avg({ lengthMs: 35000, avgWatchMs: 12600, lengthSource: 'manual' });
      expect(r.unit).toBe('of 35 s');
      expect(r.sheet.how).toContain('so a typical view saw 36% of it.');
    });
  });
  it('shows a dash for a missing skip rate and explains why', () => {
    const r = find(insightRows(base({ skipRate: null }), AGE).watch, 'Watched past 3 seconds');
    expect(r.value).toBe('–');
    expect(r.verdict).toBeNull();
    expect(r.sheet.how).toContain('once more people have watched');
  });
  it('gives Shares no verdict under 1,000 reach, and interactions one from 100', () => {
    const rows = insightRows(base({ reach: 900, views: 1000 }), AGE).interactions;
    expect(find(rows, 'Shares').verdict).toBeNull();
    const low = insightRows(base({ reach: 120, views: 200 }), AGE).interactions;
    expect(find(low, 'Total interactions').verdict).not.toBeNull();
    expect(find(insightRows(base({ reach: 90 }), AGE).interactions, 'Total interactions').verdict).toBeNull();
  });
  it('never gives Reposts or estimates a verdict', () => {
    const r = insightRows(base(), AGE);
    expect(find(r.interactions, 'Reposts').verdict).toBeNull();
    expect(find(r.interactions, 'Reposts').source).toBe('From Instagram');
    for (const row of r.profile) expect(row.verdict).toBeNull();
  });
  it('prefixes estimates with ~ and shows <1 for values under one', () => {
    const p = insightRows(base({ newFollowers: { value: 0.4, partial: false, soFar: false } }), AGE).profile;
    expect(find(p, 'New followers').value).toBe('~<1');
    expect(find(p, 'Profile visits').value).toBe('~31');
    expect(find(p, 'Profile visits').source).toBe('Estimated');
  });
  it('clamps a negative follower estimate at zero', () => {
    const p = insightRows(base({ newFollowers: { value: -3, partial: false, soFar: false } }), AGE).profile;
    expect(find(p, 'New followers').value).toBe('~0');
  });
  it('adds the exact partial note to the sheet when an estimate is partial', () => {
    const p = insightRows(base({ profileVisits: { value: 12, partial: true, soFar: false } }), AGE).profile;
    expect(find(p, 'Profile visits').sheet.how).toContain(PARTIAL);
    expect(find(p, 'New followers').sheet.how).not.toContain(PARTIAL);
  });
  it('says "so far" while the post is under 2 days old', () => {
    const young = insightRows(base({ profileVisits: { value: 12, partial: false, soFar: true } }), 600).profile;
    expect(find(young, 'Profile visits').sheet.how).toContain('so far');
    expect(find(insightRows(base(), 5000).profile, 'Profile visits').sheet.how).not.toContain('so far');
  });
  it('shows a dash and the unavailable sentence when profile visits are null', () => {
    const r = find(insightRows(base({ profileVisits: null }), AGE).profile, 'Profile visits');
    expect(r.value).toBe('–');
    expect(r.sheet.how).toContain("Inkling has no profile visit counts from this post's first 2 days, so it can't split them.");
  });
  it('has no watch rows for a non-Reel', () => {
    expect(insightRows(base({ isReel: false }), AGE).watch).toBeNull();
  });
  it("puts this post's own numbers in the how text", () => {
    const r = insightRows(base(), AGE);
    expect(find(r.watch, 'Views per account').sheet.how).toContain('5,400');
    expect(find(r.watch, 'Views per account').sheet.how).toContain('4,200');
    expect(find(r.interactions, 'Total interactions').sheet.how).toContain('410');
    expect(find(r.interactions, 'Shares').sheet.how).toContain('80');
  });
  it('says when a verdict needs more earlier reels', () => {
    const r = find(insightRows(base({ usual: { ...base().usual, hook: null } }), AGE).watch, 'Watched past 3 seconds');
    expect(r.verdict).toBeNull();
    expect(r.sheet.know).toContain('Higher or Lower appears once 3 earlier reels have this number.');
  });

  it('labels Shares and Total interactions as From Instagram', () => {
    const r = insightRows(base(), AGE).interactions;
    expect(find(r, 'Shares').source).toBe('From Instagram');
    expect(find(r, 'Total interactions').source).toBe('From Instagram');
  });
  it('compares Views per account with Reels only: a Reel with under 3 earlier reels gets the reel note', () => {
    const r = find(insightRows(base({ usual: { ...base().usual, viewsPerAccount: null } }), AGE).watch, 'Views per account');
    expect(r.verdict).toBeNull();
    expect(r.sheet.know).toContain('Higher or Lower appears once 3 earlier reels have this number.');
  });
  describe('photo and carousel posts use Instagram counts for profile activity', () => {
    const photo = (o: Partial<PostInsight> = {}) => base({ isReel: false, profileVisitsCount: 71, followsCount: 4, ...o });
    it('shows the post\'s own counts, From Instagram, with no ~', () => {
      const p = insightRows(photo(), AGE).profile;
      expect(find(p, 'Profile visits').value).toBe('71');
      expect(find(p, 'Profile visits').source).toBe('From Instagram');
      expect(find(p, 'Profile visits').sheet.how).toContain("Instagram's own count for this post");
      expect(find(p, 'New followers').value).toBe('4');
      expect(find(p, 'New followers').source).toBe('From Instagram');
    });
    it('falls back to the estimate when the count is missing', () => {
      const p = insightRows(photo({ profileVisitsCount: null }), AGE).profile;
      expect(find(p, 'Profile visits').value).toBe('~31');
      expect(find(p, 'Profile visits').source).toBe('Estimated');
      expect(find(p, 'New followers').source).toBe('From Instagram');
    });
    it('a Reel ignores any count and keeps the estimate', () => {
      const p = insightRows(base({ profileVisitsCount: 71, followsCount: 4 }), AGE).profile;
      expect(find(p, 'Profile visits').source).toBe('Estimated');
    });
  });
  it('only explains Higher and Lower on rows that can show one', () => {
    const low = insightRows(base({ reach: 90, views: 100 }), AGE).interactions;
    expect(find(low, 'Shares').sheet.know).not.toContain('compare this post with your usual post');
    expect(find(low, 'Shares').sheet.know).toContain('Higher or Lower appears once this post reaches 1,000 accounts.');
    expect(find(low, 'Total interactions').sheet.know).toContain('Higher or Lower appears once this post reaches 100 accounts.');
    const ok = insightRows(base(), AGE).interactions;
    expect(find(ok, 'Shares').sheet.know).toContain('compare this post with your usual post');
  });
  describe('where the watch values came from', () => {
    const blank = { skipRate: null, avgWatchMs: null };
    const how = (o: Partial<PostInsight>) => {
      const w = insightRows(base(o), AGE).watch;
      return [find(w, 'Watched past 3 seconds').sheet.how, find(w, 'Average watch time').sheet.how];
    };
    it('keeps the still-tracking copy for a tracking post', () => {
      expect(how({ ...blank, watchSource: 'tracked' })).toEqual([
        'Instagram shares the opening numbers once more people have watched.',
        'Instagram shares the average watch time once more people have watched.',
      ]);
    });
    it('says Inkling started collecting after tracking finished', () => {
      expect(how({ ...blank, watchSource: 'notCollected' })).toEqual([
        'Inkling started collecting this after this post finished tracking.',
        'Inkling started collecting this after this post finished tracking.',
      ]);
    });
    it("says Instagram didn't share it after giving up", () => {
      expect(how({ ...blank, watchSource: 'notShared' })).toEqual(["Instagram didn't share this for this post.", "Instagram didn't share this for this post."]);
    });
    it('notes the read date on a fetched value', () => {
      const at = Date.UTC(2026, 11, 12, 12);
      const w = insightRows(base({ watchSource: 'backfill', backfillAt: at }), AGE, 'UTC').watch;
      const note = "Read from Instagram on 12\u00A0Dec, after tracking ended, so it covers the post's whole life.";
      expect(find(w, 'Watched past 3 seconds').sheet.know).toContain(note);
      expect(find(w, 'Average watch time').sheet.know).toContain(note);
      expect(find(w, 'Views per account').sheet.know).not.toContain('Read from Instagram');
    });
    it('a fetch that returned only one value explains the blank one as not shared', () => {
      const w = insightRows(base({ skipRate: null, watchSource: 'backfill', backfillAt: Date.UTC(2026, 11, 12, 12) }), AGE, 'UTC').watch;
      expect(find(w, 'Watched past 3 seconds').sheet.how).toBe("Instagram didn't share this for this post.");
      expect(find(w, 'Watched past 3 seconds').sheet.know).not.toContain('Read from Instagram');
      expect(find(w, 'Average watch time').sheet.know).toContain('Read from Instagram on');
    });
  });
});

describe('parseSeconds', () => {
  it('reads a decimal point or a decimal comma', () => {
    expect(parseSeconds('20')).toBe(20);
    expect(parseSeconds(' 20.5 ')).toBe(20.5);
    expect(parseSeconds('20,5')).toBe(20.5);
  });
  it('rejects empty, text, and out-of-range values', () => {
    for (const t of ['', 'abc', '0', '0.9', '901', '1,2,3', 'Infinity']) expect(parseSeconds(t)).toBeNull();
    expect(parseSeconds('1')).toBe(1);
    expect(parseSeconds('900')).toBe(900);
  });
});
