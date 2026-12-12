// One-off probe: checks each Unified login call once and prints a safe report.
// Run: `npm run probe`. Reads IG_ACCESS_TOKEN from the environment or .dev.vars.
// Prints only formatReport output, usage header names with numbers, and progress text. Never the token.
import { existsSync, readFileSync } from 'node:fs';
import { metricsFor, redactToken, scrubSecrets } from '../src/worker/ig/client';
import { pacificMidnight, previousPacificMidnight } from '../src/shared/schedule';
import { fetchReelLengthMs } from '../src/worker/ig/mp4Length';
import { parseDevVars } from './spike-lib';
import { PROBE_BASE, formatReport, summarise, usageNumbers, type ProbeResult } from './probe-lib';

function loadToken(): string {
  let token = process.env.IG_ACCESS_TOKEN;
  if (!token && existsSync('.dev.vars')) token = parseDevVars(readFileSync('.dev.vars', 'utf8')).IG_ACCESS_TOKEN;
  if (!token) {
    console.error('IG_ACCESS_TOKEN not found. Put IG_ACCESS_TOKEN=... in .dev.vars (gitignored) or set it in the environment.');
    process.exit(1);
  }
  return token.trim();
}

const token = loadToken();
const results: ProbeResult[] = [];
let usageShown = false;

async function call(name: string, path: string, params: Record<string, string>): Promise<{ ok: boolean; body: any }> {
  const qs = new URLSearchParams({ ...params, access_token: token });
  let status = 0;
  let body: unknown = null;
  try {
    const res = await fetch(`${PROBE_BASE}${path}?${qs.toString()}`);
    status = res.status;
    body = await res.json().catch(() => null);
    if (!usageShown) {
      usageShown = true;
      for (const h of ['x-app-usage', 'x-business-use-case-usage', 'x-ad-account-usage']) {
        const v = res.headers.get(h);
        if (v) console.log(`usage header ${h}: ${usageNumbers(v)}`);
      }
    }
  } catch {
    // network failure: reported below as a non-JSON response
  }
  const result = summarise(name, status, body, token);
  results.push(result);
  return { ok: result.ok, body };
}

async function main() {
  console.log('Probing Unified login calls (one request each)...');
  const accounts = await call('accounts', '/me/assigned_instagram_accounts', { fields: 'id,username' });
  const id: string | undefined = accounts.ok ? accounts.body?.data?.[0]?.id : undefined;
  if (!id) {
    if (accounts.ok) console.log('No Instagram account is assigned to this token.');
    console.log(formatReport(results));
    return;
  }

  await call('profile', `/${id}`, { fields: 'id,username,followers_count,follows_count,media_count' });
  const media = await call('media', `/${id}/media`, {
    fields: 'id,timestamp,media_type,media_product_type,caption,permalink,thumbnail_url',
    limit: '5',
  });

  const list: any[] = media.ok && Array.isArray(media.body?.data) ? media.body.data : [];
  const newest = list.reduce((a, b) => (a && String(a.timestamp) >= String(b.timestamp) ? a : b), null as any);
  if (newest?.id) {
    await call('media insights', `/${newest.id}/insights`, { metric: metricsFor(String(newest.media_product_type ?? '')).join(',') });
  } else {
    console.log('No media found, skipping media insights and comments.');
  }

  const until = Math.floor(Date.now() / 1000);
  const since = until - 24 * 60 * 60;
  for (const breakdown of ['follower_type', 'follow_type']) {
    await call(`account views (${breakdown})`, `/${id}/insights`, {
      metric: 'views',
      period: 'day',
      metric_type: 'total_value',
      breakdown,
      since: String(since),
      until: String(until),
    });
  }

  const dayEnd = pacificMidnight(Date.now());
  const dayStart = previousPacificMidnight(dayEnd);
  const fu = await call('follows and unfollows', `/${id}/insights`, {
    metric: 'follows_and_unfollows',
    period: 'day',
    metric_type: 'total_value',
    breakdown: 'follow_type',
    since: String(Math.floor(dayStart / 1000)),
    until: String(Math.floor(dayEnd / 1000)),
  });
  const fuResults = fu.body?.data?.[0]?.total_value?.breakdowns?.[0]?.results ?? [];
  console.log('follows/unfollows breakdown:', JSON.stringify(fuResults));

  const pv = await call('account profile_views', `/${id}/insights`, {
    metric: 'profile_views',
    period: 'day',
    metric_type: 'total_value',
    since: String(Math.floor(pacificMidnight(Date.now()) / 1000)),
    until: String(Math.floor(Date.now() / 1000)),
  });
  if (pv.ok) console.log('profile_views today:', JSON.stringify(pv.body?.data?.[0]?.total_value?.value ?? null));

  const newestReel = list
    .filter((m) => String(m.media_product_type ?? '') === 'REELS')
    .reduce((a, b) => (a && String(a.timestamp) >= String(b.timestamp) ? a : b), null as any);
  if (!newestReel?.id) {
    console.log('length read: skipped (no Reel in the recent media)');
  } else {
    const mu = await call('reel media_url', `/${newestReel.id}`, { fields: 'media_url' });
    const url: unknown = mu.ok ? mu.body?.media_url : undefined;
    if (typeof url !== 'string' || !url) {
      console.log('length read: failed at media_url (no URL returned)');
    } else {
      const ms = await fetchReelLengthMs(url);
      console.log(ms === null ? 'length read: failed at mp4 header read' : `length read: ${Math.round(ms / 100) / 10} s`);
    }
  }

  if (newest?.id) {
    await call('comments', `/${newest.id}/comments`, { fields: 'id,text,username,like_count,timestamp', limit: '5' });
  }
  console.log(formatReport(results));
}

main().catch((e) => {
  console.error(e instanceof Error ? scrubSecrets(redactToken(e.message, token)) : 'probe failed');
  process.exit(1);
});
