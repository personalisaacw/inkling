import { describe, expect, it } from 'vitest';
import { fetchReelLengthMs, mp4DurationMs } from '../../src/worker/ig/mp4Length';

function box(type: string, payload: number[]): number[] {
  const size = payload.length + 8;
  return [(size >>> 24) & 255, (size >>> 16) & 255, (size >>> 8) & 255, size & 255, ...[...type].map((c) => c.charCodeAt(0)), ...payload];
}
function u32(n: number): number[] {
  return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
}
const ftyp = box('ftyp', [...[...'isom'].map((c) => c.charCodeAt(0)), 0, 0, 0, 0]);
function mvhd0(timescale: number, duration: number): number[] {
  return box('mvhd', [0, 0, 0, 0, ...u32(0), ...u32(0), ...u32(timescale), ...u32(duration), ...new Array(80).fill(0)]);
}
function mvhd1(timescale: number, duration: number): number[] {
  return box('mvhd', [1, 0, 0, 0, ...u32(0), ...u32(0), ...u32(0), ...u32(0), ...u32(timescale), ...u32(0), ...u32(duration), ...new Array(80).fill(0)]);
}
const mp4 = (...parts: number[][]) => new Uint8Array(parts.flat());

describe('mp4DurationMs', () => {
  it('reads a version 0 header', () => {
    expect(mp4DurationMs(mp4(ftyp, box('moov', mvhd0(1000, 14200))))).toBe(14200);
  });
  it('reads a version 1 (64-bit) header', () => {
    expect(mp4DurationMs(mp4(ftyp, box('moov', mvhd1(600, 15600))))).toBe(26000);
  });
  it('returns null when moov is absent', () => {
    expect(mp4DurationMs(mp4(ftyp, box('free', [1, 2, 3])))).toBeNull();
  });
  it('returns null for a truncated mvhd', () => {
    const full = mp4(ftyp, box('moov', mvhd0(1000, 14200)));
    expect(mp4DurationMs(full.slice(0, ftyp.length + 8 + 8 + 12))).toBeNull();
  });
  it('returns null when the timescale is zero', () => {
    expect(mp4DurationMs(mp4(ftyp, box('moov', mvhd0(0, 100))))).toBeNull();
  });
});

describe('fetchReelLengthMs', () => {
  const good = mp4(ftyp, box('moov', mvhd0(1000, 14200)));
  const junk = mp4(ftyp, box('free', [1, 2, 3]));
  function fake(responses: Array<Uint8Array | 'throw' | number>) {
    const calls: Array<string | null> = [];
    const fetcher = (async (_url: unknown, init?: RequestInit) => {
      calls.push(new Headers(init?.headers).get('Range'));
      const r = responses[calls.length - 1];
      if (r === 'throw') throw new Error('network');
      if (typeof r === 'number') return new Response('x', { status: r });
      return new Response(r as Uint8Array, { status: 206 });
    }) as typeof fetch;
    return { fetcher, calls };
  }
  it('reads from the first range', async () => {
    const { fetcher, calls } = fake([good]);
    expect(await fetchReelLengthMs('https://x/v.mp4', fetcher)).toBe(14200);
    expect(calls).toEqual(['bytes=0-65535']);
  });
  it('falls back to the tail range', async () => {
    const { fetcher, calls } = fake([junk, good]);
    expect(await fetchReelLengthMs('https://x/v.mp4', fetcher)).toBe(14200);
    expect(calls).toEqual(['bytes=0-65535', 'bytes=-524288']);
  });
  it('returns null when both fail', async () => {
    const a = fake([500, 'throw']);
    expect(await fetchReelLengthMs('https://x/v.mp4', a.fetcher)).toBeNull();
    expect(a.calls.every((c) => c !== null)).toBe(true);
    const b = fake(['throw', junk]);
    expect(await fetchReelLengthMs('https://x/v.mp4', b.fetcher)).toBeNull();
  });
});
