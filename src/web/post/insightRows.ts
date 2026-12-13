import type { Estimate, PostInsight } from '../../shared/api-types';
import { shortDate } from '../../shared/growthCopy';
import { formatExact } from '../format';
import type { Verdict } from './driving';

export type Source = 'From Instagram' | 'Worked out' | 'Estimated';
export interface Row {
  key: string;
  name: string;
  value: string;
  unit?: string;
  verdict: Verdict | null;
  source: Source;
  sheet: { tells: string; how: string; know: string };
}

const DASH = '–';
const DAY_MIN = 2 * 24 * 60;
const PARTIAL = 'Some hours are missing, so this is a low guess.';
const USUAL_NOTE = 'Higher and Lower compare this post with your usual post.';
const NEEDS_POSTS = 'Higher or Lower appears once 3 earlier posts have this number.';
const NEEDS_REELS = 'Higher or Lower appears once 3 earlier reels have this number.';
const SHARE_NOTE = 'Higher and Lower compare how much of the reel a typical view watched with your other reels.';
const SECONDS_NOTE = 'Higher and Lower compare seconds watched until another reel has a length.';
const NO_LENGTH = "Instagram doesn't give this reel's length. Add it below to see how much of it a typical view watched.";
const MANUAL_LENGTH = "You entered the reel's length.";
const FILE_LENGTH = "The reel's length is read from the video file.";
const SKIP_NOTE = 'Instagram marks skip rate as an estimate it is still refining, and only gives it for Reels.';
const SPLIT_NOTE = 'Estimates get less certain when you post several times close together.';
const SO_FAR = ' The post is under 2 days old, so this is the total so far and will grow.';

const STARTED_LATE = 'Inkling started collecting this after this post finished tracking.';
const NOT_SHARED = "Instagram didn't share this for this post.";

const one = (n: number) => n.toFixed(1);
const pct = (n: number) => `${Math.round(n * 100)}%`;
const secs = (ms: number) => `${one(ms / 1000)} s`;
const plural = (n: number, a: string, b: string) => (n === 1 ? a : b);
const verdict = (mine: number | null, usual: number | null): Verdict | null =>
  mine === null || usual === null ? null : mine > usual ? 'Higher' : 'Lower';

function estimateText(e: Estimate): string {
  const v = Math.max(0, e.value);
  if (v > 0 && v < 0.5) return '~<1';
  return `~${formatExact(Math.round(v))}`;
}

/** Builds the three tiles' rows. `watch` is null for anything that is not a Reel. */
export function insightRows(i: PostInsight, ageMin: number, tz?: string): { watch: Row[] | null; interactions: Row[]; profile: Row[] } {
  const views = i.views ?? 0;
  const reach = i.reach ?? 0;
  const shares = i.shares;
  const inter = i.totalInteractions;
  const n = (v: number) => formatExact(v);
  const reelNote = (usual: number | null) => (usual === null ? NEEDS_REELS : USUAL_NOTE);

  // A blank watch row explains itself by where the values stand; a still-tracking post keeps its own copy.
  const blankHow = (tracking: string) =>
    i.watchSource === 'notCollected' ? STARTED_LATE : i.watchSource === 'notShared' || i.watchSource === 'backfill' ? NOT_SHARED : tracking;
  const readNote = (value: number | null) =>
    value !== null && i.watchSource === 'backfill' && i.backfillAt !== null
      ? ` Read from Instagram on ${shortDate(i.backfillAt, tz ?? Intl.DateTimeFormat().resolvedOptions().timeZone)}, after tracking ended, so it covers the post's whole life.`
      : '';

  let watch: Row[] | null = null;
  if (i.isReel) {
    const hook = i.skipRate === null ? null : 1 - i.skipRate;
    const vpp = i.views !== null && reach > 0 ? views / reach : null;
    const avg = i.avgWatchMs;
    const length = i.lengthMs === null ? null : Number((i.lengthMs / 1000).toFixed(1));
    // Share of the reel watched is the fairer comparison when this reel and at least one earlier reel have a length.
    const useShare = avg !== null && i.lengthMs !== null && i.usual.watchShare !== null;
    const avgVerdict = useShare ? verdict(avg / i.lengthMs!, i.usual.watchShare) : verdict(avg, i.usual.watch);
    const avgNote = useShare ? SHARE_NOTE : i.lengthMs !== null && i.usual.watchShare === null && i.usual.watch !== null ? SECONDS_NOTE : reelNote(i.usual.watch);
    const lengthText = i.lengthMs === null ? NO_LENGTH : i.lengthSource === 'manual' ? MANUAL_LENGTH : FILE_LENGTH; // a length with no source predates migration 0012: it came from the file
    watch = [
      {
        key: 'hook',
        name: 'Watched past 3 seconds',
        value: hook === null ? DASH : pct(hook),
        verdict: verdict(hook, i.usual.hook),
        source: 'Worked out',
        sheet: {
          tells: 'How well your opening hooks people. The first 3 seconds decide whether Instagram keeps showing your reel.',
          how:
            i.skipRate === null
              ? blankHow('Instagram shares the opening numbers once more people have watched.')
              : `Instagram says ${pct(i.skipRate)} of views skipped in the first 3 seconds. 100% − ${pct(i.skipRate)} = ${pct(hook!)}.`,
          know: `${SKIP_NOTE} ${reelNote(i.usual.hook)}${readNote(i.skipRate)}`,
        },
      },
      {
        key: 'avg',
        name: 'Average watch time',
        value: avg === null ? DASH : secs(avg),
        ...(avg !== null && length !== null ? { unit: `of ${length} s` } : {}),
        verdict: avgVerdict,
        source: avg !== null && i.lengthMs !== null ? 'Worked out' : 'From Instagram',
        sheet: {
          tells: 'How long a typical view lasted. Reels that people watch to the end tend to be shown to more people.',
          how:
            avg === null
              ? blankHow('Instagram shares the average watch time once more people have watched.')
              : i.lengthMs === null
                ? `Instagram says the average view lasted ${secs(avg)}. Inkling shows the number as given.`
                : `Instagram says the average view lasted ${secs(avg)} and the reel is ${length} seconds long, so a typical view saw ${pct(avg / i.lengthMs)} of it.`,
          know: `${lengthText} ${avgNote}${readNote(i.avgWatchMs)}`,
        },
      },
      {
        key: 'vpp',
        name: 'Views per account',
        value: vpp === null ? DASH : one(vpp),
        verdict: verdict(vpp, i.usual.viewsPerAccount),
        source: 'Worked out',
        sheet: {
          tells: 'Above 1 means people watched again. Replays are a good sign that people liked it enough to watch twice.',
          how: vpp === null ? 'Needs both views and the accounts reached.' : `It had ${n(views)} views from ${n(reach)} accounts. ${n(views)} ÷ ${n(reach)} = ${one(vpp)}.`,
          know: `Someone who watches twice counts as one account but two views. ${vpp !== null && i.usual.viewsPerAccount === null ? NEEDS_REELS : vpp === null ? '' : USUAL_NOTE}`.trim(),
        },
      },
    ];
  }

  const per1k = shares !== null && reach >= 1000 ? (shares / reach) * 1000 : null;
  const per100 = inter !== null && reach >= 100 ? (inter / reach) * 100 : null;
  const sharesVerdict = per1k === null ? null : verdict(shares! / reach, i.usual.sharesPerReach);
  const interVerdict = per100 === null ? null : verdict(inter! / reach, i.usual.interactionsPerReach);
  // Explain Higher/Lower only where one can show; otherwise say plainly why there is no comparison.
  const compareNote = (v: Verdict | null, enough: boolean, threshold: number) =>
    v ? USUAL_NOTE : !enough ? `Higher or Lower appears once this post reaches ${n(threshold)} accounts.` : NEEDS_POSTS;
  const interactions: Row[] = [
    {
      key: 'shares',
      name: 'Shares',
      value: shares === null ? DASH : n(shares),
      verdict: sharesVerdict,
      source: 'From Instagram',
      sheet: {
        tells: "People who sent this post to someone. It is Instagram's strongest sign a post will spread.",
        how:
          shares === null
            ? 'Instagram has not shared this number yet.'
            : `${n(shares)} ${plural(shares, 'person', 'people')} sent it${per1k === null ? '.' : `, out of ${n(reach)} reached. ${n(shares)} ÷ ${n(reach)} × 1,000 = ${one(per1k)} per 1,000 reached.`}`,
        know: compareNote(sharesVerdict, per1k !== null, 1000),
      },
    },
    {
      key: 'reposts',
      name: 'Reposts',
      value: i.reposts === null ? DASH : n(i.reposts),
      verdict: null,
      source: 'From Instagram',
      sheet: {
        tells: 'People who shared it to their own followers. A repost puts your post in front of people who have never seen you.',
        how: i.reposts === null ? 'Instagram has not shared this number yet.' : `Instagram reports ${n(i.reposts)} ${plural(i.reposts, 'repost', 'reposts')}. Inkling shows the number as given.`,
        know: "Reposts are separate from shares: a share goes to one person, a repost goes to all of someone's followers. Reposts never get a Higher or Lower.",
      },
    },
    {
      key: 'inter',
      name: 'Total interactions',
      value: inter === null ? DASH : n(inter),
      verdict: interVerdict,
      source: 'From Instagram',
      sheet: {
        tells: 'Likes, comments, shares and saves added together. It shows how many of the people who saw it did something about it.',
        how:
          inter === null
            ? 'Instagram has not shared this number yet.'
            : `Instagram counts ${n(inter)} interactions across ${n(reach)} accounts reached${per100 === null ? '.' : `. ${n(inter)} ÷ ${n(reach)} × 100 = ${one(per100)} per 100 reached.`}`,
        know: compareNote(interVerdict, per100 !== null, 100),
      },
    },
  ];

  // Photos and carousels: Instagram gives this post's own counts, so show them and estimate only when missing.
  const own = (a: { key: string; name: string; count: number | null; tells: string; how: (c: number) => string; know: string; est: Row }): Row =>
    i.isReel || a.count === null
      ? a.est
      : { key: a.key, name: a.name, value: n(a.count), verdict: null, source: 'From Instagram', sheet: { tells: a.tells, how: a.how(a.count), know: a.know } };

  const profile: Row[] = [
    own({
      key: 'visits',
      name: 'Profile visits',
      count: i.profileVisitsCount,
      tells: 'Visits to your profile that came from this post. A step before people follow you.',
      how: (c) => `This is Instagram's own count for this post: ${n(c)} ${plural(c, 'visit', 'visits')}. Inkling shows the number as given.`,
      know: 'Instagram counts these for photo and carousel posts, so no split is needed.',
      est: estimateRow({
        key: 'visits',
        name: 'Profile visits',
        est: i.profileVisits,
        ageMin,
        tells: 'Visits to your profile in its first 2 days, split by views. A step before people follow you.',
        how: (v, e) =>
          `Each hour in its first 2 days, we take the profile visits on your whole account and give this post the share of your views it got that hour. Added up: about ${n(v)}${i.reach && i.reach >= 1000 ? `, or ${one((v / i.reach) * 1000)} per 1,000 reached` : ''}.${e.soFar ? SO_FAR : ''}`,
        unavailable: "Inkling has no profile visit counts from this post's first 2 days, so it can't split them.",
        know: `Instagram does not say which post a profile visit came from, so this is our best split. ${SPLIT_NOTE}`,
      }),
    }),
    own({
      key: 'follows',
      name: 'New followers',
      count: i.followsCount,
      tells: 'Followers gained from this post, as Instagram counts them.',
      how: (c) => `This is Instagram's own count for this post: ${n(c)} new ${plural(c, 'follower', 'followers')}. Inkling shows the number as given.`,
      know: 'Instagram counts these for photo and carousel posts, so no split is needed.',
      est: estimateRow({
        key: 'follows',
        name: 'New followers',
        est: i.newFollowers,
        ageMin,
        tells: 'Followers gained in its first 2 days, split by non-follower views. Shows roughly how many new followers this post brought in.',
        how: (v, e) =>
          `Each hour in its first 2 days, we take the followers your account gained minus the ones it lost, and give this post the share of non-follower views it got that hour. Added up: about ${n(v)}.${e.soFar ? SO_FAR : ''}`,
        unavailable: "Inkling can't work this out yet. It needs your follower counts and your account's views for the hours since posting.",
        know: `Instagram does not say which post a follower came from, and people who unfollow in the same hour are taken off the total. ${SPLIT_NOTE}`,
      }),
    }),
  ];

  return { watch, interactions, profile };
}

function estimateRow(a: {
  key: string;
  name: string;
  est: Estimate | null;
  ageMin: number;
  tells: string;
  how: (rounded: number, e: Estimate) => string;
  unavailable: string;
  know: string;
}): Row {
  const base = { key: a.key, name: a.name, verdict: null, source: 'Estimated' as const };
  if (a.est === null) return { ...base, value: DASH, sheet: { tells: a.tells, how: a.unavailable, know: a.know } };
  const e: Estimate = { ...a.est, soFar: a.est.soFar || a.ageMin < DAY_MIN };
  const rounded = Math.round(Math.max(0, e.value));
  const how = `${a.how(rounded, e)}${e.partial ? ` ${PARTIAL}` : ''}`;
  return { ...base, value: estimateText(e), sheet: { tells: a.tells, how, know: a.know } };
}

/** Reads a typed length in seconds (a decimal comma counts as a point). Null when it is not a number from 1 to 900. */
export function parseSeconds(text: string): number | null {
  const t = text.trim();
  if (t === '') return null;
  const n = Number(/^\d*,\d*$/.test(t) ? t.replace(',', '.') : t);
  return Number.isFinite(n) && n >= 1 && n <= 900 ? n : null;
}
