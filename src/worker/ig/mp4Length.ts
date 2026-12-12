// Reads a Reel's length from the MP4 `moov`/`mvhd` header. The Graph API has no duration field.

const type4 = (b: Uint8Array, o: number) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);

/** Walks boxes in [start, end), descending only into `moov`, and returns the mvhd duration in ms. */
export function mp4DurationMs(bytes: Uint8Array): number | null {
  return parse(bytes, false);
}

/** For tail bytes that start mid-file: scans for a `moov` fourcc whose box fits in the buffer. */
export function mp4DurationFromTail(bytes: Uint8Array): number | null {
  return parse(bytes, true);
}

function parse(bytes: Uint8Array, scanTail: boolean): number | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const walk = (start: number, end: number): number | null => {
    let pos = start;
    while (pos + 8 <= end) {
      let size = view.getUint32(pos);
      const type = type4(bytes, pos + 4);
      let header = 8;
      if (size === 1) {
        if (pos + 16 > end) return null;
        size = Number(view.getBigUint64(pos + 8));
        header = 16;
      } else if (size === 0) {
        size = end - pos;
      }
      if (size < header) return null;
      const bodyStart = pos + header;
      const boxEnd = Math.min(pos + size, end);
      if (type === 'moov') return walk(bodyStart, boxEnd);
      if (type === 'mvhd') return readMvhd(bodyStart, boxEnd);
      pos += size;
    }
    return null;
  };
  const readMvhd = (o: number, end: number): number | null => {
    if (o + 1 > end) return null;
    const version = bytes[o];
    let timescale: number;
    let duration: number;
    if (version === 0) {
      if (o + 20 > end) return null;
      timescale = view.getUint32(o + 12);
      duration = view.getUint32(o + 16);
    } else if (version === 1) {
      if (o + 32 > end) return null;
      timescale = view.getUint32(o + 20);
      duration = Number(view.getBigUint64(o + 24));
    } else return null;
    if (timescale <= 0) return null;
    return Math.round((duration / timescale) * 1000);
  };
  try {
    if (!scanTail) return walk(0, bytes.length);
    for (let i = 4; i + 4 <= bytes.length; i++) {
      if (type4(bytes, i) !== 'moov') continue;
      const size = view.getUint32(i - 4);
      if (size < 8 || i - 4 + size > bytes.length) continue;
      const found = walk(i - 4, i - 4 + size);
      if (found !== null) return found;
    }
    return null;
  } catch {
    return null;
  }
}

const HEAD_CAP = 65536;
const TAIL_CAP = 524288;

async function readCapped(res: Response, cap: number): Promise<Uint8Array> {
  if (!res.body) return new Uint8Array(0);
  const reader = res.body.getReader();
  const out = new Uint8Array(cap);
  let n = 0;
  try {
    while (n < cap) {
      const { done, value } = await reader.read();
      if (done) break;
      const take = Math.min(value.length, cap - n);
      out.set(value.subarray(0, take), n);
      n += take;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  return out.subarray(0, n);
}

async function tryRange(url: string, tail: boolean, fetcher: typeof fetch): Promise<number | null> {
  try {
    const res = await fetcher(url, { headers: { Range: tail ? `bytes=-${TAIL_CAP}` : `bytes=0-${HEAD_CAP - 1}` } });
    // A 200 on the tail request means the server ignored the suffix range; the file start is useless here.
    if (res.status !== 206 && !(res.status === 200 && !tail)) {
      await res.body?.cancel().catch(() => {});
      return null;
    }
    const bytes = await readCapped(res, tail ? TAIL_CAP : HEAD_CAP);
    return tail ? mp4DurationFromTail(bytes) : mp4DurationMs(bytes);
  } catch {
    return null;
  }
}

/** Header-first range, then the tail (moov is sometimes at the end). Never fetches without a Range header. */
export async function fetchReelLengthMs(mediaUrl: string, fetcher: typeof fetch = fetch): Promise<number | null> {
  return (await tryRange(mediaUrl, false, fetcher)) ?? (await tryRange(mediaUrl, true, fetcher));
}
