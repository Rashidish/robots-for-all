// The wall of fame's class and club boards on screen (docs/specs/nuggets.md NG-31, NG-35 to
// NG-38; NG-e2b). The database keeps the boards (migration 0556); this reads them for the class
// console, the parent's page and the learner's /nuggets/wall/ page.
//   * Wall names (NG-36): an adjective, an animal and a number 1–99, picked from our word list,
//     never typed, so a wall name can't be a real name, a school, a place or a phone number. The
//     ids are the database's (nugget_wall_words, migration 0556; a test keeps the two the same);
//     the words are in content/i18n as nuggets_wall_adjective_<id> and nuggets_wall_animal_<id>.
//   * A board (NG-35, NG-38): the top 10 and your own row, or, with fewer than 10 people, only how
//     many take part (no ranks, no one else).
//   * Ways and time views (NG-32, NG-33; NG-e3a, migration 0565): most stars (all time, this week,
//     this term), shortest solutions (all time) and most improved this term, one choice at a time
//     (nuggets_class_board_by).
//   * Fastest this week (NG-16, NG-32; NG-e3b1, migration 0569): the smallest times this week on
//     this week's Nugget, worked out on the phone from the build's list (replay.ts), so the page
//     asks the server for that Nugget only (nuggets_class_fastest).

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

const isAdjective = (v: unknown): v is WallAdjective =>
  typeof v === 'string' && (WALL_ADJECTIVES as readonly string[]).includes(v);
const isAnimal = (v: unknown): v is WallAnimal =>
  typeof v === 'string' && (WALL_ANIMALS as readonly string[]).includes(v);
const isNumber = (v: unknown): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 99;

/** A wall name from the database's three columns, or null when there is none (or it's odd). */
export function readWallName(
  adjective: unknown,
  animal: unknown,
  number: unknown
): WallName | null {
  return isAdjective(adjective) && isAnimal(animal) && isNumber(number)
    ? { adjective, animal, number }
    : null;
}

/** A wall name in words, e.g. "Swift Rhino 42", from the page's labels. */
export function wallNameWords(name: WallName, t: (key: string) => string): string {
  return `${t(`nuggets_wall_adjective_${name.adjective}`)} ${t(
    `nuggets_wall_animal_${name.animal}`
  )} ${name.number}`;
}

/** A wall name picked at random from the list, for the "Pick for me" button. */
export function randomWallName(random: () => number = Math.random): WallName {
  const pick = <T>(list: readonly T[]): T =>
    list[Math.min(list.length - 1, Math.floor(random() * list.length))] as T;
  return {
    adjective: pick(WALL_ADJECTIVES),
    animal: pick(WALL_ANIMALS),
    number: 1 + Math.min(98, Math.floor(random() * 99))
  };
}

/** One row of nuggets_class_board_by (migration 0565; `stars` from nuggets_class_board, 0556). */
export interface BoardRow {
  place: number | null;
  adjective: string | null;
  animal: string | null;
  number: number | null;
  score?: number | null;
  stars?: number | null;
  /** The best time this week, in milliseconds (nuggets_class_fastest). */
  ms?: number | null;
  me: boolean;
  taking_part: number;
}

export interface BoardEntry {
  /** Null on your own row when the board is small or your parent hid you from others. */
  place: number | null;
  name: WallName | null;
  /**
   * Stars, Nuggets solved with the smallest program, stars gained, or the best time in
   * milliseconds, by the board's way.
   */
  score: number;
  me: boolean;
}

/** How a board ranks (NG-33). */
export type BoardWay = 'stars' | 'shortest' | 'improved' | 'fastest';
/** Since when (NG-32): all time, since Monday (the weekly Nugget's turn) or this term. */
export type BoardTime = 'all' | 'week' | 'term';

export interface BoardChoice {
  id: string;
  way: BoardWay;
  time: BoardTime;
}

/**
 * The boards a page offers, the first by default. Shortest solutions are all time only (a
 * program's size has no date); most improved is this term's (NG-33).
 */
export const BOARD_CHOICES: readonly BoardChoice[] = [
  { id: 'stars-all', way: 'stars', time: 'all' },
  { id: 'stars-week', way: 'stars', time: 'week' },
  { id: 'stars-term', way: 'stars', time: 'term' },
  { id: 'shortest-all', way: 'shortest', time: 'all' },
  { id: 'improved-term', way: 'improved', time: 'term' }
];

/** Fastest this week on this week's Nugget (NG-e3b1): offered where the page knows the Nugget. */
export const FASTEST_CHOICE: BoardChoice = { id: 'fastest-week', way: 'fastest', time: 'week' };

/** The boards a page offers: with this week's Nugget known, Fastest this week too. */
export const boardChoices = (weekly: string | null): readonly BoardChoice[] =>
  weekly ? [...BOARD_CHOICES, FASTEST_CHOICE] : BOARD_CHOICES;

export const boardChoice = (
  id: unknown,
  choices: readonly BoardChoice[] = BOARD_CHOICES
): BoardChoice => choices.find((c) => c.id === id) ?? (choices[0] as BoardChoice);

/** Why a board couldn't load, from the database's words. */
export function boardProblem(error: unknown): 'off' | 'no-term' | 'error' {
  const text = String((error as Error)?.message ?? error);
  if (/switched off/.test(text)) return 'off';
  if (/no term dates/.test(text)) return 'no-term';
  return 'error';
}

export interface BoardView {
  /** How many are on the board (wall name, not hidden, at least one star). */
  takingPart: number;
  /** Fewer than 10: no ranks and no one else's row (NG-38). */
  small: boolean;
  /** The top 10 (others), by place. Empty on a small board. */
  top: BoardEntry[];
  /** Your own row, when you are a learner of the class with a star. */
  mine: BoardEntry | null;
}

/** The board's rows as the page shows them; rows that don't fit the rules are left out. */
export function readBoard(raw: unknown): BoardView {
  const rows = Array.isArray(raw) ? (raw as BoardRow[]) : [];
  const takingPart = rows.reduce(
    (n, r) => (typeof r?.taking_part === 'number' ? Math.max(n, r.taking_part) : n),
    0
  );
  const small = takingPart < 10;
  const entry = (r: BoardRow): BoardEntry => ({
    place: small ? null : typeof r.place === 'number' ? r.place : null,
    name: readWallName(r.adjective, r.animal, r.number),
    score:
      typeof r.score === 'number'
        ? r.score
        : typeof r.stars === 'number'
          ? r.stars
          : typeof r.ms === 'number'
            ? r.ms
            : 0,
    me: r.me === true
  });
  const top = small
    ? []
    : rows
        .filter((r) => r && r.me !== true && typeof r.place === 'number' && r.place <= 10)
        .map(entry)
        .filter((e) => e.name !== null)
        .sort((a, b) => (a.place ?? 0) - (b.place ?? 0))
        .slice(0, 10);
  const own = rows.find((r) => r && r.me === true);
  return { takingPart, small, top, mine: own ? entry(own) : null };
}

/** Who sees a class board: its staff only (the default) or the whole class (NG-31). */
export type BoardWho = 'staff' | 'class';
export const isBoardWho = (v: unknown): v is BoardWho => v === 'staff' || v === 'class';

/** One row of my_nuggets_boards (migration 0564). */
export interface MyBoard {
  class_id: string;
  class_name: string;
}

export function readMyBoards(raw: unknown): MyBoard[] {
  return (Array.isArray(raw) ? raw : []).filter(
    (r): r is MyBoard =>
      typeof r === 'object' &&
      r !== null &&
      typeof (r as MyBoard).class_id === 'string' &&
      typeof (r as MyBoard).class_name === 'string'
  );
}
