// Try it rounds on screen (machines spec TI-14, TI-c2d2; competitions CP-4): a learner opens a
// round's machine on its challenge and target from the round page, solves it in Try it, and
// comes back to the round page with the machine's settings in the address. The entry is kept on
// the phone and sent to the competition service (/compete/enter) with the entrant's own session;
// the service works out whether it is on target and the score, never the phone.

/** An open Try it round this person may enter (tryit_rounds_to_enter, migration 0213). */
export interface RoundToEnter {
  id: string;
  name: string;
  challenge_id: string;
  target: number | string;
  opens_at: string;
  closes_at: string;
  max_attempts: number;
  attempts: number;
}

/** A challenge an organiser may choose for a round, with the targets it offers. */
export interface RoundChoice {
  id: string;
  topic: string;
  name: string;
  targets: number[];
  percent: boolean;
}

/** One solved round waiting on this phone. */
export interface RoundEntry {
  id: string;
  /** "learner:<id>" or "adult": sent only with that session. */
  owner: string;
  competition: string;
  values: Record<string, number>;
  solve_ms: number;
  saved_at: string;
}

export interface RoundResult {
  competition: string;
  ok: boolean;
  score?: number;
  onTarget?: boolean;
  best?: boolean;
  message?: string;
}

export const ROUND_OUTBOX = 'rfa-tryit-round-outbox-v1';
export const ROUND_LIST = 'rfa-tryit-rounds-v1';
/** Most solved rounds waiting on one phone. */
export const MAX_ROUNDS_WAITING = 10;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SLIDER = /^[a-z][a-z0-9_]{0,30}$/;
const MAX_MS = 24 * 3600_000;

type Store = Pick<Storage, 'getItem' | 'setItem'>;

function read<T>(store: Store | undefined, key: string, fallback: T): T {
  try {
    const raw = store?.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function write(store: Store | undefined, key: string, value: unknown): boolean {
  try {
    store?.setItem(key, JSON.stringify(value));
    return store !== undefined;
  } catch {
    return false;
  }
}

/** Where a round's machine opens: its topic page, on the round's challenge and target. */
export function roundMachineLink(
  machinesBase: string,
  choice: Pick<RoundChoice, 'id' | 'topic'>,
  round: Pick<RoundToEnter, 'id' | 'target'>
): string {
  const q = new URLSearchParams({
    tryit: choice.id,
    target: String(Number(round.target)),
    round: round.id
  });
  return `${machinesBase}${choice.topic}/?${q.toString()}#try-it`;
}

/** The round page's address once a learner solves the round's challenge in Try it. */
export function roundEnterLink(
  roundBase: string,
  competition: string,
  values: Record<string, number>,
  solveMs: number,
  savedAt: string
): string {
  const q = new URLSearchParams({
    c: competition,
    v: JSON.stringify(values),
    ms: String(Math.round(solveMs)),
    at: savedAt
  });
  return `${roundBase}?${q.toString()}`;
}

/** A solved round from the round page's address, or null when it can't be read. */
export function readEnterLink(
  search: string
): Pick<RoundEntry, 'competition' | 'values' | 'solve_ms' | 'saved_at'> | null {
  const q = new URLSearchParams(search);
  const competition = q.get('c') ?? '';
  const ms = Number(q.get('ms'));
  const at = q.get('at') ?? '';
  if (!UUID.test(competition) || !Number.isInteger(ms) || ms < 0 || ms > MAX_MS) return null;
  if (Number.isNaN(Date.parse(at))) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(q.get('v') ?? '');
  } catch {
    return null;
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const entries = Object.entries(raw as Record<string, unknown>);
  if (entries.length === 0 || entries.length > 10) return null;
  const values: Record<string, number> = {};
  for (const [k, v] of entries) {
    if (!SLIDER.test(k) || typeof v !== 'number' || !Number.isFinite(v)) return null;
    values[k] = v;
  }
  return { competition, values, solve_ms: ms, saved_at: new Date(at).toISOString() };
}

/** The rounds list kept for this person, for the round page offline. */
export const keptRounds = (store: Store | undefined, owner: string): RoundToEnter[] =>
  read<Record<string, RoundToEnter[]>>(store, ROUND_LIST, {})[owner] ?? [];

export function keepRounds(store: Store | undefined, owner: string, list: RoundToEnter[]): void {
  const all = read<Record<string, RoundToEnter[]>>(store, ROUND_LIST, {});
  all[owner] = list;
  write(store, ROUND_LIST, all);
}

/** Rounds open now (by the phone's clock; the server checks again) with attempts left. */
export function roundsOpenNow(
  list: readonly RoundToEnter[],
  waiting: readonly RoundEntry[],
  now: number
): RoundToEnter[] {
  return list.filter((r) => {
    const used = r.attempts + waiting.filter((e) => e.competition === r.id).length;
    return Date.parse(r.opens_at) <= now && now <= Date.parse(r.closes_at) && used < r.max_attempts;
  });
}

export const waitingRounds = (store: Store | undefined): RoundEntry[] =>
  read<RoundEntry[]>(store, ROUND_OUTBOX, []);

/**
 * Keeps a solved round to send; false when the phone can't keep it or too many wait. The same
 * solve (the same address opened twice) is kept once.
 */
export function keepRound(store: Store | undefined, entry: RoundEntry): boolean {
  const all = waitingRounds(store);
  if (
    all.some(
      (e) =>
        e.owner === entry.owner &&
        e.competition === entry.competition &&
        e.saved_at === entry.saved_at
    )
  )
    return true;
  if (all.length >= MAX_ROUNDS_WAITING) return false;
  return write(store, ROUND_OUTBOX, [...all, entry]);
}

/**
 * Sends this person's waiting rounds with their own session. One the service answers (counted,
 * or refused for a reason) leaves the phone; one that can't be sent now waits. A refused session
 * stops everything until they sign in again.
 */
export async function sendRounds(
  store: Store | undefined,
  owner: string,
  token: string,
  doFetch: typeof fetch
): Promise<{ results: RoundResult[]; signedOut: boolean }> {
  const results: RoundResult[] = [];
  for (const e of waitingRounds(store).filter((x) => x.owner === owner)) {
    let res: Response;
    try {
      res = await doFetch('/compete/enter', {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          competition: e.competition,
          saved_at: e.saved_at,
          values: e.values,
          solve_ms: e.solve_ms
        })
      });
    } catch {
      break; // offline: try again later
    }
    if (res.status === 401) return { results, signedOut: true };
    if (res.status >= 500 || res.status === 429) break;
    const body = (await res.json().catch(() => ({}))) as {
      message?: string;
      best?: boolean;
      report?: { score?: number; value?: number; target?: number };
    };
    write(
      store,
      ROUND_OUTBOX,
      waitingRounds(store).filter((x) => x.id !== e.id)
    );
    results.push(
      res.ok
        ? {
            competition: e.competition,
            ok: true,
            score: body.report?.score ?? 0,
            onTarget: (body.report?.score ?? 0) > 0,
            best: body.best === true
          }
        : { competition: e.competition, ok: false, message: body.message ?? '' }
    );
  }
  return { results, signedOut: false };
}

/** A new id for a solved round kept on this phone. */
export const newRoundId = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
