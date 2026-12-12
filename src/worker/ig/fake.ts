import { pacificMidnight } from '../../shared/schedule';
import { demoAccountViews, demoBatchCutoff, demoComments, demoFollowers, demoMediaTotals, demoProfileViews, demoReelExtras } from '../../shared/demoCurves';
import {
  IgError,
  type AccountViews,
  type IgComment,
  type IgMedia,
  type IgMediaInsights,
  type IgProfile,
  type IgThumb,
  type IgResult,
  type InstagramClient,
} from './client';

const MIN_MS = 60_000;
const USAGE_PCT = 5;

interface DemoRow {
  id: string;
  posted_at: number;
  seed: number;
  media_product_type: string;
  caption: string | null;
}

export class FakeInstagramClient implements InstagramClient {
  constructor(
    private db: D1Database,
    private now: () => number,
  ) {}

  async me(): Promise<IgResult<IgProfile>> {
    const now = this.now();
    const row = await this.db.prepare('SELECT COUNT(*) AS n FROM demo_media').first<{ n: number }>();
    const { results } = await this.db
      .prepare('SELECT posted_at FROM demo_media WHERE posted_at <= ?')
      .bind(now)
      .all<{ posted_at: number }>();
    const data: IgProfile = {
      id: 'demo-ig-user',
      username: 'demo_creator',
      followersCount: demoFollowers(now, results.map((r) => r.posted_at)),
      followsCount: 321,
      mediaCount: row?.n ?? 0,
    };
    return { data, raw: { demo: true }, usagePct: USAGE_PCT };
  }

  async recentMedia(limit: number): Promise<IgResult<IgMedia[]>> {
    const { results } = await this.db
      .prepare('SELECT * FROM demo_media WHERE posted_at <= ? ORDER BY posted_at DESC LIMIT ?')
      .bind(this.now(), limit)
      .all<DemoRow>();
    const data = results.map((r) => ({
      id: r.id,
      timestamp: r.posted_at,
      mediaType: r.media_product_type === 'REELS' ? 'VIDEO' : 'IMAGE',
      mediaProductType: r.media_product_type,
      caption: r.caption,
      permalink: `https://www.instagram.com/p/${r.id}/`,
      thumbnailUrl: null,
    }));
    return { data, raw: { demo: true }, usagePct: USAGE_PCT };
  }

  async mediaThumbnails(_maxPages?: number): Promise<IgResult<IgThumb[]>> {
    const { results } = await this.db
      .prepare('SELECT id, caption FROM demo_media WHERE posted_at <= ? ORDER BY posted_at DESC')
      .bind(this.now())
      .all<{ id: string; caption: string | null }>();
    const data = results.map((r) => ({
      id: r.id,
      caption: r.caption,
      permalink: `https://www.instagram.com/p/${r.id}/`,
      thumbnailUrl: null,
    }));
    return { data, raw: { demo: true }, usagePct: USAGE_PCT };
  }

  async mediaInsights(mediaId: string, productType: string): Promise<IgResult<IgMediaInsights>> {
    const row = await this.db
      .prepare('SELECT * FROM demo_media WHERE id = ?')
      .bind(mediaId)
      .first<DemoRow>();
    if (!row) throw new IgError('other', `Unknown demo media ${mediaId}`);
    const ageMin = Math.max(0, (this.now() - row.posted_at) / MIN_MS);
    const totals = demoMediaTotals(row.seed, ageMin);
    const reel = productType === 'REELS';
    const data: IgMediaInsights = { ...totals, ...demoReelExtras(row.seed, totals, reel) };
    return { data, raw: { demo: true }, usagePct: USAGE_PCT };
  }

  async mediaUrl(_mediaId: string): Promise<IgResult<string | null>> {
    // Demo posts have no video file; fetching a length would also mean a network request. The seed sets length_ms directly.
    return { data: null, raw: { demo: true }, usagePct: USAGE_PCT };
  }

  async accountProfileViews(since: number, until: number): Promise<IgResult<number | null>> {
    // A running total for the day window, a steady share of the views the same window shows (see accountViewsByFollowType).
    const { results } = await this.db
      .prepare('SELECT posted_at, seed FROM demo_media WHERE posted_at < ?')
      .bind(until)
      .all<{ posted_at: number; seed: number }>();
    const posts = results.map((r) => ({ postedAt: r.posted_at, seed: r.seed }));
    return { data: demoProfileViews(posts, since, demoBatchCutoff(since, until)), raw: { demo: true }, usagePct: USAGE_PCT };
  }

  async mediaComments(mediaId: string): Promise<IgResult<IgComment[]>> {
    const row = await this.db
      .prepare('SELECT * FROM demo_media WHERE id = ?')
      .bind(mediaId)
      .first<DemoRow>();
    if (!row) throw new IgError('other', `Unknown demo media ${mediaId}`);
    const ageMin = Math.max(0, (this.now() - row.posted_at) / MIN_MS);
    const data: IgComment[] = demoComments(row.seed, ageMin).map((c) => ({
      id: c.id,
      text: c.text,
      username: c.username,
      likeCount: c.likeCount,
      timestamp: row.posted_at + c.ageMin * MIN_MS,
    }));
    return { data, raw: { demo: true }, usagePct: USAGE_PCT };
  }

  async followsAndUnfollows(
    _dayStart: number,
    _dayEnd: number,
  ): Promise<IgResult<{ follows: number | null; unfollows: number | null }>> {
    return { data: { follows: null, unfollows: null }, raw: { demo: true }, usagePct: USAGE_PCT };
  }

  async accountViewsByFollowType(since: number, until: number): Promise<IgResult<AccountViews>> {
    // Like Meta: only a Pacific-midnight `since` is answered, `until` is ignored beyond the batch cutoff.
    if (since !== pacificMidnight(since)) {
      return { data: { follower: null, nonFollower: null, breakdown: null }, raw: { demo: true }, usagePct: USAGE_PCT };
    }
    const { results } = await this.db
      .prepare('SELECT posted_at, seed FROM demo_media WHERE posted_at < ?')
      .bind(until)
      .all<{ posted_at: number; seed: number }>();
    const posts = results.map((r) => ({ postedAt: r.posted_at, seed: r.seed }));
    return { data: { ...demoAccountViews(posts, since, demoBatchCutoff(since, until)), breakdown: 'follow_type' }, raw: { demo: true }, usagePct: USAGE_PCT };
  }
}
