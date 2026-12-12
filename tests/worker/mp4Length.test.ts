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
  it('falls back to the tail after a 500 on the first range', async () => {
    const { fetcher, calls } = fake([500, good]);
    expect(await fetchReelLengthMs('https://x/v.mp4', fetcher)).toBe(14200);
    expect(calls).toEqual(['bytes=0-65535', 'bytes=-524288']);
  });

  function streamed(head: Uint8Array, chunks: number, status: number) {
    const state = { pulled: 0, cancelled: false };
    const chunk = new Uint8Array(16384);
    const body = new ReadableStream<Uint8Array>({
      pull(c) {
        if (state.pulled === 0) c.enqueue(head);
        else if (state.pulled > chunks) return c.close();
        else c.enqueue(chunk);
        state.pulled++;
      },
      cancel() {
        state.cancelled = true;
      },
    });
    return { state, fetcher: (async () => new Response(body, { status })) as unknown as typeof fetch };
  }
  it('stops reading a full 200 body at the head cap', async () => {
    const { state, fetcher } = streamed(good, 400, 200); // ~6.5 MB available
    expect(await fetchReelLengthMs('https://x/v.mp4', fetcher)).toBe(14200);
    expect(state.cancelled).toBe(true);
    expect(state.pulled).toBeLessThan(10);
  });
  it('cancels the body on a non-OK response', async () => {
    const { state, fetcher } = streamed(good, 5, 500);
    expect(await fetchReelLengthMs('https://x/v.mp4', fetcher)).toBeNull();
    expect(state.cancelled).toBe(true);
  });
  it('treats a 200 on the tail request as a failure without reading it', async () => {
    const calls: Array<string | null> = [];
    const state = { pulled: 0 };
    const fetcher = (async (_u: unknown, init?: RequestInit) => {
      const range = new Headers(init?.headers).get('Range');
      calls.push(range);
      if (range === 'bytes=0-65535') return new Response(junk, { status: 206 });
      const body = new ReadableStream<Uint8Array>({
        pull(c) {
          state.pulled++;
          c.enqueue(good);
        },
      });
      return new Response(body, { status: 200 });
    }) as typeof fetch;
    expect(await fetchReelLengthMs('https://x/v.mp4', fetcher)).toBeNull();
    expect(calls).toHaveLength(2);
    expect(state.pulled).toBeLessThanOrEqual(1);
  });
  it('finds moov inside tail bytes that start mid-file, skipping bogus hits', async () => {
    const noise = Array.from({ length: 600 }, (_, i) => (i * 7 + 3) & 127);
    const bogus = [...u32(0x7fffffff), ...[...'moov'].map((c) => c.charCodeAt(0)), 1, 2, 3, 4];
    const tail = mp4(noise, bogus, noise, box('moov', mvhd0(1000, 14200)));
    const { fetcher, calls } = fake([junk, tail]);
    expect(await fetchReelLengthMs('https://x/v.mp4', fetcher)).toBe(14200);
    expect(calls).toHaveLength(2);
  });
});
