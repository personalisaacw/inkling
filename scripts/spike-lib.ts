// Pure helpers for scripts/spike.ts (unit-tested in tests/shared/spike.test.ts).
import type { IgErrorKind } from '../src/worker/ig/client';
import type { MediaPoint } from '../src/shared/types';

/** Parse a `.dev.vars` file: KEY=VALUE per line, `#` comments, optional surrounding quotes. */
export function parseDevVars(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    let value = line.slice(eq + 1).trim();
    if (value.length >= 2 && (value[0] === '"' || value[0] === "'") && value.endsWith(value[0])) {
      value = value.slice(1, -1);
    }
    out[key] = value;
  }
  return out;
}

export const CSV_HEADER = [
  'timestamp',
  'minutes_since_post',
  'views',
  'reach',
  'likes',
  'comments',
  'shares',
  'saved',
  'total_interactions',
  'follows',
  'profile_visits',
  'follow_type_follower',
  'follow_type_non_follower',
  'follower_type_follower',
  'follower_type_non_follower',
  'usage_pct',
].join(',');

export interface SpikeSample {
  t: number;
  minutesSincePost: number;
  media: Omit<MediaPoint, 't'>;
  /** Account views by `breakdown=follow_type` (window: post time .. now). */
  follower: number | null;
  nonFollower: number | null;
  /** Account views by `breakdown=follower_type`. */
  followerTypeFollower: number | null;
  followerTypeNonFollower: number | null;
  usagePct: number;
}

const cell = (v: number | null): string => (v === null ? '' : String(v));

export function csvRow(s: SpikeSample): string {
  const m = s.media;
  return [
    new Date(s.t).toISOString(),
    String(s.minutesSincePost),
    cell(m.views),
    cell(m.reach),
    cell(m.likes),
    cell(m.comments),
    cell(m.shares),
    cell(m.saved),
    cell(m.totalInteractions),
    cell(m.follows),
    cell(m.profileVisits),
    cell(s.follower),
    cell(s.nonFollower),
    cell(s.followerTypeFollower),
    cell(s.followerTypeNonFollower),
    String(s.usagePct),
  ].join(',');
}

export interface SpikeArgs {
  media: string | null;
  minutes: number;
  intervalSec: number;
}

export function parseArgs(argv: string[]): SpikeArgs {
  const args: SpikeArgs = { media: null, minutes: 90, intervalSec: 60 };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (flag !== '--media' && flag !== '--minutes' && flag !== '--interval') continue;
    const value = argv[++i];
    if (value === undefined) throw new Error(`${flag} needs a value`);
    if (flag === '--media') args.media = value;
    else {
      const n = Number(value);
      if (!Number.isFinite(n) || n <= 0) throw new Error(`${flag} must be a positive number, got "${value}"`);
      if (flag === '--minutes') args.minutes = n;
      else args.intervalSec = n;
    }
  }
  return args;
}

export type SpikeCall = 'follow_type' | 'follower_type' | 'media';

export interface SpikeState {
  /** Breakdown names that errored once and are not called again. */
  deadBreakdowns: string[];
  /** Consecutive samples in which any call errored. */
  errorSamples: number;
}

export interface SpikeCallResult {
  call: SpikeCall;
  /** The error kind, or null when the call did not fail. */
  error: IgErrorKind | null;
}

export const MAX_ERROR_SAMPLES = 3;

/**
 * Decides what the spike does after one sample. Stops the whole run on the first token, permission or rate_limit
 * error from any call, stops calling a breakdown name after its first error of any kind, and stops the run when
 * three samples in a row had any error. Pure: returns a new state.
 */
export function nextSpikeState(state: SpikeState, results: readonly SpikeCallResult[]): { state: SpikeState; stop: string | null } {
  const dead = new Set(state.deadBreakdowns);
  let stop: string | null = null;
  let anyError = false;
  for (const r of results) {
    if (r.error === null) continue;
    anyError = true;
    if (r.call !== 'media') dead.add(r.call);
    if (stop === null && (r.error === 'token' || r.error === 'permission' || r.error === 'rate_limit')) {
      stop = `the ${r.call} call failed with a ${r.error} error, and retrying would only repeat it`;
    }
  }
  const errorSamples = anyError ? state.errorSamples + 1 : 0;
  if (stop === null && errorSamples >= MAX_ERROR_SAMPLES) {
    stop = `${MAX_ERROR_SAMPLES} samples in a row had an error`;
  }
  return { state: { deadBreakdowns: [...dead], errorSamples }, stop };
}
