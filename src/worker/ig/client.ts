import type { MediaPoint } from '../../shared/types';

export const GRAPH_BASE = 'https://graph.instagram.com/v26.0';

export interface IgMedia {
  id: string;
  timestamp: number;
  mediaType: string;
  mediaProductType: string;
  caption: string | null;
  permalink: string | null;
  thumbnailUrl: string | null;
}

export interface IgResult<T> {
  data: T;
  raw: unknown;
  usagePct: number;
}

export type IgErrorKind = 'token' | 'permission' | 'rate_limit' | 'unsupported_metric' | 'not_found' | 'other';

/** Removes `access_token=<value>` (up to `&` or end of text) so a token never reaches storage or logs. */
export function scrubSecrets(text: string): string {
  return text.replace(/access_token=[^&\s"']*/gi, 'access_token=[redacted]');
}

export class IgError extends Error {
  kind: IgErrorKind;
  code?: number;
  constructor(kind: IgErrorKind, message: string, code?: number) {
    super(scrubSecrets(message));
    this.name = 'IgError';
    this.kind = kind;
    this.code = code;
  }
}

export interface IgProfile {
  id: string;
  username: string;
  followersCount: number | null;
  followsCount: number | null;
  mediaCount: number | null;
}

export type IgMediaInsights = Omit<MediaPoint, 't'>;

export interface IgComment {
  id: string;
  text: string;
  username: string | null;
  likeCount: number;
  /** Epoch ms. */
  timestamp: number;
}

export interface InstagramClient {
  me(): Promise<IgResult<IgProfile>>;
  recentMedia(limit: number): Promise<IgResult<IgMedia[]>>;
  mediaInsights(mediaId: string, productType: string): Promise<IgResult<IgMediaInsights>>;
  /** One page (the 50 newest comments); no paging. */
  mediaComments(mediaId: string): Promise<IgResult<IgComment[]>>;
  /** since/until are epoch ms. */
  accountViewsByFollowType(
    since: number,
    until: number,
  ): Promise<IgResult<{ follower: number | null; nonFollower: number | null }>>;
  refreshToken(): Promise<{ accessToken: string; expiresAt: number }>;
}

const MEDIA_METRICS = [
  'views',
  'reach',
  'likes',
  'comments',
  'shares',
  'saved',
  'total_interactions',
  'follows',
  'profile_visits',
] as const;

const REEL_METRICS: readonly string[] = [
  'views',
  'reach',
  'likes',
  'comments',
  'shares',
  'saved',
  'total_interactions',
];
const STORY_METRICS: readonly string[] = ['views', 'reach', 'shares', 'total_interactions', 'follows', 'profile_visits'];
const MAX_METRIC_REMOVALS = 3;

export function metricsFor(productType: string): string[] {
  if (productType === 'REELS') return [...REEL_METRICS];
  if (productType === 'STORY') return [...STORY_METRICS];
  return [...MEDIA_METRICS];
}

/** First requested metric named in the error text before any "one of" list, longest names first. */
function findRejectedMetric(message: string, metrics: string[]): string | undefined {
  const head = message.split(/\b(?:must be )?one of\b/i)[0] ?? message;
  return [...metrics].sort((a, b) => b.length - a.length).find((m) => head.includes(m));
}

const METRIC_KEY: Record<string, keyof IgMediaInsights> = {
  views: 'views',
  reach: 'reach',
  likes: 'likes',
  comments: 'comments',
  shares: 'shares',
  saved: 'saved',
  total_interactions: 'totalInteractions',
  follows: 'follows',
  profile_visits: 'profileVisits',
};

const USAGE_FIELDS = ['call_count', 'total_cputime', 'total_time'];

function maxUsage(value: unknown): number {
  if (Array.isArray(value)) return Math.max(0, ...value.map(maxUsage));
  if (value && typeof value === 'object') {
    let m = 0;
    for (const [k, v] of Object.entries(value)) {
      if (USAGE_FIELDS.includes(k) && typeof v === 'number') m = Math.max(m, v);
      else m = Math.max(m, maxUsage(v));
    }
    return m;
  }
  return 0;
}

function parseUsage(headers: Headers): number {
  let m = 0;
  for (const name of ['x-business-use-case-usage', 'x-app-usage']) {
    const h = headers.get(name);
    if (!h) continue;
    try {
      m = Math.max(m, maxUsage(JSON.parse(h)));
    } catch {
      // ignore malformed usage header
    }
  }
  return m;
}

function kindForCode(code: number | undefined): IgErrorKind {
  if (code === 190) return 'token';
  if (code === 10 || code === 200) return 'permission';
  if (code === 4 || code === 17 || code === 32 || code === 613) return 'rate_limit';
  return 'other';
}

function requireId(v: unknown): string {
  if ((typeof v === 'string' && v !== '') || typeof v === 'number') return String(v);
  throw new IgError('other', 'Instagram response missing user id');
}

function requireTimestamp(v: unknown): number {
  const t = typeof v === 'string' ? Date.parse(v) : NaN;
  if (!Number.isFinite(t)) throw new IgError('other', `Unparseable media timestamp: ${String(v)}`);
  return t;
}

const numOrNull = (v: unknown): number | null => (typeof v === 'number' ? v : null);

export class RealInstagramClient implements InstagramClient {
  constructor(
    private token: string,
    private fetchFn: typeof fetch = fetch,
  ) {}

  private async get(
    path: string,
    params: Record<string, string>,
  ): Promise<{ body: any; usagePct: number }> {
    const qs = new URLSearchParams({ ...params, access_token: this.token });
    return this.parse(await this.request(`${GRAPH_BASE}${path}?${qs.toString()}`), path.endsWith('/insights'));
  }

  private async request(url: string): Promise<Response> {
    try {
      return await this.fetchFn(url);
    } catch (err) {
      throw new IgError('other', `Network error: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  private async parse(res: Response, insights = false): Promise<{ body: any; usagePct: number }> {
    const text = await res.text();
    let body: any = null;
    try {
      body = JSON.parse(text);
    } catch {
      // non-JSON body
    }
    if (!res.ok || body?.error) {
      const e = body?.error;
      const code: number | undefined = typeof e?.code === 'number' ? e.code : undefined;
      const message = String(e?.message ?? `HTTP ${res.status}`);
      if (code === 100 && e?.error_subcode === 33) throw new IgError('not_found', message, code);
      if (code === 100) throw new IgError(insights ? 'unsupported_metric' : 'other', message, code);
      throw new IgError(kindForCode(code), message, code);
    }
    if (body === null || typeof body !== 'object' || Array.isArray(body)) {
      throw new IgError('other', 'Instagram returned a non-JSON-object response');
    }
    return { body, usagePct: parseUsage(res.headers) };
  }

  async me(): Promise<IgResult<IgProfile>> {
    const { body, usagePct } = await this.get('/me', {
      fields: 'user_id,username,followers_count,follows_count,media_count',
    });
    return {
      data: {
        id: requireId(body.user_id ?? body.id),
        username: String(body.username ?? ''),
        followersCount: numOrNull(body.followers_count),
        followsCount: numOrNull(body.follows_count),
        mediaCount: numOrNull(body.media_count),
      },
      raw: body,
      usagePct,
    };
  }

  async recentMedia(limit: number): Promise<IgResult<IgMedia[]>> {
    const { body, usagePct } = await this.get('/me/media', {
      fields: 'id,timestamp,media_type,media_product_type,caption,permalink,thumbnail_url',
      limit: String(limit),
    });
    const data: IgMedia[] = ((body.data ?? []) as any[]).map((m) => ({
      id: String(m.id),
      timestamp: requireTimestamp(m.timestamp),
      mediaType: String(m.media_type ?? ''),
      mediaProductType: String(m.media_product_type ?? ''),
      caption: m.caption ?? null,
      permalink: m.permalink ?? null,
      thumbnailUrl: m.thumbnail_url ?? null,
    }));
    return { data, raw: body, usagePct };
  }

  async mediaInsights(mediaId: string, productType: string): Promise<IgResult<IgMediaInsights>> {
    let metrics = metricsFor(productType);
    let result: { body: any; usagePct: number } | null = null;
    for (let removed = 0; result === null; removed++) {
      try {
        result = await this.get(`/${mediaId}/insights`, { metric: metrics.join(',') });
      } catch (err) {
        if (!(err instanceof IgError) || err.kind !== 'unsupported_metric' || removed >= MAX_METRIC_REMOVALS) throw err;
        const bad = findRejectedMetric(err.message, metrics);
        if (!bad) throw err;
        metrics = metrics.filter((m) => m !== bad);
      }
    }
    const out: IgMediaInsights = {
      views: null,
      reach: null,
      likes: null,
      comments: null,
      shares: null,
      saved: null,
      totalInteractions: null,
      follows: null,
      profileVisits: null,
    };
    for (const item of (result.body.data ?? []) as any[]) {
      const key = METRIC_KEY[item?.name];
      if (key) out[key] = numOrNull(item.values?.[0]?.value ?? item.total_value?.value);
    }
    return { data: out, raw: result.body, usagePct: result.usagePct };
  }

  async mediaComments(mediaId: string): Promise<IgResult<IgComment[]>> {
    const { body, usagePct } = await this.get(`/${mediaId}/comments`, {
      fields: 'id,text,username,like_count,timestamp',
      limit: '50',
    });
    // A comment with a missing id or text, or an unparseable timestamp, is skipped; it must not fail the page.
    const data: IgComment[] = [];
    for (const c of (body.data ?? []) as any[]) {
      const timestamp = typeof c?.timestamp === 'string' ? Date.parse(c.timestamp) : NaN;
      if (c?.id == null || typeof c.text !== 'string' || !Number.isFinite(timestamp)) continue;
      data.push({
        id: String(c.id),
        text: c.text,
        username: typeof c.username === 'string' && c.username !== '' ? c.username : null,
        likeCount: typeof c.like_count === 'number' ? c.like_count : 0,
        timestamp,
      });
    }
    return { data, raw: body, usagePct };
  }

  async accountViewsByFollowType(
    since: number,
    until: number,
  ): Promise<IgResult<{ follower: number | null; nonFollower: number | null }>> {
    let last: { body: any; usagePct: number } | null = null;
    for (const breakdown of ['follow_type', 'follower_type']) {
      last = await this.get('/me/insights', {
        metric: 'views',
        period: 'day',
        metric_type: 'total_value',
        breakdown,
        since: String(Math.floor(since / 1000)),
        until: String(Math.floor(until / 1000)),
      });
      const results: any[] = last.body?.data?.[0]?.total_value?.breakdowns?.[0]?.results ?? [];
      if (results.length > 0) {
        let follower: number | null = null;
        let nonFollower: number | null = null;
        for (const r of results) {
          const dim = r.dimension_values?.[0];
          if (dim === 'FOLLOWER') follower = numOrNull(r.value);
          else if (dim === 'NON_FOLLOWER') nonFollower = numOrNull(r.value);
        }
        return { data: { follower, nonFollower }, raw: last.body, usagePct: last.usagePct };
      }
    }
    return { data: { follower: null, nonFollower: null }, raw: last?.body ?? null, usagePct: last?.usagePct ?? 0 };
  }

  async refreshToken(): Promise<{ accessToken: string; expiresAt: number }> {
    const qs = new URLSearchParams({ grant_type: 'ig_refresh_token', access_token: this.token });
    const res = await this.request(`https://graph.instagram.com/refresh_access_token?${qs.toString()}`);
    const { body } = await this.parse(res);
    if (typeof body.access_token !== 'string' || body.access_token === '') {
      throw new IgError('other', 'Token refresh response missing access_token');
    }
    if (typeof body.expires_in !== 'number' || !Number.isFinite(body.expires_in)) {
      throw new IgError('other', 'Token refresh response missing expires_in');
    }
    return { accessToken: body.access_token, expiresAt: Date.now() + body.expires_in * 1000 };
  }
}
