// DEMO ONLY (spike): "Watch time", "Interactions" and "Profile activity" tiles. First view is names, numbers and
// Higher/Lower; every explanation lives in the tap-to-open sheets.
import { useState, type ReactNode } from 'react';
import type { PostDetail } from '../../../shared/api-types';
import { formatExact } from '../../format';
import { verdictFor, type Verdict } from '../../post/driving';
import { BottomSheet } from '../BottomSheet';
import { InfoIcon } from './ViewsOverTime';

type Source = 'From Instagram' | 'Worked out' | 'Estimated';
interface RowModel {
  key: string;
  name: string;
  value: ReactNode;
  verdict: Verdict | null;
  source: Source;
  tells: string;
  how: string;
  good: string;
}

const DAY_MS = 86_400_000;
const one = (n: number) => n.toFixed(1);
const pct = (n: number) => `${Math.round(n * 100)}%`;
const verdict = (mine: number | null, usual: number | null): Verdict | null =>
  mine === null || usual === null ? null : verdictFor(mine, [usual, usual, usual]);
const plural = (n: number, a: string, b: string) => (n === 1 ? a : b);

const USUAL_NOTE = 'Higher and Lower compare this post with your usual post.';
const SKIP_NOTE = 'Instagram marks skip rate as an estimate it is still refining, and only gives it for Reels.';
const SPLIT_NOTE = 'Estimates get less certain when you post several times close together.';

function Chip({ source }: { source: Source }) {
  return <span className="inline-block rounded-pill bg-ink/10 px-2 py-0.5 text-[11px] font-semibold text-ink-2">{source}</span>;
}

function RowButton({ r, onOpen }: { r: RowModel; onOpen: () => void }) {
  return (
    <li className="border-t border-line first:border-t-0">
      <button type="button" onClick={onOpen} className="w-full flex items-center gap-3 min-h-[58px] py-2 text-left bg-transparent cursor-pointer">
        <span className="min-w-0 text-[15px] text-ink">{r.name}</span>
        <span className="num ml-auto shrink-0 text-right text-[17px] font-bold text-ink">
          {r.value}
          {r.verdict ? (
            <span className="block text-[13px] font-medium" style={{ color: r.verdict === 'Higher' ? 'var(--signal-text)' : 'var(--ink-2)' }}>
              {r.verdict}
            </span>
          ) : null}
        </span>
        <span aria-hidden className="text-[20px] leading-none text-ink-3 -mr-1">
          ›
        </span>
      </button>
    </li>
  );
}

function Tile({ id, title, info, rows, footnote }: { id: string; title: string; info: string; rows: RowModel[]; footnote?: string }) {
  const [open, setOpen] = useState<string | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const cur = rows.find((r) => r.key === open) ?? null;
  return (
    <section className="tile p-4 sm:p-5 min-w-0" aria-labelledby={`${id}-heading`} data-testid={id}>
      <h2 id={`${id}-heading`} className="text-[17px] font-semibold flex items-center gap-1">
        {title}
        <button
          type="button"
          onClick={() => setInfoOpen(true)}
          aria-label={`About ${title}`}
          className="inline-flex items-center justify-center size-11 -my-2 rounded-pill text-ink-3 hover:text-ink"
        >
          <InfoIcon />
        </button>
      </h2>
      <ul className="m-0 p-0 list-none">
        {rows.map((r) => (
          <RowButton key={r.key} r={r} onOpen={() => setOpen(r.key)} />
        ))}
      </ul>
      {footnote ? <p className="mt-3 mb-0 text-[12px] text-ink-3">{footnote}</p> : null}
      <BottomSheet open={infoOpen} onClose={() => setInfoOpen(false)} title={title}>
        <p>{info}</p>
        <p>Tap a row to see how each number is worked out.</p>
      </BottomSheet>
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

export function InsightTiles({ data, now }: { data: PostDetail; now: number }) {
  const i = data.insight;
  const latest = data.post.latest;
  if (!i || !latest) return null;
  const views = latest.views ?? 0;
  const reach = latest.reach ?? 0;
  const shares = latest.shares ?? 0;
  const inter = latest.totalInteractions ?? 0;
  const young = now - data.post.postedAt < 2 * DAY_MS;
  const soFar = young ? ' The post is under 2 days old, so this is the total so far and will grow.' : '';

  const hook = i.skipRate === null ? null : 1 - i.skipRate;
  const watch = i.avgWatchSec / i.lengthSec;
  const vpp = reach > 0 ? views / reach : null;
  const watchRows: RowModel[] = [
    {
      key: 'hook',
      name: 'Watched past 3 seconds',
      value: hook === null ? '–' : pct(hook),
      verdict: verdict(hook, i.usual.hook),
      source: 'Worked out',
      tells: 'How well your opening hooks people. The first 3 seconds decide whether Instagram keeps showing your reel.',
      how:
        i.skipRate === null
          ? 'Instagram shares the opening numbers once more people have watched.'
          : `Instagram says ${pct(i.skipRate)} of views skipped in the first 3 seconds. 100% − ${pct(i.skipRate)} = ${pct(hook!)}.`,
      good: `${SKIP_NOTE} ${USUAL_NOTE}`,
    },
    {
      key: 'avg',
      name: 'Average watch time',
      value: (
        <>
          {one(i.avgWatchSec)} s<span className="ml-1 text-[13px] font-normal text-ink-3">of {i.lengthSec} s</span>
        </>
      ),
      verdict: verdict(watch, i.usual.watch),
      source: 'Worked out',
      tells: 'How much of the reel a typical view lasted. Reels that people watch to the end tend to be shown to more people.',
      how: `Instagram says the average view lasted ${one(i.avgWatchSec)} seconds and the reel is ${i.lengthSec} seconds long. ${one(i.avgWatchSec)} ÷ ${i.lengthSec} = ${pct(watch)} of the reel.`,
      good: `The reel's length is read from the video file. Higher and Lower compare the share of the reel watched with your usual reel.`,
    },
    {
      key: 'vpp',
      name: 'Views per account',
      value: vpp === null ? '–' : one(vpp),
      verdict: verdict(vpp, i.usual.viewsPerPerson),
      source: 'Worked out',
      tells: 'Above 1 means people watched again. Replays are a good sign that people liked it enough to watch twice.',
      how: `It had ${formatExact(views)} views from ${formatExact(reach)} accounts. ${formatExact(views)} ÷ ${formatExact(reach)} = ${vpp === null ? '–' : one(vpp)}.`,
      good: `Someone who watches twice counts as one account but two views. ${USUAL_NOTE}`,
    },
  ];

  const sendsPer1k = reach >= 1000 ? (shares / reach) * 1000 : null;
  const interPer100 = reach >= 100 ? (inter / reach) * 100 : null;
  const interRows: RowModel[] = [
    {
      key: 'shares',
      name: 'Shares',
      value: formatExact(shares),
      verdict: sendsPer1k === null ? null : verdict(sendsPer1k, i.usual.sendsPer1k),
      source: 'Worked out',
      tells: "People who sent this post to someone. It is Instagram's strongest sign a post will spread.",
      how: `${formatExact(shares)} ${plural(shares, 'person', 'people')} sent it${sendsPer1k === null ? '.' : `, out of ${formatExact(reach)} reached. ${formatExact(shares)} ÷ ${formatExact(reach)} × 1,000 = ${one(sendsPer1k)} per 1,000 reached.`}`,
      good: `The per-1,000 rate behind Higher and Lower only counts once at least 1,000 people were reached. ${USUAL_NOTE}`,
    },
    {
      key: 'reposts',
      name: 'Reposts',
      value: formatExact(i.reposts),
      verdict: null,
      source: 'From Instagram',
      tells: "People who shared it to their own followers. A repost puts your post in front of people who have never seen you.",
      how: `Instagram reports ${formatExact(i.reposts)} ${plural(i.reposts, 'repost', 'reposts')}. Inkling shows the number as given.`,
      good: 'Reposts are separate from shares: a share goes to one person, a repost goes to all of someone\'s followers.',
    },
    {
      key: 'inter',
      name: 'Total interactions',
      value: formatExact(inter),
      verdict: interPer100 === null ? null : verdict(interPer100, i.usual.interactionsPer100),
      source: 'Worked out',
      tells: 'Likes, comments, shares and saves added together. It shows how many of the people who saw it did something about it.',
      how: `Instagram counts ${formatExact(inter)} interactions across ${formatExact(reach)} accounts reached${interPer100 === null ? '.' : `. ${formatExact(inter)} ÷ ${formatExact(reach)} × 100 = ${one(interPer100)} per 100 reached.`}`,
      good: `The per-100 rate behind Higher and Lower only counts once at least 100 people were reached. ${USUAL_NOTE}`,
    },
  ];

  const pvPer1k = reach >= 1000 ? (i.profileVisitsEst / reach) * 1000 : null;
  const fPer1k = i.nonFollowerViews >= 1000 ? (i.followsEst / i.nonFollowerViews) * 1000 : null;
  const profileRows: RowModel[] = [
    {
      key: 'visits',
      name: 'Profile visits',
      value: `~${formatExact(i.profileVisitsEst)}`,
      verdict: null,
      source: 'Estimated',
      tells: 'Visits to your profile in its first 2 days, split by views. A step before people follow you.',
      how: `Each hour in its first 2 days, we take the profile visits on your whole account and give this post the share of your views it got that hour. Added up: about ${formatExact(i.profileVisitsEst)}${pvPer1k === null ? '.' : `, or ${one(pvPer1k)} per 1,000 reached.`}${soFar}`,
      good: `Instagram does not say which post a profile visit came from, so this is our best split. ${SPLIT_NOTE}`,
    },
    {
      key: 'follows',
      name: 'New followers',
      value: `~${formatExact(i.followsEst)}`,
      verdict: null,
      source: 'Estimated',
      tells: 'Followers gained in its first 2 days, split by non-follower views. Shows roughly how many new followers this post brought in.',
      how: `Each hour in its first 2 days, we take the followers your account gained minus the ones it lost, and give this post the share of non-follower views it got that hour. Added up: about ${formatExact(i.followsEst)}, from ${formatExact(i.nonFollowerViews)} non-follower views${fPer1k === null ? '.' : `, or ${one(fPer1k)} per 1,000 non-followers.`}${soFar}`,
      good: `Instagram does not say which post a follower came from, and people who unfollow in the same hour are taken off the total. ${SPLIT_NOTE}`,
    },
  ];

  return (
    <div className={`mt-4 lg:mt-6 grid gap-4 lg:gap-6 lg:items-start ${i.isReel ? 'lg:grid-cols-3' : 'lg:grid-cols-2'}`}>
      {i.isReel ? (
        <Tile
          id="watch-tile"
          title="Watch time"
          info="How long people watched your reel, and how many stayed past the opening. Only reels have these numbers."
          rows={watchRows}
        />
      ) : null}
      <Tile
        id="interactions-tile"
        title="Interactions"
        info="What people did with this post: sent it, reposted it, liked, commented or saved it."
        rows={interRows}
      />
      <Tile
        id="profile-tile"
        title="Profile activity"
        info="Visits to your profile and new followers this post is credited with. Instagram only counts these for your whole account, so each post gets its share."
        rows={profileRows}
        footnote="~ Estimated. Tap for how."
      />
    </div>
  );
}
