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
};

export type Shot = {
  id: string;
  route: string;
  /** desktop 1440x900 and mobile 390x844 (cover), laptop 1100x770 and phone 390x960 (tour). The colour scheme is the one being rendered. */
  viewport: 'desktop' | 'cover' | 'laptop' | 'mobile' | 'phone';
  /** Seed the demo server must be running: a shot fails fast when the server was seeded differently. */
  scenario: DemoScenario;
  /** Button names to click, in order, before the shot. A leading ? marks a button that may already be gone (a dismissed hint). */
  click?: string[];
  /** Scroll the page this many CSS px before measuring, so the targets sit clear of the nav pill. */
  scrollY?: number;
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

/** Null when a server's post ids show it is seeded for `scenario`; otherwise the command that fixes it. */
export function scenarioError(postIds: string[], scenario: DemoScenario): string | null {
  if (scenario === 'live' && !postIds.includes('demo-live-1')) {
    return 'Showcase: this shot needs the live demo scenario, but the server has no demo-live-1 post. Run: npm run demo:seed:live, then restart the demo server.';
  }
  if (scenario === 'default' && !postIds.includes('demo-seed-1')) {
    return 'Showcase: this shot needs the default demo data (demo-seed-1), but the server has none. Run: npm run demo:reset, then restart the demo server.';
  }
  return null;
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
      { text: 'Live views, by the minute', selector: `${HERO} canvas`, at: [0.6, 0.3] },
    ],
  },
  {
    id: 'audience',
    kind: 'phone',
    schemes: ['light', 'dark'],
    title: 'Followers and non-followers',
    caption: 'See who is watching: people who follow you, and people who found you.',
    shots: [
      {
        id: 'audience',
        route: '/posts/demo-live-1',
        viewport: 'phone',
        scenario: 'live',
        click: ['Follower vs Non-follower', '?Got it'],
        scrollY: 705,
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
      { text: 'What drove the numbers', selector: '[data-testid="driving-panel"]', at: [1, 0.5] },
      { text: 'This post against your usual', selector: '[data-testid="views-over-time"] canvas', at: [0.985, 0.62] },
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
    shots: [{ id: 'weekly-goal', route: '/', viewport: 'phone', scenario: 'live' }],
    callouts: [
      { text: 'met in a row', emphasisFrom: '(\\d+ weeks) met', selector: '[data-goal-tile] p:has-text("weeks met")', at: [1, 0.5], offset: [30, -2] },
      { text: 'Posts toward this week', selector: '[data-goal-tile] .goal-segments', at: [1, 0.5], offset: [14, 2] },
      { text: 'Days you posted', selector: '[data-goal-tile] .goal-day:last-child .goal-dots', at: [0.5, 0.5] },
    ],
  },
];
