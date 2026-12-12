// Reads a Reel's length from the MP4 `moov`/`mvhd` header. The Graph API has no duration field.

const type4 = (b: Uint8Array, o: number) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);

/** Walks boxes in [start, end), descending only into `moov`, and returns the mvhd duration in ms. */
export function mp4DurationMs(bytes: Uint8Array): number | null {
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
    return walk(0, bytes.length);
  } catch {
    return null;
  }
}

async function tryRange(url: string, range: string, fetcher: typeof fetch): Promise<number | null> {
  try {
    const res = await fetcher(url, { headers: { Range: range } });
    if (res.status !== 206 && res.status !== 200) return null;
    return mp4DurationMs(new Uint8Array(await res.arrayBuffer()));
  } catch {
    return null;
  }
}

/** Header-first range, then the tail (moov is sometimes at the end). Never fetches without a Range header. */
export async function fetchReelLengthMs(mediaUrl: string, fetcher: typeof fetch = fetch): Promise<number | null> {
  return (
    (await tryRange(mediaUrl, 'bytes=0-65535', fetcher)) ?? (await tryRange(mediaUrl, 'bytes=-524288', fetcher))
  );
}
