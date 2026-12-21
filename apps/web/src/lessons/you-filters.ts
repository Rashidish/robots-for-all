// For You's filters (learn your way LW-12, LW-13): interest, time, what you have and cost. Interests
// are lesson data (`interests` in front matter, from this checked list); the time band comes from
// `duration_minutes`; what you need from `hardware` and whether the lesson opens a program; cost
// from the lesson's catalogue total with stand-ins. Browser-safe: no content imports.

export const INTERESTS = [
  'animals',
  'games',
  'music',
  'home',
  'transport',
  'space',
  'nature'
] as const;
export type Interest = (typeof INTERESTS)[number];

export const TIMES = ['short', 'lesson', 'weekend'] as const;
export type TimeBand = (typeof TIMES)[number];

/** What you have, from the least to the most: each includes everything before it. */
export const KITS = ['cardboard', 'phone', 'microbit', 'motor'] as const;
export type Kit = (typeof KITS)[number];

export const COSTS = ['free', 'under50', 'under200'] as const;
export type CostBand = (typeof COSTS)[number];

/** 15 minutes or less; one lesson (up to an hour); longer is a weekend project. */
export function timeBand(minutes: number): TimeBand {
  return minutes <= 15 ? 'short' : minutes <= 60 ? 'lesson' : 'weekend';
}

/** The least a lesson needs: a motor board, a micro:bit, a phone for its program, or cardboard. */
export function kitNeeded(lesson: {
  hardware: string;
  starter_program?: string | null | undefined;
  world?: string | null | undefined;
}): Kit {
  if (lesson.hardware === 'microbit-motor') return 'motor';
  if (lesson.hardware === 'microbit') return 'microbit';
  return lesson.starter_program || lesson.world ? 'phone' : 'cardboard';
}

/** The cost bands a lesson fits: its total in rand (the high end, with stand-ins). */
export function costBands(totalZar: number): CostBand[] {
  return COSTS.filter((c) =>
    c === 'free' ? totalZar === 0 : c === 'under50' ? totalZar < 50 : totalZar < 200
  );
}

export interface YouFacts {
  interests: readonly string[];
  time: TimeBand;
  kit: Kit;
  costs: readonly CostBand[];
}

export interface YouFilters {
  interest: Interest | '';
  time: TimeBand | '';
  kit: Kit | '';
  cost: CostBand | '';
}

export const NO_FILTERS: YouFilters = { interest: '', time: '', kit: '', cost: '' };

/** Whether a lesson shows under the chosen filters; they combine (LW-12). */
export function youMatches(f: YouFacts, filters: YouFilters): boolean {
  if (filters.interest && !f.interests.includes(filters.interest)) return false;
  // Time: a short lesson also fits *one lesson*; a weekend has room for everything.
  if (filters.time && TIMES.indexOf(f.time) > TIMES.indexOf(filters.time)) return false;
  if (filters.kit && KITS.indexOf(f.kit) > KITS.indexOf(filters.kit)) return false;
  if (filters.cost && !f.costs.includes(filters.cost)) return false;
  return true;
}

export const KIT_KEY = 'rfa-you-kit-v1';
type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** The kit chosen on this phone (LW-12: remembered), or '' when none. */
export function loadKit(store: Store | null): Kit | '' {
  try {
    const v = store?.getItem(KIT_KEY);
    return (KITS as readonly (string | null | undefined)[]).includes(v) ? (v as Kit) : '';
  } catch {
    return '';
  }
}

export function saveKit(store: Store | null, kit: Kit | ''): void {
  try {
    store?.setItem(KIT_KEY, kit);
  } catch {
    // Private browsing: the filter still works for this visit.
  }
}
