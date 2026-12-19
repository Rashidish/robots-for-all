// Learn your way (docs/specs/learn-your-way.md LW-1, LW-2, LW-4): two ways into the same lessons,
// For School (by grade, with CAPS) and For You (by level, time and cost, no grades). The choice
// is kept on this phone; nothing is sent anywhere (the profile setting comes with LW-a3).
import { LEVELS, lessonLevel, type Level, type LevelFacts } from './levels';

export const WAYS = ['school', 'you'] as const;
export type Way = (typeof WAYS)[number];
export const WAY_KEY = 'rfa-lesson-way-v1';

type Store = Pick<Storage, 'getItem' | 'setItem'>;

const isWay = (v: unknown): v is Way => (WAYS as readonly unknown[]).includes(v);

/** The way chosen on this phone, or null before the first choice. */
export function loadWay(store: Store | null): Way | null {
  try {
    const v = store?.getItem(WAY_KEY);
    return isWay(v) ? v : null;
  } catch {
    return null;
  }
}

/** Keeps the choice on this phone (private browsing: it works for this visit only). */
export function saveWay(store: Store | null, way: Way): void {
  try {
    store?.setItem(WAY_KEY, way);
  } catch {
    // Nothing to do: the page still switches.
  }
}

/** For You's arrangement (LW-4): the lessons by level, in level order, leaving out empty levels. */
export function byLevel<T extends LevelFacts>(
  lessons: readonly T[]
): { level: Level; lessons: T[] }[] {
  return LEVELS.map((level) => ({
    level,
    lessons: lessons.filter((l) => lessonLevel(l) === level)
  })).filter((g) => g.lessons.length > 0);
}
