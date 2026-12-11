const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
const exact = new Intl.NumberFormat('en-US');

export function formatCompact(n: number | null | undefined): string {
  return n === null || n === undefined ? '–' : compact.format(n);
}

/** Whole-number estimate: '–' for null, '<1' for fractions, '~' + rounded otherwise. */
export function formatEstimate(n: number | null): string {
  if (n === null) return '–';
  if (n <= 0) return '0';
  if (n < 1) return '<1';
  return `~${exact.format(Math.round(n))}`;
}

/** Exact value for title attributes. */
export function formatExact(n: number | null | undefined): string {
  return n === null || n === undefined ? 'No data' : exact.format(n);
}

/** Takes a 0-1 share. */
export function formatPercent(share: number | null | undefined): string {
  return share === null || share === undefined ? '–' : `${Math.round(share * 100)}%`;
}

export function formatRelative(t: number, now: number = Date.now()): string {
  const min = Math.floor(Math.max(0, now - t) / 60_000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return min % 60 === 0 || h >= 3 ? `${h} h ago` : `${h} h ${min % 60} min ago`;
  return `${Math.floor(h / 24)} d ago`;
}

// One formatter for every call: toLocaleString builds a new Intl.DateTimeFormat each time, which dominated the
// render of a long list (one title per row). Same options, same output.
let absoluteFormat: Intl.DateTimeFormat | null = null;
export function formatAbsolute(t: number): string {
  absoluteFormat ??= new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  return absoluteFormat.format(new Date(t));
}
