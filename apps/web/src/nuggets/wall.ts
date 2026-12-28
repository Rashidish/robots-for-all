// The wall of fame on the phone (nuggets NG-e2b; NG-31, NG-35 to NG-38; migrations 0556, 0557).
// Wall names come from the same word list as the database (nugget_wall_words): an adjective, an
// animal and a number 1–99, so a name on a board can't be a real name, a school, a place or a
// phone number (NG-36). The words are ids; their words are nuggets_wall_adjective_<id> and
// nuggets_wall_animal_<id> in content/i18n. What a board shows is the server's (top 10 and your
// own row; under 10 people, only how many take part).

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

/** Fewer than this many people on a board: no ranks, only "taking part" (NG-38). */
export const SMALL_BOARD = 10;

export interface WallName {
  adjective: string;
  animal: string;
  number: number;
}

type Words = (key: string) => string;

const isAdjective = (v: unknown): v is string =>
  typeof v === 'string' && (WALL_ADJECTIVES as readonly string[]).includes(v);
const isAnimal = (v: unknown): v is string =>
  typeof v === 'string' && (WALL_ANIMALS as readonly string[]).includes(v);
const isNumber = (v: unknown): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 99;

/** A whole wall name from the list, or null (anything else is not a wall name). */
export function readWallName(raw: unknown): WallName | null {
  const r = raw as { adjective?: unknown; animal?: unknown; number?: unknown } | null;
  if (!r || !isAdjective(r.adjective) || !isAnimal(r.animal) || !isNumber(r.number)) return null;
  return { adjective: r.adjective, animal: r.animal, number: r.number };
}

/** The name in words, e.g. "Swift Rhino 42". */
export const wallNameWords = (n: WallName, t: Words): string =>
  `${t(`nuggets_wall_adjective_${n.adjective}`)} ${t(`nuggets_wall_animal_${n.animal}`)} ${n.number}`;

/** A wall name picked at random from the list (the picker's "Pick one for me"). */
export function randomWallName(rand: () => number = Math.random): WallName {
  const pick = <T>(list: readonly T[]): T =>
    list[Math.min(list.length - 1, Math.floor(rand() * list.length))] as T;
  return {
    adjective: pick(WALL_ADJECTIVES),
    animal: pick(WALL_ANIMALS),
    number: 1 + Math.min(98, Math.floor(rand() * 99))
  };
}

/** A class board the learner may see (my_nuggets_wall). */
export interface WallBoard {
  class: string;
  name: string;
}

/** The learner's own wall (my_nuggets_wall); null when Nuggets are off for them. */
export function readMyWall(raw: unknown): { name: WallName | null; boards: WallBoard[] } | null {
  if (!raw || typeof raw !== 'object') return null;
  const boards = (raw as { boards?: unknown }).boards;
  return {
    name: readWallName(raw),
    boards: Array.isArray(boards)
      ? boards.filter(
          (b): b is WallBoard =>
            typeof b === 'object' &&
            b !== null &&
            typeof (b as WallBoard).class === 'string' &&
            typeof (b as WallBoard).name === 'string'
        )
      : []
  };
}

/** A parent's child on the wall (my_children_nuggets_wall). */
export interface WallChild {
  learner: string;
  nickname: string;
  name: WallName | null;
  hidden: boolean;
}

export function readChildrenWall(raw: unknown): WallChild[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (c): c is Record<string, unknown> =>
        typeof c === 'object' &&
        c !== null &&
        typeof (c as { learner?: unknown }).learner === 'string' &&
        typeof (c as { nickname?: unknown }).nickname === 'string'
    )
    .map((c) => ({
      learner: c['learner'] as string,
      nickname: c['nickname'] as string,
      name: readWallName(c),
      hidden: c['hidden'] === true
    }));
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

export type BoardView =
  /** Under 10 people (NG-38): only how many take part, and your own stars if you have any. */
  | { small: true; takingPart: number; mine: BoardLine | null }
  /** The top 10 and your own row, in place order (NG-35); `mine` is set when you're below them. */
  | { small: false; takingPart: number; lines: BoardLine[]; mine: BoardLine | null };

/** What a board shows, from the server's rows. */
export function boardView(rows: readonly BoardRow[]): BoardView {
  const takingPart = rows.reduce((n, r) => Math.max(n, r.taking_part ?? 0), 0);
  const line = (r: BoardRow): BoardLine => ({
    place: r.place,
    name: readWallName(r),
    stars: r.stars ?? 0,
    me: r.me
  });
  const meRow = rows.find((r) => r.me && r.stars !== null);
  if (takingPart < SMALL_BOARD) {
    return { small: true, takingPart, mine: meRow ? line(meRow) : null };
  }
  const lines = rows
    .filter((r) => r.stars !== null && r.place !== null && r.place <= 10)
    .map(line)
    .sort((a, b) => (a.place ?? 0) - (b.place ?? 0) || Number(b.me) - Number(a.me));
  const mine = meRow && (meRow.place === null || meRow.place > 10) ? line(meRow) : null;
  return { small: false, takingPart, lines, mine };
}

/** A signed-in learner's call through /db/ with their own session. */
export async function learnerRpc(
  token: string,
  fn: string,
  args: Record<string, unknown>,
  doFetch: typeof fetch
): Promise<unknown> {
  const res = await doFetch(`/db/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(args)
  });
  if (!res.ok) throw new Error(String(res.status));
  const text = await res.text();
  return text ? (JSON.parse(text) as unknown) : null;
}
