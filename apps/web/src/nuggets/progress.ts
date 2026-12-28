// A Nugget's result on this phone (NG-2, NG-3): kept in local storage, so it works offline. The
// editor records each run; the Nugget page and the list read the stars. These stars are the
// phone's, whoever plays; a signed-in learner's own tries are also counted apart and sent to
// their account for the teacher's "Where my class is stuck" view (sync.ts, NG-d1).
//
// Three goals, the same for children and adults (NG-3): it works (every check passed on the
// Nugget's own world), it's short (it works in no more than the Nugget's blocks or Python lines)
// and it works on every map (the goal reached on the Nugget's world and each of its other maps).
// Children see them as 1–3 stars, adults as done ticks. Nothing here ever stops anyone opening
// another Nugget (NG-5): there is no "locked".

export const NUGGETS_KEY = 'rfa-nuggets';

export interface NuggetResult {
  /** Runs recorded. */
  tries: number;
  works: boolean;
  short: boolean;
  /** Worlds whose goal this program has reached (the Nugget's own and its other maps). */
  maps: string[];
  /** The fewest blocks (or lines) of a program that worked on the Nugget's world. */
  best: number | null;
}

export const EMPTY: NuggetResult = { tries: 0, works: false, short: false, maps: [], best: null };

/** One run in the editor: the world it ran in, whether every check passed and the program's size. */
export interface NuggetRun {
  world: string;
  /** Every one of the Nugget's checks ticked in this run (the goal for another map). */
  works: boolean;
  size: number;
}

export interface NuggetGoals {
  world: string;
  maps: readonly string[];
  short: number;
}

/** The result after one more run: goals once reached stay reached. */
export function addRun(prev: NuggetResult, run: NuggetRun, goals: NuggetGoals): NuggetResult {
  const own = run.world === goals.world;
  const known = own || goals.maps.includes(run.world);
  const works = prev.works || (own && run.works);
  const best =
    own && run.works ? (prev.best === null ? run.size : Math.min(prev.best, run.size)) : prev.best;
  return {
    tries: prev.tries + 1,
    works,
    short: prev.short || (own && run.works && run.size <= goals.short),
    maps:
      known && run.works && !prev.maps.includes(run.world) ? [...prev.maps, run.world] : prev.maps,
    best
  };
}

/** The three goals reached, in order: works, short, every map. */
export function goalsReached(r: NuggetResult, goals: Pick<NuggetGoals, 'world' | 'maps'>) {
  return {
    works: r.works,
    short: r.short,
    everyMap: [goals.world, ...goals.maps].every((w) => r.maps.includes(w))
  };
}

/** Stars (0–3): one for each goal reached. */
export function starsOf(r: NuggetResult, goals: Pick<NuggetGoals, 'world' | 'maps'>): number {
  const g = goalsReached(r, goals);
  return Number(g.works) + Number(g.short) + Number(g.everyMap);
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;

function isResult(v: unknown): v is NuggetResult {
  const r = v as Partial<NuggetResult> | null;
  return (
    typeof r === 'object' &&
    r !== null &&
    typeof r.tries === 'number' &&
    typeof r.works === 'boolean' &&
    typeof r.short === 'boolean' &&
    Array.isArray(r.maps) &&
    r.maps.every((m) => typeof m === 'string') &&
    (r.best === null || typeof r.best === 'number')
  );
}

/** Every Nugget result kept on this phone; anything broken is left out. */
export function readResults(storage: Store | null): Record<string, NuggetResult> {
  try {
    const raw = storage?.getItem(NUGGETS_KEY);
    const all = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    return Object.fromEntries(Object.entries(all).filter(([, r]) => isResult(r))) as Record<
      string,
      NuggetResult
    >;
  } catch {
    return {};
  }
}

/** Records a run and returns the Nugget's new result (kept on the phone where storage allows). */
export function recordRun(
  storage: Store | null,
  id: string,
  run: NuggetRun,
  goals: NuggetGoals
): NuggetResult {
  const all = readResults(storage);
  const next = addRun(all[id] ?? EMPTY, run, goals);
  try {
    storage?.setItem(NUGGETS_KEY, JSON.stringify({ ...all, [id]: next }));
  } catch {
    // Storage full or blocked: the stars still show for this visit.
  }
  return next;
}

/** A program's size for the short star: its blocks, or its lines of typed Python. */
export function pythonLines(text: string): number {
  return text.split('\n').filter((l) => l.trim() !== '' && !l.trim().startsWith('#')).length;
}

/** A program's size for the short star: every block in it, the two start blocks included. */
export function blockCount(node: unknown): number {
  if (Array.isArray(node)) return node.reduce<number>((n, x) => n + blockCount(x), 0);
  if (typeof node !== 'object' || node === null) return 0;
  const self = typeof (node as { type?: unknown }).type === 'string' ? 1 : 0;
  return self + Object.values(node).reduce<number>((n, x) => n + blockCount(x), 0);
}

/** What the editor needs to know about the Nugget it opened (from the link, NG-a). */
export interface NuggetLink extends NuggetGoals {
  id: string;
  /** Stars for children's bands, done ticks for adults' and teachers' (NG-3). */
  ticks: boolean;
  /** The maze shown is written into the program's MAZE line before each run (NG-14). */
  givenMap?: boolean;
  /** The numbers on the posts shown are written into the program's POSTS line (NG-14). */
  givenPosts?: boolean;
}

const ID = /^[a-z]+(-[a-z]+)*$/;

/**
 * The link's Nugget part: id~short~look~map~map (the world comes from the link's world). The look
 * is s (stars) or t (ticks), with m after it when the map is given in the program, or p when the
 * posts are (NG-14).
 */
export const nuggetParam = (n: Omit<NuggetLink, 'world'>): string =>
  [
    n.id,
    String(n.short),
    (n.ticks ? 't' : 's') + (n.givenMap ? 'm' : n.givenPosts ? 'p' : ''),
    ...n.maps
  ].join('~');

/** Reads the link's Nugget part back, or null if it isn't one. */
export function readNuggetParam(param: string, world: string): NuggetLink | null {
  const [id = '', short = '', look = '', ...maps] = param.split('~');
  const size = Number(short);
  if (!ID.test(id) || !ID.test(world) || !/^[1-9]\d{0,2}$/.test(short)) return null;
  if (!/^[st][mp]?$/.test(look) || maps.length < 1 || maps.length > 3) return null;
  if (!maps.every((m) => ID.test(m) && m !== world)) return null;
  return {
    id,
    world,
    maps,
    short: size,
    ticks: look.startsWith('t'),
    ...(look.endsWith('m') ? { givenMap: true } : {}),
    ...(look.endsWith('p') ? { givenPosts: true } : {})
  };
}
