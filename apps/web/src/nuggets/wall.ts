// Wall names for the wall of fame (nuggets NG-36, migration 0540): an adjective, an animal and a
// number 1–99 from our own word list, e.g. "Swift Rhino 42", so a name on a board can't be a real
// name, a school, a place or a phone number. The words are ids, the same list as the database's
// nugget_wall_words (a test keeps them equal); their words are in content/i18n as
// nuggets_wall_adjective_<id> and nuggets_wall_animal_<id>.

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

export interface WallName {
  adjective: string;
  animal: string;
  number: number;
}

/** A wall name from the word list, or null for anything else. */
export function wallName(v: {
  adjective?: unknown;
  animal?: unknown;
  number?: unknown;
}): WallName | null {
  const { adjective, animal, number } = v;
  if (typeof adjective !== 'string' || !(WALL_ADJECTIVES as readonly string[]).includes(adjective))
    return null;
  if (typeof animal !== 'string' || !(WALL_ANIMALS as readonly string[]).includes(animal))
    return null;
  if (typeof number !== 'number' || !Number.isInteger(number) || number < 1 || number > 99)
    return null;
  return { adjective, animal, number };
}

/** The name in words, in the page's language: "Swift Rhino 42". */
export const wallNameText = (n: WallName, t: (key: string) => string): string =>
  `${t(`nuggets_wall_adjective_${n.adjective}`)} ${t(`nuggets_wall_animal_${n.animal}`)} ${n.number}`;

/** A name to start from, so picking one is a tap: random words and number. */
export function randomWallName(rand: () => number = Math.random): WallName {
  const pick = <T>(list: readonly T[]): T =>
    list[Math.floor(rand() * list.length) % list.length] as T;
  return {
    adjective: pick(WALL_ADJECTIVES),
    animal: pick(WALL_ANIMALS),
    number: 1 + (Math.floor(rand() * 99) % 99)
  };
}
