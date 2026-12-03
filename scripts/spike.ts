// Phase 0 spike: log one post's counters and the account follow-type split every N seconds.
// Runs in Node: `npm run spike -- --media <id> --minutes 90 --interval 60`
// Reads IG_ACCESS_TOKEN from .dev.vars (or the environment). The token is never printed.
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { GRAPH_BASE, RealInstagramClient } from '../src/worker/ig/client';
import { CSV_HEADER, csvRow, parseArgs, parseDevVars, type SpikeSample } from './spike-lib';

function loadToken(): string {
  let token = process.env.IG_ACCESS_TOKEN;
  if (!token && existsSync('.dev.vars')) token = parseDevVars(readFileSync('.dev.vars', 'utf8')).IG_ACCESS_TOKEN;
  if (!token) {
    console.error('IG_ACCESS_TOKEN not found. Put IG_ACCESS_TOKEN=... in .dev.vars (gitignored) or set it in the environment.');
    process.exit(1);
  }
  return token;
}

const token = loadToken();
const args = parseArgs(process.argv.slice(2));
const client = new RealInstagramClient(token);

/** Raw /{id}/insights call for one breakdown name. Returns the parsed split, or why it failed. */
async function rawSplit(
  igUserId: string,
  breakdown: 'follow_type' | 'follower_type',
  since: number,
  until: number,
): Promise<{ follower: number | null; nonFollower: number | null; ok: boolean; note: string }> {
  const qs = new URLSearchParams({
    metric: 'views',
    period: 'day',
    metric_type: 'total_value',
    breakdown,
    since: String(Math.floor(since / 1000)),
    until: String(Math.floor(until / 1000)),
    access_token: token,
  });
  try {
    const res = await fetch(`${GRAPH_BASE}/${igUserId}/insights?${qs.toString()}`);
    const body: any = await res.json().catch(() => null);
    if (!res.ok || body?.error) return { follower: null, nonFollower: null, ok: false, note: String(body?.error?.message ?? `HTTP ${res.status}`) };
    const results: any[] = body?.data?.[0]?.total_value?.breakdowns?.[0]?.results ?? [];
    let follower: number | null = null;
    let nonFollower: number | null = null;
    for (const r of results) {
      const dim = r.dimension_values?.[0];
      if (dim === 'FOLLOWER') follower = typeof r.value === 'number' ? r.value : null;
      else if (dim === 'NON_FOLLOWER') nonFollower = typeof r.value === 'number' ? r.value : null;
    }
    return { follower, nonFollower, ok: results.length > 0, note: results.length > 0 ? 'ok' : 'no breakdown results' };
  } catch (e) {
    return { follower: null, nonFollower: null, ok: false, note: e instanceof Error ? e.message : String(e) };
  }
}

async function resolvePost(): Promise<{ id: string; postedAt: number; productType: string }> {
  const recent = await client.recentMedia(25);
  if (args.media === null) {
    if (recent.data.length === 0) throw new Error('No media found on this account. Publish a test post first.');
    const newest = recent.data.reduce((a, b) => (b.timestamp > a.timestamp ? b : a));
    return { id: newest.id, postedAt: newest.timestamp, productType: newest.mediaProductType };
  }
  const found = recent.data.find((m) => m.id === args.media);
  if (found) return { id: found.id, postedAt: found.timestamp, productType: found.mediaProductType };
  const res = await fetch(`${GRAPH_BASE}/${args.media}?fields=timestamp,media_product_type&access_token=${encodeURIComponent(token)}`);
  const body: any = await res.json().catch(() => null);
  const t = typeof body?.timestamp === 'string' ? Date.parse(body.timestamp) : NaN;
  if (!Number.isFinite(t)) throw new Error(`Could not read the timestamp of media ${args.media}: ${body?.error?.message ?? `HTTP ${res.status}`}`);
  return { id: args.media, postedAt: t, productType: String(body?.media_product_type ?? '') };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const igUserId = (await client.me()).data.id;
  const post = await resolvePost();
  mkdirSync('spike-output', { recursive: true });
  const file = `spike-output/${post.id}.csv`;
  writeFileSync(file, CSV_HEADER + '\n');
  console.log(`Logging media ${post.id} (posted ${new Date(post.postedAt).toISOString()}) every ${args.intervalSec}s for ${args.minutes} min -> ${file}`);

  const samples: SpikeSample[] = [];
  const breakdownOk = { follow_type: 0, follower_type: 0 };
  const breakdownNote = { follow_type: '', follower_type: '' };
  const endAt = Date.now() + args.minutes * 60_000;
  let errors = 0;

  while (true) {
    const t = Date.now();
    // Account split and media insights are separate calls: a media failure must not hide the split.
    let ft: Awaited<ReturnType<typeof rawSplit>> | null = null;
    let fr: Awaited<ReturnType<typeof rawSplit>> | null = null;
    try {
      ft = await rawSplit(igUserId, 'follow_type', post.postedAt, t);
      fr = await rawSplit(igUserId, 'follower_type', post.postedAt, t);
      for (const [name, r] of [['follow_type', ft], ['follower_type', fr]] as const) {
        if (r.ok) breakdownOk[name]++;
        breakdownNote[name] = r.note;
      }
    } catch (e) {
      console.error(`[${new Date(t).toISOString()}] account split failed: ${e instanceof Error ? e.message : String(e)}`);
    }
    const splitText = (r: typeof ft) => (r === null ? 'n/a' : r.ok ? `${r.follower ?? '-'}/${r.nonFollower ?? '-'}` : `n/a (${r.note})`);
    try {
      const media = await client.mediaInsights(post.id, post.productType);
      const sample: SpikeSample = {
        t,
        minutesSincePost: Math.round((t - post.postedAt) / 60_000),
        media: media.data,
        follower: ft?.follower ?? null,
        nonFollower: ft?.nonFollower ?? null,
        followerTypeFollower: fr?.follower ?? null,
        followerTypeNonFollower: fr?.nonFollower ?? null,
        usagePct: media.usagePct,
      };
      samples.push(sample);
      appendFileSync(file, csvRow(sample) + '\n');
      console.log(
        `[${new Date(t).toISOString()}] +${sample.minutesSincePost}min views=${media.data.views ?? '-'} reach=${media.data.reach ?? '-'} ` +
          `follow_type=${splitText(ft)} follower_type=${splitText(fr)} usage=${media.usagePct}%`,
      );
    } catch (e) {
      errors++;
      console.error(
        `[${new Date(t).toISOString()}] media insights failed: ${e instanceof Error ? e.message : String(e)}; ` +
          `account split follow_type=${splitText(ft)} follower_type=${splitText(fr)}`,
      );
    }
    if (Date.now() + args.intervalSec * 1000 > endAt) break;
    await sleep(args.intervalSec * 1000);
  }
  summarise(samples, errors, breakdownOk, breakdownNote, file);
}

function summarise(
  samples: SpikeSample[],
  errors: number,
  ok: Record<string, number>,
  notes: Record<string, string>,
  file: string,
) {
  console.log('\n=== Phase 0 summary ===');
  console.log(`Samples: ${samples.length} (${errors} failed). CSV: ${file}`);
  if (samples.length === 0) return;

  const first = samples[0];
  const changed = samples.find((s) => s.media.views !== null && first.media.views !== null && s.media.views !== first.media.views);
  console.log(
    changed
      ? `1. Media counters: views first changed ${Math.round((changed.t - first.t) / 60_000)} min after the first sample (post age ${changed.minutesSincePost} min). Views ${first.media.views} -> ${changed.media.views}.`
      : '1. Media counters: views did not change during the run. Counters may lag more than the run length, or the post got no views.',
  );

  const working = (['follow_type', 'follower_type'] as const).filter((n) => ok[n] > 0);
  console.log(
    working.length > 0
      ? `2. Breakdown name that returned results: ${working.join(', ')}.`
      : `2. Neither breakdown returned results (follow_type: ${notes.follow_type}; follower_type: ${notes.follower_type}).`,
  );

  const splits = new Set(samples.filter((s) => s.follower !== null || s.nonFollower !== null).map((s) => `${s.follower}/${s.nonFollower}`));
  if (splits.size === 0) console.log('3. Account split: no values recorded, so it cannot be judged.');
  else if (splits.size === 1) console.log('3. Account split with a sub-day window did NOT change across samples: it is likely daily-only. Expect NO-GO on the minute split.');
  else console.log(`3. Account split with a sub-day window changed (${splits.size} distinct values across ${samples.length} samples): it responds to sub-day windows. Check the CSV for how often it refreshes.`);

  const peak = Math.max(0, ...samples.map((s) => s.usagePct));
  console.log(`4. Peak rate-limit usage seen: ${peak}%.`);
  console.log('Decision: GO if (1) changed within a few minutes AND (3) changed; otherwise keep exact totals and treat the split as coarse.');
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
});
