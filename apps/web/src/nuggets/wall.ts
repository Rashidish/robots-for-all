// The wall of fame's class boards on the phone (nuggets NG-e2a; NG-31, NG-35, NG-36, NG-38). A
// learner shows on a board only by a wall name from our word list (an adjective, an animal and a
// number 1–99), never by the nickname the class knows them by. The ids here are the same list as
// the database's (migration 0537, nugget_wall_words); the words are in content/i18n as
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

const ADJ = new Set<string>(WALL_ADJECTIVES);
const ANIMAL = new Set<string>(WALL_ANIMALS);

/** A whole wall name from the list, or null. */
export function wallNameOf(adjective: unknown, animal: unknown, number: unknown): WallName | null {
  if (typeof adjective !== 'string' || !ADJ.has(adjective)) return null;
  if (typeof animal !== 'string' || !ANIMAL.has(animal)) return null;
  if (typeof number !== 'number' || !Number.isInteger(number) || number < 1 || number > 99)
    return null;
  return { adjective, animal, number };
}

/** A wall name picked at random from the list (the learner can change it before saving). */
export function randomWallName(random: () => number = Math.random): WallName {
  const pick = <T>(list: readonly T[]): T =>
    list[Math.min(list.length - 1, Math.floor(random() * list.length))] as T;
  return {
    adjective: pick(WALL_ADJECTIVES),
    animal: pick(WALL_ANIMALS),
    number: 1 + Math.min(98, Math.floor(random() * 99))
  };
}

/** The words of a wall name in the page's language: "Swift Rhino 42". */
export function wallNameText(name: WallName, labels: Record<string, string>): string {
  const word = (key: string, id: string) => labels[key] ?? id;
  return `${word(`nuggets_wall_adjective_${name.adjective}`, name.adjective)} ${word(
    `nuggets_wall_animal_${name.animal}`,
    name.animal
  )} ${name.number}`;
}

export interface BoardRow {
  place: number | null;
  name: WallName | null;
  stars: number;
  me: boolean;
}

export interface Board {
  /** How many people the board may show (wall name, not hidden, a star). */
  takingPart: number;
  /** With fewer than 10 people, no ranks and no one else (NG-38). */
  ranked: boolean;
  /** The top 10 (others), in place order. */
  top: BoardRow[];
  /** Your own row, when you have stars. */
  mine: BoardRow | null;
}

/** The board from nuggets_class_board's rows (migration 0537). Broken rows are left out. */
export function boardOf(rows: unknown): Board {
  const list = Array.isArray(rows) ? (rows as Record<string, unknown>[]) : [];
  let takingPart = 0;
  const top: BoardRow[] = [];
  let mine: BoardRow | null = null;
  for (const r of list) {
    if (!r || typeof r !== 'object') continue;
    if (typeof r['taking_part'] === 'number') takingPart = Math.max(takingPart, r['taking_part']);
    const stars = r['stars'];
    if (typeof stars !== 'number' || stars < 1) continue;
    const place = typeof r['place'] === 'number' && r['place'] >= 1 ? r['place'] : null;
    const row: BoardRow = {
      place,
      name: wallNameOf(r['adjective'], r['animal'], r['number']),
      stars,
      me: r['me'] === true
    };
    if (row.me) mine = row;
    else if (row.name && place !== null) top.push(row);
  }
  top.sort((a, b) => (a.place ?? 0) - (b.place ?? 0));
  const ranked = takingPart >= 10;
  return {
    takingPart,
    ranked,
    top: ranked ? top.slice(0, 10) : [],
    mine: mine && !ranked ? { ...mine, place: null } : mine
  };
}

// --- Calls through /db/ on our own domain (ADR-0017), with the session given -----------------

async function call(
  doFetch: typeof fetch,
  token: string,
  path: string,
  body?: unknown
): Promise<unknown> {
  const res = await doFetch(`/db/rest/v1/${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      authorization: `Bearer ${token}`,
      accept: 'application/json',
      ...(body === undefined ? {} : { 'content-type': 'application/json' })
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
  if (!res.ok) throw new Error(String(res.status));
  const text = await res.text();
  return text ? (JSON.parse(text) as unknown) : null;
}

/** The learner's own wall name (null when none yet). */
export async function fetchWallName(
  doFetch: typeof fetch,
  token: string,
  learnerId: string
): Promise<WallName | null> {
  const rows = await call(
    doFetch,
    token,
    `learners?select=wall_adjective,wall_animal,wall_number&id=eq.${encodeURIComponent(learnerId)}`
  );
  const r = (Array.isArray(rows) ? rows[0] : null) as Record<string, unknown> | null;
  return r ? wallNameOf(r['wall_adjective'], r['wall_animal'], r['wall_number']) : null;
}

/** Saves a wall name from the list for the learner (set_nuggets_wall_name, migration 0537). */
export async function saveWallName(
  doFetch: typeof fetch,
  token: string,
  learnerId: string,
  name: WallName
): Promise<void> {
  await call(doFetch, token, 'rpc/set_nuggets_wall_name', {
    p_learner: learnerId,
    p_adjective: name.adjective,
    p_animal: name.animal,
    p_number: name.number
  });
}

/** The learner's classes whose board they may open (my_nuggets_boards, migration 0538). */
export async function fetchMyBoards(
  doFetch: typeof fetch,
  token: string
): Promise<{ id: string; name: string }[]> {
  const rows = await call(doFetch, token, 'rpc/my_nuggets_boards', {});
  return (Array.isArray(rows) ? (rows as Record<string, unknown>[]) : [])
    .filter((r) => typeof r['class_id'] === 'string' && typeof r['name'] === 'string')
    .map((r) => ({ id: r['class_id'] as string, name: r['name'] as string }));
}

/** A class's board (nuggets_class_board, migration 0537). */
export async function fetchBoard(
  doFetch: typeof fetch,
  token: string,
  classId: string
): Promise<Board> {
  return boardOf(await call(doFetch, token, 'rpc/nuggets_class_board', { p_class: classId }));
}

/** A teacher's or coach's choice of who sees the class's board (set_class_nuggets_board). */
export async function saveWhoSees(
  doFetch: typeof fetch,
  token: string,
  classId: string,
  who: 'staff' | 'class'
): Promise<void> {
  await call(doFetch, token, 'rpc/set_class_nuggets_board', { p_class: classId, p_who: who });
}
