import type { MediaPoint } from '../../shared/types';

export const GRAPH_BASE = 'https://graph.facebook.com/v27.0';

export interface IgMedia {
  id: string;
  timestamp: number;
  mediaType: string;
  mediaProductType: string;
  caption: string | null;
  permalink: string | null;
  thumbnailUrl: string | null;
}

/** The fields refreshed on an existing post. */
export interface IgThumb {
  id: string;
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

/**
 * Removes `access_token=<value>` (up to `&` or end of text) and any bare run that looks like a Meta token
 * (`EAA…`), so a token never reaches storage or logs even when Meta echoes it in an error message.
 */
export function scrubSecrets(text: string): string {
  return text.replace(/access_token=[^&\s"']*/gi, 'access_token=[redacted]').replace(/EAA[A-Za-z0-9]{20,}/g, '[redacted]');
}

/** Replaces a known token (raw, encodeURIComponent and form-encoded) wherever it appears in text. */
export function redactToken(text: string, token: string): string {
  // A very short literal would mangle ordinary messages.
  if (token.length < 8) return text;
  let out = text;
  for (const form of new Set([token, encodeURIComponent(token), new URLSearchParams({ t: token }).toString().slice(2)])) {
    out = out.split(form).join('[redacted]');
  }
  return out;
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

export type IgMediaInsights = Omit<MediaPoint, 't'> & {
  /** Fraction of views that left within 3 seconds, 0 to 1 (Instagram reports a percentage). */
  skipRate: number | null;
  avgWatchMs: number | null;
  totalWatchMs: number | null;
  reposts: number | null;
};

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
  /** Up to `maxPages` pages (50 each) of the newest posts, for refreshing expiring thumbnail links. */
  mediaThumbnails(maxPages?: number): Promise<IgResult<IgThumb[]>>;
  mediaInsights(mediaId: string, productType: string): Promise<IgResult<IgMediaInsights>>;
  /** One page (the 50 newest comments); no paging. */
  mediaComments(mediaId: string): Promise<IgResult<IgComment[]>>;
  /** since/until are epoch ms. */
  accountViewsByFollowType(
    since: number,
    until: number,
  ): Promise<IgResult<AccountViews>>;
  /** The video file URL of a media item; null when Instagram omits it (some Reels, e.g. licensed music). */
  mediaUrl(mediaId: string): Promise<IgResult<string | null>>;
  /** Profile views over [since, until) (epoch ms, since a Pacific midnight); null when Meta returns no value. */
  accountProfileViews(since: number, until: number): Promise<IgResult<number | null>>;
  /** Follows and unfollows over [dayStart, dayEnd) (epoch ms); nulls when Meta returns no breakdown results. */
  followsAndUnfollows(
    dayStart: number,
    dayEnd: number,
  ): Promise<IgResult<{ follows: number | null; unfollows: number | null }>>;
}

/** Account views split by follower type; `breakdown` is the breakdown name that produced the results, or null. */
export interface AccountViews {
  follower: number | null;
  nonFollower: number | null;
  breakdown: string | null;
}

export const VIEWS_BREAKDOWNS = ['follow_type', 'follower_type'] as const;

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
  'reposts',
] as const;

const REEL_METRICS: readonly string[] = [
  'views',
  'reach',
  'likes',
  'comments',
  'shares',
  'saved',
  'total_interactions',
  'reels_skip_rate',
  'ig_reels_avg_watch_time',
  'ig_reels_video_view_total_time',
  'reposts',
];
const STORY_METRICS: readonly string[] = ['views', 'reach', 'shares', 'total_interactions', 'follows', 'profile_visits', 'reposts'];
const MAX_METRIC_REMOVALS = 6;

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
  reels_skip_rate: 'skipRate',
  ig_reels_avg_watch_time: 'avgWatchMs',
  ig_reels_video_view_total_time: 'totalWatchMs',
  reposts: 'reposts',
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

export function kindForCode(code: number | undefined): IgErrorKind {
  if (code === undefined) return 'other';
  if (code === 190 || code === 102) return 'token';
  if (code === 10 || (code >= 200 && code <= 299)) return 'permission';
  if (code === 4 || code === 17 || code === 32 || code === 613 || code === 341 || code === 368) return 'rate_limit';
  if (code >= 80000 && code <= 80014) return 'rate_limit';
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

/** IDs go into request paths, so only digits are accepted (account) or digits and underscores (media). */
function checkAccountId(id: string): string {
  if (!/^\d+$/.test(id)) throw new IgError('other', 'Unexpected Instagram account ID format');
  return id;
}

function checkMediaId(id: string): string {
  if (!/^[0-9_]+$/.test(id)) throw new IgError('other', 'Unexpected Instagram media ID format');
  return id;
}

const numOrNull = (v: unknown): number | null => (typeof v === 'number' ? v : null);

export class RealInstagramClient implements InstagramClient {
  private igUserId: string | null;
  private preferredUserId: string | null;
  private viewsBreakdown: string | null;
  private fetchFn: typeof fetch;

  constructor(
    private token: string,
    opts: { igUserId?: string | null; preferredUserId?: string | null; viewsBreakdown?: string | null; fetchFn?: typeof fetch } = {},
  ) {
    this.igUserId = opts.igUserId || null;
    this.viewsBreakdown = (VIEWS_BREAKDOWNS as readonly string[]).includes(opts.viewsBreakdown ?? '') ? opts.viewsBreakdown! : null;
    this.preferredUserId = opts.preferredUserId?.trim() || null;
    // Call the global unbound: the Workers built-in throws "Illegal invocation" when called as a method.
    this.fetchFn = opts.fetchFn ?? ((input, init) => fetch(input, init));
  }

  /** The Instagram account ID: the one given at construction, else looked up once and remembered. */
  private async userId(): Promise<{ id: string; usagePct: number }> {
    if (this.igUserId) return { id: checkAccountId(this.igUserId), usagePct: 0 };
    const { body, usagePct } = await this.get('/me/assigned_instagram_accounts', { fields: 'id,username' });
    const accounts = ((body.data ?? []) as any[]).filter((a) => a?.id != null).map((a) => String(a.id));
    if (accounts.length === 0) {
      throw new IgError(
        'permission',
        "No Instagram account is assigned to this access token. Connect your professional account in the Meta app's Unified login setup.",
      );
    }
    let id: string | undefined = accounts.length === 1 ? accounts[0] : undefined;
    if (id === undefined && this.preferredUserId && accounts.includes(this.preferredUserId)) id = this.preferredUserId;
    if (id === undefined) {
      throw new IgError('other', 'Several Instagram accounts are assigned to this token. Set IG_USER_ID to the one to track.');
    }
    this.igUserId = checkAccountId(id);
    return { id, usagePct };
  }

  private async get(
    path: string,
    params: Record<string, string>,
  ): Promise<{ body: any; usagePct: number; after: string | null }> {
    const qs = new URLSearchParams({ ...params, access_token: this.token });
    return this.parse(await this.request(`${GRAPH_BASE}${path}?${qs.toString()}`), path.endsWith('/insights'));
  }

  private async request(url: string): Promise<Response> {
    try {
      return await this.fetchFn(url);
    } catch (err) {
      throw new IgError('other', redactToken(`Network error: ${err instanceof Error ? err.message : String(err)}`, this.token));
    }
  }

  private async parse(res: Response, insights = false): Promise<{ body: any; usagePct: number; after: string | null }> {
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
      const message = redactToken(String(e?.message ?? `HTTP ${res.status}`), this.token);
      if (code === 100 && e?.error_subcode === 33) throw new IgError('not_found', message, code);
      if (code === 100) throw new IgError(insights ? 'unsupported_metric' : 'other', message, code);
      throw new IgError(kindForCode(code), message, code);
    }
    if (body === null || typeof body !== 'object' || Array.isArray(body)) {
      throw new IgError('other', 'Instagram returned a non-JSON-object response');
    }
    // Paging URLs embed the access token: keep only the next cursor (when there is a next page), drop the rest before anything is stored.
    const after = body.paging?.next && typeof body.paging?.cursors?.after === 'string' ? body.paging.cursors.after : null;
    delete body.paging;
    return { body, usagePct: parseUsage(res.headers), after };
  }

  async me(): Promise<IgResult<IgProfile>> {
    const { id } = await this.userId();
    const { body, usagePct } = await this.get(`/${id}`, {
      fields: 'id,username,followers_count,follows_count,media_count',
    });
    return {
      data: {
        id: requireId(body.id),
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
    const { id } = await this.userId();
    const { body, usagePct } = await this.get(`/${id}/media`, {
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

  async mediaThumbnails(maxPages = 4): Promise<IgResult<IgThumb[]>> {
    const { id } = await this.userId();
    const data: IgThumb[] = [];
    const raw: unknown[] = [];
    let usagePct = 0;
    let after: string | null = null;
    for (let page = 0; page < maxPages; page++) {
      const params: Record<string, string> = { fields: 'id,caption,permalink,thumbnail_url', limit: '50' };
      if (after) params.after = after;
      const res = await this.get(`/${id}/media`, params);
      usagePct = Math.max(usagePct, res.usagePct);
      raw.push(res.body);
      for (const m of (res.body.data ?? []) as any[]) {
        data.push({
          id: String(m.id),
          caption: m.caption ?? null,
          permalink: m.permalink ?? null,
          thumbnailUrl: m.thumbnail_url ?? null,
        });
      }
      after = res.after;
      if (!after) break;
    }
    return { data, raw, usagePct };
  }

  async mediaInsights(mediaId: string, productType: string): Promise<IgResult<IgMediaInsights>> {
    checkMediaId(mediaId);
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
      skipRate: null,
      avgWatchMs: null,
      totalWatchMs: null,
      reposts: null,
    };
    for (const item of (result.body.data ?? []) as any[]) {
      const key = METRIC_KEY[item?.name];
      if (!key) continue;
      const value = numOrNull(item.values?.[0]?.value ?? item.total_value?.value);
      // Instagram reports the skip rate as a percentage; it is stored as a 0 to 1 fraction.
      out[key] = key === 'skipRate' && value !== null ? value / 100 : value;
    }
    return { data: out, raw: result.body, usagePct: result.usagePct };
  }

  async mediaUrl(mediaId: string): Promise<IgResult<string | null>> {
    checkMediaId(mediaId);
    const { body, usagePct } = await this.get(`/${mediaId}`, { fields: 'media_url' });
    const url = typeof body?.media_url === 'string' && body.media_url !== '' ? body.media_url : null;
    return { data: url, raw: { id: body?.id ?? mediaId }, usagePct };
  }

  async accountProfileViews(since: number, until: number): Promise<IgResult<number | null>> {
    const { id } = await this.userId();
    const r = await this.get(`/${id}/insights`, {
      metric: 'profile_views',
      period: 'day',
      metric_type: 'total_value',
      since: String(Math.floor(since / 1000)),
      until: String(Math.floor(until / 1000)),
    });
    return { data: numOrNull(r.body?.data?.[0]?.total_value?.value), raw: r.body, usagePct: r.usagePct };
  }

  async mediaComments(mediaId: string): Promise<IgResult<IgComment[]>> {
    checkMediaId(mediaId);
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

  async followsAndUnfollows(
    dayStart: number,
    dayEnd: number,
  ): Promise<IgResult<{ follows: number | null; unfollows: number | null }>> {
    const { id } = await this.userId();
    const r = await this.get(`/${id}/insights`, {
      metric: 'follows_and_unfollows',
      period: 'day',
      metric_type: 'total_value',
      breakdown: 'follow_type',
      since: String(Math.floor(dayStart / 1000)),
      until: String(Math.floor(dayEnd / 1000)),
    });
    // Meta omits zero-value breakdown entries: a present total_value with no results is a quiet day (0/0).
    if (!r.body?.data?.[0]?.total_value) return { data: { follows: null, unfollows: null }, raw: r.body, usagePct: r.usagePct };
    const results: any[] = r.body.data[0].total_value.breakdowns?.[0]?.results ?? [];
    let follows = 0;
    let unfollows = 0;
    for (const x of Array.isArray(results) ? results : []) {
      const dim = x?.dimension_values?.[0];
      if (dim === 'FOLLOWER') follows = numOrNull(x.value) ?? 0;
      else if (dim === 'NON_FOLLOWER') unfollows = numOrNull(x.value) ?? 0;
    }
    return { data: { follows, unfollows }, raw: r.body, usagePct: r.usagePct };
  }

  async accountViewsByFollowType(since: number, until: number): Promise<IgResult<AccountViews>> {
    const { id } = await this.userId();
    const attempt = async (breakdown: string) => {
      const r = await this.get(`/${id}/insights`, {
        metric: 'views',
        period: 'day',
        metric_type: 'total_value',
        breakdown,
        since: String(Math.floor(since / 1000)),
        until: String(Math.floor(until / 1000)),
      });
      const results: any[] = r.body?.data?.[0]?.total_value?.breakdowns?.[0]?.results ?? [];
      return { ...r, results };
    };
    const split = (r: Awaited<ReturnType<typeof attempt>>, breakdown: string): IgResult<AccountViews> => {
      let follower: number | null = null;
      let nonFollower: number | null = null;
      for (const x of r.results) {
        const dim = x.dimension_values?.[0];
        if (dim === 'FOLLOWER') follower = numOrNull(x.value);
        else if (dim === 'NON_FOLLOWER') nonFollower = numOrNull(x.value);
      }
      return { data: { follower, nonFollower, breakdown }, raw: r.body, usagePct: r.usagePct };
    };
    const empty = (r: Awaited<ReturnType<typeof attempt>>): IgResult<AccountViews> => ({
      data: { follower: null, nonFollower: null, breakdown: null },
      raw: r.body,
      usagePct: r.usagePct,
    });

    // A remembered name is used alone: one request, and a failure is the caller's to handle.
    if (this.viewsBreakdown) {
      const r = await attempt(this.viewsBreakdown);
      return r.results.length > 0 ? split(r, this.viewsBreakdown) : empty(r);
    }

    // Detection. A valid response (even an empty one) is evidence that Meta accepts that name, so it is remembered
    // when the other name fails softly. Only a hard failure, or both names failing, is thrown.
    const [first, second] = VIEWS_BREAKDOWNS;
    const isHard = (err: unknown) =>
      !(err instanceof IgError) || err.kind === 'token' || err.kind === 'permission' || err.kind === 'rate_limit';
    let firstEmpty: Awaited<ReturnType<typeof attempt>> | null = null;
    try {
      const r = await attempt(first);
      if (r.results.length > 0) return split(r, first);
      firstEmpty = r;
    } catch (err) {
      if (isHard(err)) throw err;
    }
    try {
      const r = await attempt(second);
      if (r.results.length > 0) return split(r, second);
      // Both answered empty: nothing to remember. Only the second answered: remember it.
      return firstEmpty !== null ? empty(r) : { ...empty(r), data: { follower: null, nonFollower: null, breakdown: second } };
    } catch (err) {
      if (isHard(err) || firstEmpty === null) throw err;
      return { ...empty(firstEmpty), data: { follower: null, nonFollower: null, breakdown: first } };
    }
  }
}
