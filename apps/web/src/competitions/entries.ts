// Competitions CPT-2 (spec CP-4 to CP-6): entering a simulator run from the editor. An entry is
// kept on the phone with the time it was saved and sent to the competition service
// (/compete/enter, ADR-0025) when there is a connection; the service replays it and the database
// decides whether it counts (the window, attempts). Each entry belongs to whoever made it (a
// learner on this phone, or the signed-in adult) and is sent only with their own session.
import type { CallRecord, RunReport } from '../../../../packages/sim/src/index';
import type { RunInput } from '../../../../packages/rerun/src/inputs';

/** A competition this person may enter (competitions_to_enter, kept for offline entries). */
export interface Enterable {
  id: string;
  name: string;
  format: 'sim_challenge' | 'season_run' | 'maze_day';
  world_id: string;
  opens_at: string;
  closes_at: string;
  max_attempts: number;
  attempts: number;
  /** Null until the competition opens (CP-6). */
  maze_number: number | null;
  maze_size: number;
}

export interface Entry {
  /** Made on the phone. */
  id: string;
  /** "learner:<id>" or "adult": whose session sends it. */
  owner: string;
  competition: string;
  name: string;
  world: string;
  saved_at: string;
  program: string;
  calls: CallRecord[];
  end_ms?: number;
  /** The on-screen micro:bit's random seed, for the rerun (CPT-2b). */
  seed?: number;
  /** What the learner pressed and moved during the run, for the rerun (CPT-2b). */
  inputs?: RunInput[];
}

export interface EntryResult {
  id: string;
  name: string;
  ok: boolean;
  /** The service's report (ok), or the reason it didn't count. */
  report?: RunReport;
  best?: boolean;
  attempts?: number;
  message?: string;
}

export const OUTBOX_STORE = 'rfa-competition-outbox-v1';
export const LIST_STORE = 'rfa-competitions-to-enter-v1';
/** Most entries waiting on one phone (each can be large). */
export const MAX_WAITING = 10;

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
    return false; // full or blocked
  }
}

/** The competitions list kept for this person, for entering offline. */
export const keptList = (store: Store | undefined, owner: string): Enterable[] =>
  read<Record<string, Enterable[]>>(store, LIST_STORE, {})[owner] ?? [];

export function keepList(store: Store | undefined, owner: string, list: Enterable[]): void {
  const all = read<Record<string, Enterable[]>>(store, LIST_STORE, {});
  all[owner] = list;
  write(store, LIST_STORE, all);
}

/**
 * Competitions this run can be entered in now: open (by the phone's clock; the server checks
 * again), on this course or a season with this course, with attempts left after the ones waiting.
 */
export function enterableNow(
  list: readonly Enterable[],
  worldId: string,
  seasonCourses: (seasonId: string) => readonly string[],
  waiting: readonly Entry[],
  now: number
): Enterable[] {
  return list.filter((c) => {
    const onCourse =
      c.format === 'season_run'
        ? seasonCourses(c.world_id).includes(worldId)
        : c.world_id === worldId;
    const used = c.attempts + waiting.filter((e) => e.competition === c.id).length;
    return (
      onCourse &&
      Date.parse(c.opens_at) <= now &&
      now <= Date.parse(c.closes_at) &&
      used < c.max_attempts
    );
  });
}

export const waitingEntries = (store: Store | undefined): Entry[] =>
  read<Entry[]>(store, OUTBOX_STORE, []);

/** Keeps an entry to send; false if the phone can't keep it (full) or too many are waiting. */
export function keepEntry(store: Store | undefined, entry: Entry): boolean {
  const all = waitingEntries(store);
  if (all.length >= MAX_WAITING) return false;
  return write(store, OUTBOX_STORE, [...all, entry]);
}

function drop(store: Store | undefined, id: string): void {
  write(
    store,
    OUTBOX_STORE,
    waitingEntries(store).filter((e) => e.id !== id)
  );
}

/**
 * Sends this person's waiting entries with their own session. An entry the service answers
 * (counted, or refused for a reason like "no attempts left") leaves the phone; one that can't
 * be sent now (offline, busy) waits. A refused session stops everything until they sign in again.
 */
export async function sendEntries(
  store: Store | undefined,
  owner: string,
  token: string,
  doFetch: typeof fetch
): Promise<{ results: EntryResult[]; left: number; signedOut: boolean }> {
  const results: EntryResult[] = [];
  const mine = waitingEntries(store).filter((e) => e.owner === owner);
  for (const e of mine) {
    let res: Response;
    try {
      res = await doFetch('/compete/enter', {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          competition: e.competition,
          world: e.world,
          saved_at: e.saved_at,
          program: e.program,
          calls: e.calls,
          ...(e.end_ms === undefined ? {} : { end_ms: e.end_ms }),
          ...(e.seed === undefined ? {} : { seed: e.seed }),
          ...(e.inputs === undefined ? {} : { inputs: e.inputs })
        })
      });
    } catch {
      break; // offline: try again later
    }
    if (res.status === 401 || res.status === 403) {
      return { results, left: mine.length - results.length, signedOut: true };
    }
    if (res.status === 429 || res.status >= 500) break;
    const body = (await res.json().catch(() => ({}))) as {
      report?: RunReport;
      best?: boolean;
      attempts?: number;
      message?: string;
    };
    drop(store, e.id);
    results.push(
      res.ok
        ? {
            id: e.id,
            name: e.name,
            ok: true,
            ...(body.report ? { report: body.report } : {}),
            ...(body.best === undefined ? {} : { best: body.best }),
            ...(body.attempts === undefined ? {} : { attempts: body.attempts })
          }
        : { id: e.id, name: e.name, ok: false, message: body.message ?? res.statusText }
    );
  }
  return { results, left: mine.length - results.length, signedOut: false };
}

/** An entry's id: random, made on the phone. */
export const newEntryId = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
