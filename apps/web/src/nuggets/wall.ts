// The wall of fame's class boards on screen (nuggets NG-e2b; NG-31, NG-35 to NG-38). The server
// (migrations 0551, 0552) keeps the stars, the wall names and who sees a board, and works out the
// board; this file holds the word list the picker offers (the same ids as nugget_wall_words) and
// turns the server's rows into what a board shows.

/** The adjectives of a wall name, as ids; the words are nuggets_wall_adjective_<id>. */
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

/** The animals of a wall name, as ids; the words are nuggets_wall_animal_<id>. */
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

/** A wall name from the server's three fields, or null when there is none (or it is odd). */
export function readWallName(raw: unknown): WallName | null {
  const r = raw as { adjective?: unknown; animal?: unknown; number?: unknown } | null;
  if (!r || typeof r !== 'object') return null;
  const { adjective, animal, number } = r;
  if (
    typeof adjective !== 'string' ||
    typeof animal !== 'string' ||
    typeof number !== 'number' ||
    !(WALL_ADJECTIVES as readonly string[]).includes(adjective) ||
    !(WALL_ANIMALS as readonly string[]).includes(animal) ||
    !Number.isInteger(number) ||
    number < 1 ||
    number > 99
  )
    return null;
  return { adjective, animal, number };
}

/** A wall name in words, e.g. "Swift Rhino 42"; `word` finds the word for a key. */
export function wallNameText(name: WallName, word: (key: string) => string): string {
  return `${word(`nuggets_wall_adjective_${name.adjective}`)} ${word(`nuggets_wall_animal_${name.animal}`)} ${name.number}`;
}

/** A random wall name, to start the picker from (the learner can change every part). */
export function randomWallName(random: () => number = Math.random): WallName {
  const pick = <T>(list: readonly T[]): T =>
    list[Math.min(list.length - 1, Math.floor(random() * list.length))] as T;
  return {
    adjective: pick(WALL_ADJECTIVES),
    animal: pick(WALL_ANIMALS),
    number: 1 + Math.min(98, Math.floor(random() * 99))
  };
}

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

export interface BoardLine {
  place: number | null;
  name: WallName | null;
  stars: number;
  me: boolean;
}

export interface Board {
  /** How many people the board counts (wall name, a star, not hidden by a parent). */
  takingPart: number;
  /** Fewer than 10: no ranks and no one else's name, only "taking part" (NG-38). */
  small: boolean;
  /** The top 10 (others), in order; empty on a small board. */
  top: BoardLine[];
  /** Your own line, when you have a star; on a small board it has no place. */
  mine: BoardLine | null;
}

/** The board from nuggets_class_board's rows; anything odd is left out. */
export function readBoard(raw: unknown): Board {
  const rows = Array.isArray(raw) ? (raw as BoardRow[]) : [];
  const takingPart = rows.reduce(
    (n, r) => (typeof r?.taking_part === 'number' ? Math.max(n, r.taking_part) : n),
    0
  );
  const small = takingPart < 10;
  const line = (r: BoardRow): BoardLine => ({
    place: small || typeof r.place !== 'number' ? null : r.place,
    name: readWallName(r),
    stars: typeof r.stars === 'number' ? r.stars : 0,
    me: r.me === true
  });
  const top = small
    ? []
    : rows
        .filter((r) => r && r.me !== true && typeof r.place === 'number' && r.place <= 10)
        .map(line)
        .filter((l) => l.name !== null)
        .sort((a, b) => (a.place ?? 0) - (b.place ?? 0));
  const own = rows.find((r) => r && r.me === true && typeof r.stars === 'number');
  return { takingPart, small, top, mine: own ? line(own) : null };
}

/**
 * The lines to show: the top 10 with your own line in its place when you are in it, and your own
 * line after them when you are further down (never the people between, NG-35).
 */
export function boardLines(board: Board): { lines: BoardLine[]; after: BoardLine | null } {
  const mine = board.mine;
  if (board.small || !mine || mine.place === null || mine.place > 10)
    return { lines: board.top, after: mine };
  const lines = [...board.top, mine].sort(
    (a, b) => (a.place ?? 0) - (b.place ?? 0) || Number(b.me) - Number(a.me)
  );
  return { lines, after: null };
}
