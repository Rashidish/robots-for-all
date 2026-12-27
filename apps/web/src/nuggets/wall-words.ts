// Wall names (docs/specs/nuggets.md NG-36): an adjective, an animal and a number 1–99 from our own
// word list, e.g. Swift Rhino 42, so a name on a board can't be a real name, a school, a place or a
// phone number. The same ids, in the same order, as nugget_wall_words in migration 0529 (a test
// checks); the words come from content/i18n as nuggets_wall_adjective_<id> and
// nuggets_wall_animal_<id>, so each language says them its own way. The page hands the words to
// the phone (wallWordsFor), so no message bundle is loaded there.

export const WALL_ADJECTIVES = [
  'swift',
  'brave',
  'clever',
  'bright',
  'happy',
  'mighty',
  'quiet',
  'lucky',
  'busy',
  'gentle',
  'bold',
  'sunny'
] as const;

export const WALL_ANIMALS = [
  'rhino',
  'oxpecker',
  'lion',
  'zebra',
  'giraffe',
  'eagle',
  'meerkat',
  'elephant',
  'leopard',
  'kudu',
  'penguin',
  'tortoise'
] as const;

export type WallAdjective = (typeof WALL_ADJECTIVES)[number];
export type WallAnimal = (typeof WALL_ANIMALS)[number];

export interface WallName {
  adjective: WallAdjective;
  animal: WallAnimal;
  number: number;
}

/** The words for wall names in the page's language, handed to the phone by the page. */
export interface WallWords {
  adjectives: Record<string, string>;
  animals: Record<string, string>;
  /** The name's pattern, e.g. "{adjective} {animal} {number}". */
  pattern: string;
}

/** Builds the words from the page's messages (a message function per key). */
export function wallWordsFor(words: Record<string, (() => string) | undefined>, pattern: string) {
  const say = (key: string, fallback: string) => words[key]?.() ?? fallback;
  return {
    adjectives: Object.fromEntries(
      WALL_ADJECTIVES.map((id) => [id, say(`nuggets_wall_adjective_${id}`, id)])
    ),
    animals: Object.fromEntries(
      WALL_ANIMALS.map((id) => [id, say(`nuggets_wall_animal_${id}`, id)])
    ),
    pattern
  } satisfies WallWords;
}

/** A wall name as words, e.g. Swift Rhino 42. */
export function wallNameText(n: WallName, words: WallWords): string {
  return words.pattern
    .replace('{adjective}', words.adjectives[n.adjective] ?? n.adjective)
    .replace('{animal}', words.animals[n.animal] ?? n.animal)
    .replace('{number}', String(n.number));
}

/** A wall name from the server, or null when it isn't one from our list. */
export function readWallName(v: unknown): WallName | null {
  const n = v as Partial<Record<keyof WallName, unknown>> | null;
  if (typeof n !== 'object' || n === null) return null;
  const adjective = WALL_ADJECTIVES.find((a) => a === n.adjective);
  const animal = WALL_ANIMALS.find((a) => a === n.animal);
  const number = n.number;
  if (!adjective || !animal || typeof number !== 'number') return null;
  if (!Number.isInteger(number) || number < 1 || number > 99) return null;
  return { adjective, animal, number };
}

/** A random wall name, for the "Pick for me" button. */
export function randomWallName(random: () => number = Math.random): WallName {
  const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)] as T;
  return {
    adjective: pick(WALL_ADJECTIVES),
    animal: pick(WALL_ANIMALS),
    number: 1 + Math.floor(random() * 99)
  };
}
