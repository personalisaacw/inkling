// DEMO ONLY (spike): "How people watched" and "What it led to" tiles, with a per-row explainer sheet.
import { useState, type ReactNode } from 'react';
import type { PostDetail, PostInsight } from '../../../shared/api-types';
import { formatExact } from '../../format';
import { verdictFor, type Verdict } from '../../post/driving';
import { BottomSheet } from '../BottomSheet';

type Source = 'From Instagram' | 'Worked out' | 'Estimated';
interface RowModel {
  key: string;
  name: string;
  helper: string;
  value: string;
  note: string | null;
  verdict: Verdict | null;
  source: Source;
  tells: string;
  how: string;
  good: string;
}

const DAY_MS = 86_400_000;
const FOOT = "~ means estimated. Tap any row to see how it's worked out.";
const one = (n: number) => n.toFixed(1);
const pct = (n: number) => `${Math.round(n * 100)}%`;
const verdict = (mine: number | null, usual: number | null): Verdict | null =>
  mine === null || usual === null ? null : verdictFor(mine, [usual, usual, usual]);
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

const USUAL_NOTE = 'Higher and Lower compare this post with your usual post.';
const SKIP_NOTE = 'Instagram marks skip rate as an estimate it is still refining, and only gives it for Reels.';
const SPLIT_NOTE = 'Estimates get less certain when you post several times close together.';

function Chip({ source }: { source: Source }) {
  return <span className="inline-block rounded-pill bg-ink/10 px-2 py-0.5 text-[11px] font-semibold text-ink-2">{source}</span>;
}

function RowButton({ r, onOpen }: { r: RowModel; onOpen: () => void }) {
  const up = r.verdict === 'Higher';
  return (
    <li className="border-t border-line first:border-t-0">
      <button type="button" onClick={onOpen} className="w-full flex items-center gap-3 min-h-[58px] py-2 text-left bg-transparent cursor-pointer">
        <span className="min-w-0">
          <span className="block text-[15px] text-ink">{r.name}</span>
          <span className="block text-[13px] text-ink-3">{r.helper}</span>
          {r.note ? <span className="num block sm:hidden text-[13px] font-medium text-ink-2">{r.note}</span> : null}
        </span>
        <span className="num ml-auto shrink-0 text-right text-[17px] font-bold text-ink">
          {r.value}
          {r.note ? <span className="hidden sm:block text-[13px] font-medium text-ink-2">{r.note}</span> : null}
          {r.verdict ? (
            <span className="block text-[13px] font-medium" style={{ color: up ? 'var(--signal-text)' : 'var(--ink-2)' }}>
              {r.verdict}
            </span>
          ) : null}
        </span>
      </button>
    </li>
  );
}

function Tile({ id, title, answer, children, rows }: { id: string; title: string; answer: string; children?: ReactNode; rows: RowModel[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const cur = rows.find((r) => r.key === open) ?? null;
  return (
    <section className="tile p-4 sm:p-5 min-w-0" aria-labelledby={`${id}-heading`} data-testid={id}>
      <h2 id={`${id}-heading`} className="text-[17px] font-semibold">
        {title}
      </h2>
      <p className="mt-1 mb-3 text-[15px] text-ink-2">{answer}</p>
      {children}
      <ul className="m-0 p-0 list-none">
        {rows.map((r) => (
          <RowButton key={r.key} r={r} onOpen={() => setOpen(r.key)} />
        ))}
      </ul>
      <p className="mt-3 mb-0 text-[12px] text-ink-3">{FOOT}</p>
      <BottomSheet open={cur !== null} onClose={() => setOpen(null)} title={cur?.name ?? ''}>
        {cur ? (
          <>
            <p>
              <Chip source={cur.source} />
            </p>
            <p>
              <b className="text-ink">What it tells you</b>
              <br />
              {cur.tells}
            </p>
            <p>
              <b className="text-ink">How it's worked out</b>
              <br />
              {cur.how}
            </p>
            <p>
              <b className="text-ink">Good to know</b>
              <br />
              {cur.good}
            </p>
          </>
        ) : null}
      </BottomSheet>
    </section>
  );
}

function WatchBar({ i }: { i: PostInsight }) {
  const fill = Math.min(1, i.avgWatchSec / i.lengthSec) * 100;
  const tick = Math.min(100, (3 / i.lengthSec) * 100);
  return (
    <div className="mb-3">
      <div className="relative h-2 rounded-pill" style={{ background: 'color-mix(in srgb, var(--ink) 10%, transparent)' }} role="img" aria-label={`Average view ${one(i.avgWatchSec)} of ${i.lengthSec} seconds`}>
        <div className="absolute inset-y-0 left-0 rounded-pill" style={{ width: `${fill}%`, background: 'var(--ink)' }} />
        <div className="absolute -top-0.5 h-3 w-px" style={{ left: `${tick}%`, background: 'var(--ink-3)' }} />
        <span className="absolute top-[18px] text-[11px] leading-none text-ink-3 -translate-x-1/2" style={{ left: `${tick}%` }}>
          3s
        </span>
      </div>
      <p className="num mt-7 mb-0 text-[13px] text-ink-3">
        {one(i.avgWatchSec)} s average view · {i.lengthSec} s reel
      </p>
    </div>
  );
}

export function InsightTiles({ data, now }: { data: PostDetail; now: number }) {
  const i = data.insight;
  const latest = data.post.latest;
  if (!i || !latest) return null;
  const views = latest.views ?? 0;
  const reach = latest.reach ?? 0;
  const shares = latest.shares ?? 0;
  const inter = latest.totalInteractions ?? 0;
  const young = now - data.post.postedAt < 2 * DAY_MS;
  const so = young ? ' · so far' : '';

  // Watch tile
  const hook = i.skipRate === null ? null : 1 - i.skipRate;
  const watch = i.avgWatchSec / i.lengthSec;
  const vpp = reach > 0 ? views / reach : null;
  const watchRows: RowModel[] = [
    {
      key: 'hook',
      name: 'Got past the first 3 seconds',
      helper: 'How well your opening hooks people',
      value: hook === null ? '–' : pct(hook),
      note: null,
      verdict: verdict(hook, i.usual.hook),
      source: 'Worked out',
      tells:
        'The first 3 seconds decide whether Instagram keeps showing your reel. The higher this is, the more people your opening held onto.',
      how:
        i.skipRate === null
          ? 'Instagram has not shared the opening numbers for this reel yet.'
          : `Instagram says ${pct(i.skipRate)} of views skipped in the first 3 seconds. 100% − ${pct(i.skipRate)} = ${pct(hook!)}.`,
      good: `${SKIP_NOTE} ${USUAL_NOTE}`,
    },
    {
      key: 'avg',
      name: 'Average view',
      helper: 'How much of the reel a typical view lasted',
      value: pct(watch),
      note: `${one(i.avgWatchSec)} of ${i.lengthSec} s`,
      verdict: verdict(watch, i.usual.watch),
      source: 'Worked out',
      tells: 'Shows how much of your reel people usually watch. Short reels that people finish tend to get shown to more people.',
      how: `Instagram says the average view lasted ${one(i.avgWatchSec)} seconds and the reel is ${i.lengthSec} seconds long. ${one(i.avgWatchSec)} ÷ ${i.lengthSec} = ${pct(watch)}.`,
      good: `The reel's length is read from the video file. ${USUAL_NOTE}`,
    },
    {
      key: 'vpp',
      name: 'Views per person',
      helper: 'Above 1 means people watched again',
      value: vpp === null ? '–' : one(vpp),
      note: null,
      verdict: verdict(vpp, i.usual.viewsPerPerson),
      source: 'Worked out',
      tells: 'Replays are a good sign: people liked it enough to watch it more than once.',
      how: `It had ${formatExact(views)} views from ${formatExact(reach)} people. ${formatExact(views)} ÷ ${formatExact(reach)} = ${vpp === null ? '–' : one(vpp)}.`,
      good: `A person who watches twice counts as one person but two views. ${USUAL_NOTE}`,
    },
  ];
  const watchAnswer =
    hook === null
      ? 'Instagram shares the opening numbers once more people have watched.'
      : `${Math.round(hook * 10)} in 10 people got past the opening, and the average view lasted ${Math.round(i.avgWatchSec)} of ${i.lengthSec} seconds.`;

  // Spread tile
  const sendsPer1k = reach >= 1000 ? (shares / reach) * 1000 : null;
  const interPer100 = reach >= 100 ? (inter / reach) * 100 : null;
  const pvPer1k = reach >= 1000 ? (i.profileVisitsEst / reach) * 1000 : null;
  const fPer1k = i.nonFollowerViews >= 1000 ? (i.followsEst / i.nonFollowerViews) * 1000 : null;
  const spreadRows: RowModel[] = [
    {
      key: 'sends',
      name: 'Sent to someone',
      helper: "Instagram's strongest sign a post will spread",
      value: formatExact(shares),
      note: sendsPer1k === null ? null : `${one(sendsPer1k)} per 1,000 reached`,
      verdict: sendsPer1k === null ? null : verdict(sendsPer1k, i.usual.sendsPer1k),
      source: 'Worked out',
      tells: 'When people send a post to a friend, Instagram takes it as the strongest sign the post is worth showing to more people.',
      how: `${formatExact(shares)} people sent it${sendsPer1k === null ? '.' : `, out of ${formatExact(reach)} reached. ${formatExact(shares)} ÷ ${formatExact(reach)} × 1,000 = ${one(sendsPer1k)} per 1,000.`}`,
      good: `Sends are counted by Instagram as shares. Per-1,000 figures only show once at least 1,000 people were reached. ${USUAL_NOTE}`,
    },
    {
      key: 'reposts',
      name: 'Reposts',
      helper: 'People who shared it to their own followers',
      value: formatExact(i.reposts),
      note: null,
      verdict: null,
      source: 'From Instagram',
      tells: 'A repost puts your post in front of that person\'s own followers, so it can bring in people who have never seen you.',
      how: `Instagram reports ${formatExact(i.reposts)} ${plural(i.reposts, 'repost', 'reposts')}. Inkling shows the number as given.`,
      good: 'Reposts are separate from sends: a send goes to one person, a repost goes to all of someone\'s followers.',
    },
    {
      key: 'inter',
      name: 'Interactions',
      helper: 'Likes, comments, shares and saves',
      value: formatExact(inter),
      note: interPer100 === null ? null : `${one(interPer100)} per 100 reached`,
      verdict: interPer100 === null ? null : verdict(interPer100, i.usual.interactionsPer100),
      source: 'Worked out',
      tells: 'Shows how many of the people who saw it did something about it.',
      how: `Instagram counts ${formatExact(inter)} interactions across ${formatExact(reach)} people reached${interPer100 === null ? '.' : `. ${formatExact(inter)} ÷ ${formatExact(reach)} × 100 = ${one(interPer100)} per 100.`}`,
      good: `Per-100 figures only show once at least 100 people were reached. ${USUAL_NOTE}`,
    },
    {
      key: 'visits',
      name: 'Profile visits, its share',
      helper: 'Visits to your profile in its first 2 days, split by views',
      value: `~${formatExact(i.profileVisitsEst)}`,
      note: pvPer1k === null ? (young ? 'so far' : null) : `${one(pvPer1k)} per 1,000 reached${so}`,
      verdict: null,
      source: 'Estimated',
      tells: 'Shows how many people it sent to your profile, a step before they follow you.',
      how: `Each hour in its first 2 days, we take the profile visits on your whole account and give this post the share of your views it got that hour. Added up: about ${formatExact(i.profileVisitsEst)}.`,
      good: `Instagram does not say which post a profile visit came from, so this is our best split. ${SPLIT_NOTE}`,
    },
    {
      key: 'follows',
      name: 'New followers, its share',
      helper: 'Followers gained in its first 2 days, split by non-follower views',
      value: `~${formatExact(i.followsEst)}`,
      note: fPer1k === null ? (young ? 'so far' : null) : `${one(fPer1k)} per 1,000 non-followers${so}`,
      verdict: null,
      source: 'Estimated',
      tells: 'Shows roughly how many new followers this post brought in.',
      how: `Each hour in its first 2 days, we take the followers your account gained minus the ones it lost, and give this post the share of non-follower views it got that hour. Added up: about ${formatExact(i.followsEst)}, from ${formatExact(i.nonFollowerViews)} non-follower views.`,
      good: `Instagram does not say which post a follower came from, and people who unfollow in the same hour are taken off the total. ${SPLIT_NOTE}`,
    },
  ];
  const sendWord =
    sendsPer1k === null || i.usual.sendsPer1k === null ? '.' : sendsPer1k > i.usual.sendsPer1k ? ', more than your usual post.' : ', fewer than your usual post.';
  const spreadAnswer =
    shares === 0
      ? 'Nobody has sent it to someone yet.'
      : `${formatExact(shares)} ${plural(shares, 'person', 'people')} sent it to someone${sendWord}`;

  return (
    <div className="mt-4 lg:mt-6 grid gap-4 lg:gap-6 lg:grid-cols-2 lg:items-start">
      {i.isReel ? (
        <Tile id="watch-tile" title="How people watched" answer={watchAnswer} rows={watchRows}>
          <WatchBar i={i} />
        </Tile>
      ) : null}
      <Tile id="spread-tile" title="What it led to" answer={spreadAnswer} rows={spreadRows} />
    </div>
  );
}
