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
  side: 'left' | 'right' | 'top' | 'bottom';
};

export type Shot = {
  id: string;
  route: string;
  viewport: 'desktop' | 'mobile';
  scheme: Scheme;
  scenario: DemoScenario;
  fullPage?: boolean;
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

const HERO = '[aria-labelledby~="latest-heading"]';

export const SCENES: Scene[] = [
  {
    id: 'cover',
    kind: 'cover',
    schemes: ['dark'],
    shots: [
      { id: 'home-desktop-dark', route: '/', viewport: 'desktop', scheme: 'dark', scenario: 'live' },
      { id: 'home-mobile-dark', route: '/', viewport: 'mobile', scheme: 'dark', scenario: 'live' },
    ],
    callouts: [
      { text: 'vs your usual post', emphasisFrom: '(\\d+(?:\\.\\d)?×)', selector: '[data-showcase="usual-badge"]', at: [1.12, 0.5], side: 'top' },
      { text: 'Weekly posting goal', selector: '[data-goal-tile]', at: [1.06, 0.45], side: 'bottom' },
      // A point on the live views line (about 30 min in), not the empty middle of the chart.
      { text: 'Live views, by the minute', selector: `${HERO} canvas`, at: [0.52, 0.28], side: 'bottom' },
    ],
  },
];
