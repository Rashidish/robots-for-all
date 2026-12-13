// Load test scenarios (resilience-security RS-1, §2 targets): the shapes of real use, as request
// mixes and arrival rates, so the same runner can play a school morning, a competition day or the
// weekly parent batch against staging. Only pages and reads anyone may load are in the default
// mixes; signed-in calls need test accounts on staging and come with RS-f2.

export interface Step {
  /** A path on the target, always starting with "/". */
  path: string;
  /** How often this step is chosen against the others in the mix. */
  weight: number;
  method?: 'GET' | 'HEAD';
}

export interface Stage {
  /** Seconds this stage lasts; 0 jumps straight to its rate. */
  seconds: number;
  /** Requests per second at the end of the stage; the rate rises or falls in a straight line. */
  rate: number;
}

export interface Scenario {
  id: string;
  about: string;
  stages: Stage[];
  mix: Step[];
  /** The figure the scenario must meet to pass (RS-1): 95th percentile and error share. */
  pass: { p95_ms: number; error_pct: number };
}

/**
 * Requests per second from people online at once: each person asks for something every
 * `thinkSeconds` on average (a page, a progress sync, a check for new messages).
 */
export function rateFor(online: number, thinkSeconds = 30): number {
  if (online <= 0 || thinkSeconds <= 0) return 0;
  return Math.round((online / thinkSeconds) * 10) / 10;
}

// §2: 5,000 online at once.
const PEAK = rateFor(5000);

const LEARNING: Step[] = [
  { path: '/', weight: 2 },
  { path: '/lessons/', weight: 3 },
  { path: '/lessons/p1-crank-01/', weight: 8 },
  { path: '/lessons/p2-display-01/', weight: 6 },
  { path: '/code/', weight: 6 },
  { path: '/machines/', weight: 2 },
  { path: '/electronics/', weight: 2 },
  { path: '/helper-lessons.json', weight: 1 },
  { path: '/status/', weight: 1 },
  { path: '/sw.js', weight: 2 }
];

export const SCENARIOS: Scenario[] = [
  {
    id: 'school-morning',
    about:
      'A school morning: classes start at 08:00, the rate climbs to the 5,000-online peak, holds through break and falls after 14:00 (compressed to minutes).',
    stages: [
      { seconds: 120, rate: PEAK * 0.3 },
      { seconds: 180, rate: PEAK },
      { seconds: 300, rate: PEAK },
      { seconds: 120, rate: PEAK * 0.4 },
      { seconds: 60, rate: 0 }
    ],
    mix: LEARNING,
    pass: { p95_ms: 800, error_pct: 1 }
  },
  {
    id: 'term-start',
    about:
      'The first morning of term: every class opens at once, twice the peak for five minutes, to find the breaking point.',
    stages: [
      { seconds: 60, rate: PEAK },
      { seconds: 300, rate: PEAK * 2 },
      { seconds: 60, rate: 0 }
    ],
    mix: LEARNING,
    pass: { p95_ms: 1500, error_pct: 2 }
  },
  {
    id: 'competition-day',
    about:
      'A competition day: leaderboards and the event pages refreshed by many at once, on top of normal learning.',
    stages: [
      { seconds: 60, rate: PEAK * 0.5 },
      { seconds: 300, rate: PEAK * 1.2 },
      { seconds: 60, rate: 0 }
    ],
    mix: [...LEARNING, { path: '/competitions/', weight: 10 }, { path: '/events/', weight: 6 }],
    pass: { p95_ms: 1000, error_pct: 1 }
  },
  {
    id: 'parent-batch',
    about:
      'The weekly parent batch: messages go out and parents open the weekly question and Try at home within minutes.',
    stages: [
      { seconds: 60, rate: PEAK * 0.2 },
      { seconds: 240, rate: PEAK * 0.8 },
      { seconds: 60, rate: 0 }
    ],
    mix: [
      { path: '/home/', weight: 6 },
      { path: '/help-at-home/', weight: 4 },
      { path: '/home-questions.json', weight: 2 },
      { path: '/lessons/p1-crank-01/', weight: 2 },
      { path: '/', weight: 1 }
    ],
    pass: { p95_ms: 800, error_pct: 1 }
  },
  {
    id: 'smoke',
    about: 'A one-minute check that the runner and the target work, at a low rate.',
    stages: [
      { seconds: 0, rate: 5 },
      { seconds: 60, rate: 5 }
    ],
    mix: LEARNING,
    pass: { p95_ms: 1000, error_pct: 1 }
  }
];

export const SCENARIO_BY_ID = new Map(SCENARIOS.map((s) => [s.id, s]));

/** The rate at time `t` seconds into the run, rising or falling in a line within each stage. */
export function rateAt(stages: Stage[], t: number): number {
  let start = 0;
  let from = 0;
  for (const s of stages) {
    if (t < start + s.seconds) {
      const f = s.seconds === 0 ? 1 : (t - start) / s.seconds;
      return from + (s.rate - from) * f;
    }
    start += s.seconds;
    from = s.rate;
  }
  return 0;
}

export const totalSeconds = (stages: Stage[]): number => stages.reduce((n, s) => n + s.seconds, 0);

/** Picks a step from the mix by weight; `r` is a number in [0, 1). */
export function pick(mix: Step[], r: number): Step {
  const total = mix.reduce((n, s) => n + s.weight, 0);
  let x = r * total;
  for (const s of mix) {
    if (x < s.weight) return s;
    x -= s.weight;
  }
  return mix[mix.length - 1] as Step;
}
