// The wall of fame's class and club boards on screen (nuggets NG-31, NG-35 to NG-38; NG-e2a).
// The rules live in the database (migration 0540): who sees a board, the top 10 and your place,
// no ranks under 10 people, the parent's switch. This file holds the word list wall names are
// made from (the same ids as nugget_wall_words, checked by wall.test.ts) and reads the board's
// rows into what the panel shows. The words themselves are in content/i18n
// (nuggets_wall_adjective_<id>, nuggets_wall_animal_<id>), so a name reads in the page's language.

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

/** Who sees a class's board (NG-31): its teachers and coaches, or the whole class too. */
export type BoardWho = 'staff' | 'class';

/** One row of nuggets_class_board. */
export interface BoardRow {
  place: number | null;
  adjective: string | null;
  animal: string | null;
  number: number | null;
  stars: number | null;
  me: boolean;
  taking_part: number;
}

export interface BoardEntry {
  /** null on a small board, which shows no ranks (NG-38). */
  place: number | null;
  name: string;
  stars: number;
  me: boolean;
}

export interface Board {
  takingPart: number;
  /** Fewer than 10 people: no ranks and no one else's row (NG-38). */
  small: boolean;
  entries: BoardEntry[];
}

type Words = (key: string) => string;

const isWord = (list: readonly string[], w: unknown): w is string =>
  typeof w === 'string' && list.includes(w);

/** A wall name in words, e.g. "Swift Rhino 42"; null when it isn't from the word list. */
export function wallName(
  t: Words,
  adjective: unknown,
  animal: unknown,
  number: unknown
): string | null {
  if (!isWord(WALL_ADJECTIVES, adjective) || !isWord(WALL_ANIMALS, animal)) return null;
  if (typeof number !== 'number' || !Number.isInteger(number) || number < 1 || number > 99)
    return null;
  return `${t(`nuggets_wall_adjective_${adjective}`)} ${t(`nuggets_wall_animal_${animal}`)} ${number}`;
}

/**
 * The board from nuggets_class_board's rows: ranked rows first, your own row last; a row without
 * a wall name (your own, before you pick one) is "you". Anything odd is left out.
 */
export function readBoard(rows: readonly BoardRow[], t: Words): Board {
  const takingPart = rows.reduce((n, r) => Math.max(n, Number(r.taking_part) || 0), 0);
  const small = takingPart < 10;
  const entries: BoardEntry[] = [];
  for (const r of rows) {
    if (typeof r.stars !== 'number' || r.stars < 1) continue;
    const name = wallName(t, r.adjective, r.animal, r.number);
    if (!name && !r.me) continue;
    entries.push({
      place: small || typeof r.place !== 'number' ? null : r.place,
      name: name ?? t('nuggets_wall_you'),
      stars: r.stars,
      me: r.me === true
    });
  }
  entries.sort((a, b) => Number(a.me) - Number(b.me) || (a.place ?? 0) - (b.place ?? 0));
  return { takingPart, small, entries };
}
