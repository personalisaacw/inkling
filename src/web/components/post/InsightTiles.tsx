// "Watch time", "Interactions" and "Profile activity". First view is names, numbers and Higher/Lower; every
// explanation lives in the tap-to-open sheets (DESIGN.md principle 7).
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useSaveReelLength } from '../../api';
import type { PostDetail } from '../../../shared/api-types';
import { insightRows, parseSeconds, type Row, type Source } from '../../post/insightRows';
import { BottomSheet } from '../BottomSheet';
import { Button } from '../Button';
import { InfoIcon } from './ViewsOverTime';

function Chip({ source }: { source: Source }) {
  return <span className="inline-block rounded-pill bg-ink/10 px-2 py-0.5 text-[11px] font-semibold text-ink-2">{source}</span>;
}

function RowButton({ r, onOpen }: { r: Row; onOpen: () => void }) {
  return (
    <li className="border-t border-line first:border-t-0">
      <button type="button" onClick={onOpen} className="w-full flex items-center gap-3 min-h-[58px] py-2 text-left bg-transparent cursor-pointer">
        <span className="min-w-0 text-[15px] text-ink">{r.name}</span>
        <span className="num ml-auto shrink-0 text-right text-[17px] font-bold text-ink">
          {r.value}
          {r.unit ? <>{' '}<span className="ml-1 text-[13px] font-normal text-ink-3">{r.unit}</span></> : null}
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

function Tile({ id, title, info, rows, footnote, extras }: { id: string; title: string; info: string; rows: Row[]; footnote?: string; extras?: Record<string, ReactNode> }) {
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
      {footnote ? (
        <p className="mt-3 mb-0 text-[12px] text-ink-3" data-testid="estimate-footnote">
          {footnote}
        </p>
      ) : null}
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
              {cur.sheet.tells}
            </p>
            <p>
              <b className="text-ink">How it's worked out</b>
              <br />
              {cur.sheet.how}
            </p>
            <p>
              <b className="text-ink">Good to know</b>
              <br />
              {cur.sheet.know}
            </p>
            {extras?.[cur.key]}
          </>
        ) : null}
      </BottomSheet>
    </section>
  );
}

const INVALID = 'Enter the length in seconds, from 1 to 900.';
const seconds = (ms: number) => Number((ms / 1000).toFixed(1));

/** "Reel length" inside the Average watch time sheet: type seconds and Save, or Change a saved one. */
function LengthField({ postId, ms }: { postId: string; ms: number | null }) {
  const save = useSaveReelLength(postId);
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const [invalid, setInvalid] = useState(false);
  const showInput = ms === null || editing;
  const inputId = useId();
  const msgId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const changeRef = useRef<HTMLButtonElement>(null);
  const focusChange = useRef(false);
  // Keyboard users keep their place: Change moves focus into the box, a saved length moves it back to Change.
  useEffect(() => {
    if (showInput && editing) inputRef.current?.focus();
    if (!showInput && focusChange.current) {
      focusChange.current = false;
      changeRef.current?.focus();
    }
  }, [showInput, editing]);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const clear = ms !== null && text.trim() === '';
    const n = parseSeconds(text);
    if (!clear && n === null) return setInvalid(true);
    setInvalid(false);
    save.mutate(clear ? null : n, {
      onSuccess: () => {
        focusChange.current = !clear;
        setEditing(false);
      },
    });
  };
  const message = invalid ? INVALID : save.isError ? "Couldn't save. Try again." : null;
  return (
    <div className="mt-4 pt-4 border-t border-line" data-testid="reel-length">
      <label htmlFor={inputId} className="font-bold text-ink">
        Reel length
      </label>
      {showInput ? (
        <form onSubmit={submit} noValidate className="mt-2 flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <input
              id={inputId}
              ref={inputRef}
              type="text"
              inputMode="decimal"
              value={text}
              placeholder="20"
              aria-invalid={message !== null}
              aria-describedby={message !== null ? msgId : undefined}
              onChange={(e) => setText(e.target.value)}
              className="w-24 min-h-11 px-3 text-base tabular-nums bg-transparent text-ink border border-line rounded-control"
            />
            <span className="text-sm text-ink-2">s</span>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? 'Saving…' : 'Save'}
            </Button>
          </div>
          {message ? (
            <p id={msgId} role="alert" className="m-0 text-sm" style={{ color: 'var(--bad)' }}>
              {message}
            </p>
          ) : null}
        </form>
      ) : (
        <div className="mt-1 flex items-center gap-3">
          <span className="num text-[17px] font-bold text-ink">{seconds(ms!)} s</span>
          <Button
            ref={changeRef}
            type="button"
            onClick={() => {
              setText(String(seconds(ms!)));
              setInvalid(false);
              save.reset();
              setEditing(true);
            }}
          >
            Change
          </Button>
        </div>
      )}
    </div>
  );
}

export function InsightTiles({ data, now }: { data: PostDetail; now: number }) {
  const rows = insightRows(data.insight, (now - data.post.postedAt) / 60_000);
  const profileInfo = rows.profile.some((r) => r.source === 'Estimated')
    ? 'Visits to your profile and new followers this post is credited with. Instagram only counts these for your whole account, so each post gets its share.'
    : 'Visits to your profile and new followers that came from this post, as Instagram counts them.';
  return (
    <div className={`mt-4 lg:mt-6 grid gap-4 lg:gap-6 lg:items-start ${rows.watch ? 'lg:grid-cols-3' : 'lg:grid-cols-2'}`}>
      {rows.watch ? (
        <Tile
          id="watch-tile"
          title="Watch time"
          info="How long people watched your reel, and how many stayed past the opening. Only reels have these numbers."
          rows={rows.watch}
          extras={{ avg: <LengthField postId={data.post.id} ms={data.insight.lengthMs} /> }}
        />
      ) : null}
      <Tile
        id="interactions-tile"
        title="Interactions"
        info="What people did with this post: sent it, reposted it, liked, commented or saved it."
        rows={rows.interactions}
      />
      <Tile
        id="profile-tile"
        title="Profile activity"
        info={profileInfo}
        rows={rows.profile}
        footnote={rows.profile.some((r) => r.source === 'Estimated') ? '~ Estimated. Tap for how.' : undefined}
      />
    </div>
  );
}
