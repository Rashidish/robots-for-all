// Where should I start? (learn your way LW-10): three picture questions (age band, built or coded
// before, what you have) suggest a level and a first lesson. Only the suggested level and the kit
// are kept (on the profile when signed in, else this phone); the age band and the other answer are
// never stored (spec §10). Browser-safe: no content imports.
import type { Level } from './levels';
import { KITS, type Kit } from './you-filters';
import { LEVELS } from './levels';

export const AGES = ['five', 'nine', 'thirteen', 'adult'] as const; // 5–8, 9–12, 13–17, 18+
export type AgeBand = (typeof AGES)[number];
export const BUILT = ['never', 'little', 'yes'] as const;
export type Built = (typeof BUILT)[number];

/** The level the answers suggest; Entrepreneur is only ever chosen by hand. */
export function suggestLevel(age: AgeBand, built: Built, kit: Kit): Level {
  if (age === 'five' || built === 'never') return 'explorer';
  if (built === 'little') return 'builder';
  // Built or coded before: what you have decides how far in you can start.
  if (kit === 'cardboard' || kit === 'phone') return 'builder';
  return kit === 'motor' && age !== 'nine' ? 'innovator' : 'maker';
}

export interface StartLesson {
  id: string;
  level: Level;
  kit: Kit;
}

/**
 * The first lesson to try: the first at the suggested level that needs no more than you have,
 * else the nearest level below that has one (For You's order, so the list's first fits).
 */
export function firstLesson<T extends StartLesson>(
  lessons: readonly T[],
  level: Level,
  kit: Kit
): T | null {
  const fits = (l: T) => KITS.indexOf(l.kit) <= KITS.indexOf(kit);
  for (let i = LEVELS.indexOf(level); i >= 0; i--) {
    const found = lessons.find((l) => l.level === LEVELS[i] && fits(l));
    if (found) return found;
  }
  return null;
}

export const START_KEY = 'rfa-you-start-v1';
type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** The level suggested on this phone, or null. */
export function loadStart(store: Store | null): Level | null {
  try {
    const v = store?.getItem(START_KEY);
    return (LEVELS as readonly (string | null | undefined)[]).includes(v) ? (v as Level) : null;
  } catch {
    return null;
  }
}

export function saveStart(store: Store | null, level: Level): void {
  try {
    store?.setItem(START_KEY, level);
  } catch {
    // Private browsing: the suggestion shows for this visit only.
  }
}
