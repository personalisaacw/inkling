// Scene data for the README showcase images. Pure data plus one tiny resolver: no browser code here.
import type { DemoScenario } from '../demoPlan';

export type Scheme = 'light' | 'dark';

export type Callout = {
  /** Plain text of the pill. When `emphasisFrom` is set, the emphasis is joined in front of it. */
  text: string;
  /** Prefix rendered in signal-text. */
  emphasis?: string;
  /** Regex source with one capture group, run on the selector's text at capture time to fill `emphasis`. */
  emphasisFrom?: string;
  /** CSS selector in the captured page. A selector that matches nothing fails the run. */
  selector: string;
  /** Point inside the selector's box as fractions [x, y]; default is the centre. */
  at?: [number, number];
  /** Extra shift of the target in CSS px, for a dot that should sit just past the end of a line of text. */
  offset?: [number, number];
  /** Tour images only: shift the pill (not the dot) down by this many canvas px, so the leader angles clear of text beside the target. */
  pillShift?: number;
};

export type Shot = {
  id: string;
  route: string;
  /** desktop 1440x900 and mobile 390x844 (cover), laptop 1100x770, phone 390x960 and phoneShort 390x620 (tour). The colour scheme is the one being rendered. */
  viewport: 'desktop' | 'cover' | 'laptop' | 'mobile' | 'phone' | 'phoneShort';
  /** Seed the demo server must be running: a shot fails fast when the server was seeded differently. */
  scenario: DemoScenario;
  /** Button names to click, in order, before the shot. A leading ? marks a button that may already be gone (a dismissed hint). */
  click?: string[];
  /** Scroll the page this many CSS px before measuring, so the targets sit clear of the nav pill. */
  scrollY?: number;
  /** Selectors hidden (visibility, so the layout and scroll range stay put) after scrolling, to keep a neighbouring panel out of frame. */
  hide?: string[];
};

export type Scene = {
  id: string;
  kind: 'cover' | 'phone' | 'laptop';
  /** Callouts point into the first shot. */
  shots: Shot[];
  callouts: Callout[];
  title?: string;
  caption?: string;
  schemes: Scheme[];
};

/** Fill a callout's emphasis from the text found on the page. Throws when the pattern is absent. */
export function resolveCallout(callout: Callout, pageText: string): { text: string; emphasis?: string } {
  if (!callout.emphasisFrom) return { text: callout.text, emphasis: callout.emphasis };
  const m = new RegExp(callout.emphasisFrom).exec(pageText);
  if (!m?.[1]) throw new Error(`Showcase: no match for /${callout.emphasisFrom}/ in "${pageText}" (selector ${callout.selector})`);
  return { text: callout.text, emphasis: m[1] };
}

/** The live post's capture window ends at 60 min; past this age the "live" shots no longer read as mid-first-hour. */
const LIVE_MAX_AGE_MIN = 55;

/** Null when a server's posts show it is seeded for `scenario`; otherwise the command that fixes it. */
export function scenarioError(posts: { id: string; postedAt: number }[], scenario: DemoScenario, now = Date.now()): string | null {
  if (scenario === 'live') {
    const live = posts.find((p) => p.id === 'demo-live-1');
    if (!live) {
      return 'Showcase: this shot needs the live demo scenario, but the server has no demo-live-1 post. Run: npm run demo:seed:live, then restart the demo server.';
    }
    const ageMin = Math.round((now - live.postedAt) / 60_000);
    if (ageMin > LIVE_MAX_AGE_MIN) {
      return `Showcase: the live post (demo-live-1) is ${ageMin} min old, past its first hour. Run: npm run demo:seed:live, restart the demo server, then capture right away.`;
    }
    return null;
  }
  // The default scenario is the base seed that every scenario includes.
  return posts.some((p) => p.id === 'demo-seed-1') ? null : 'Showcase: this shot needs the demo data (demo-seed-1), but the server has none. Run: npm run demo:reset, then restart the demo server.';
}

const HERO = '[aria-labelledby~="latest-heading"]';

const LIVE_BADGE = { selector: '[data-showcase="usual-badge"]', at: [1.12, 0.5] as [number, number] };

export const SCENES: Scene[] = [
  {
    id: 'cover',
    kind: 'cover',
    schemes: ['dark'],
    shots: [
      { id: 'home-desktop', route: '/', viewport: 'cover', scenario: 'live', scrollY: 120 },
      { id: 'home-mobile', route: '/', viewport: 'mobile', scenario: 'live' },
    ],
    callouts: [
      { text: 'vs your usual post', emphasisFrom: '(\\d+(?:\\.\\d)?×)', ...LIVE_BADGE, offset: [25, 0] },
      { text: 'Weekly posting goal', selector: '[data-goal-tile]', at: [1.06, 0.45] },
      // A point on the live views line (about 30 min in), not the empty middle of the chart.
      { text: 'Live views, by the minute', selector: `${HERO} canvas`, at: [0.42, 0.45] },
    ],
  },
  {
    id: 'first-hour',
    kind: 'phone',
    schemes: ['light', 'dark'],
    title: 'The first hour, live',
    caption: 'See how a new post is doing minute by minute, next to your usual.',
    shots: [{ id: 'first-hour', route: '/', viewport: 'phone', scenario: 'live', scrollY: 50 }],
    callouts: [
      { text: 'Capture status at a glance', selector: '[data-showcase="capture-status"]', at: [0.7, 0.2] },
      { text: 'vs your usual post', emphasisFrom: '(\\d+(?:\\.\\d)?×)', ...LIVE_BADGE },
      { text: 'Live views, by the minute', selector: `${HERO} canvas`, at: [0.59, 0.175] },
    ],
  },
  {
    id: 'audience',
    kind: 'phone',
    schemes: ['light', 'dark'],
    title: 'Reaching new people',
    caption: 'Posts take off when non-followers start watching. See the split as it happens.',
    shots: [
      {
        id: 'audience',
        route: '/posts/demo-live-1',
        viewport: 'phoneShort',
        scenario: 'live',
        click: ['Follower vs Non-follower', '?Got it'],
        scrollY: 705,
        // Keep the Drivers panel out of frame: it is the subject of the next image.
        hide: ['[data-testid="driving-panel"]'],
      },
    ],
    callouts: [
      { text: 'from non-followers', emphasisFrom: '(\\d+%)', selector: '[data-testid="views-over-time"] [aria-live]', at: [1.02, 0.3] },
      { text: 'Views from non-followers', selector: '[data-testid="views-over-time"] canvas', at: [0.605, 0.135] },
      { text: 'Views from followers', selector: '[data-testid="views-over-time"] canvas', at: [0.605, 0.7] },
    ],
  },
  {
    id: 'why-it-worked',
    kind: 'laptop',
    schemes: ['light', 'dark'],
    title: 'Why it worked',
    caption: 'Every number next to your usual, and what drove it.',
    shots: [{ id: 'why-it-worked', route: '/posts/demo-live-1', viewport: 'laptop', scenario: 'live', scrollY: 230 }],
    callouts: [
      { text: 'Every stat, against your usual', selector: '[aria-label="Stats"]', at: [1, 0.5] },
      { text: 'What drove the numbers', selector: '[data-testid="driving-panel"]', at: [1, 0.5], pillShift: -12 },
      { text: 'This post against your usual', selector: '[data-testid="views-over-time"] canvas', at: [0.611, 0.139], pillShift: -12 },
    ],
  },
  {
    id: 'growth',
    kind: 'phone',
    schemes: ['light', 'dark'],
    title: 'Growth',
    caption: 'See how many followers you gained, and which posts came before the jumps.',
    shots: [{ id: 'growth', route: '/growth', viewport: 'phone', scenario: 'live' }],
    callouts: [
      { text: 'followers gained', emphasisFrom: 'gained ([\\d,]+)', selector: 'p:has-text("You gained")', at: [1, 0.5] },
      { text: 'Your posts, marked on the line', selector: '[aria-label="Followers over time"] canvas', at: [0.9, 0.2] },
      { text: 'What followed each post', selector: '[aria-labelledby="after-heading"]', at: [1, 0.35] },
    ],
  },
  {
    id: 'weekly-goal',
    kind: 'phone',
    schemes: ['light', 'dark'],
    title: 'Weekly goal',
    caption: 'Set how often you want to post, and watch the streak build.',
    shots: [{ id: 'weekly-goal', route: '/', viewport: 'phoneShort', scenario: 'live', scrollY: 176 }],
    callouts: [
      { text: 'met in a row', emphasisFrom: '(\\d+ weeks) met', selector: '[data-goal-tile] p:has-text("weeks met")', at: [1, 0.5], offset: [30, -2] },
      { text: 'Posts toward this week', selector: '[data-goal-tile] .goal-segments', at: [1, 0.5], offset: [14, 2] },
      { text: 'Days you posted', selector: '[data-goal-tile] .goal-day[data-today] .goal-dots', at: [0.5, 0.5], pillShift: 90 },
    ],
  },
];
