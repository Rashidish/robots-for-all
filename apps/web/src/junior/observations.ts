// Junior teacher observations (spec docs/specs/junior.md FR-15, migration 0031): what a teacher saw
// a learner do, per CAPS code: "seen" or "not yet", and an optional 1–7 level the teacher chooses.
// Saved on the phone first and sent when there is a connection, like answer-sheet records
// (ADR-0014). Each one has an id made on the phone, so sending it twice is harmless.

export interface Observation {
  id: string;
  class_id: string;
  learner_id: string;
  code: string;
  seen: boolean;
  level: number | null;
  observed_on: string;
}

/** The observation's id: SHA-256 of what was observed and when it was saved on the phone. */
export async function observationId(o: Omit<Observation, 'id'>, savedAt: string): Promise<string> {
  const text = [
    o.class_id,
    o.learner_id,
    o.code,
    o.seen,
    o.level ?? '',
    o.observed_on,
    savedAt
  ].join('|');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Records waiting on this phone until the database has them (observations, Junior checks). */
export interface Queue<T extends { id: string }> {
  pending(): T[];
  add(o: T): void;
  remove(id: string): void;
}
export type ObservationStore = Queue<Observation>;

const KEY = 'rfa-junior-observations';

/** The waiting observations on this phone (kept until the database has them). */
export const localObservations = (
  storage: Pick<Storage, 'getItem' | 'setItem'> | null
): ObservationStore => localQueue<Observation>(storage, KEY);

/** A queue kept in the phone's storage under one key. */
export function localQueue<T extends { id: string }>(
  storage: Pick<Storage, 'getItem' | 'setItem'> | null,
  key: string
): Queue<T> {
  const read = (): T[] => {
    try {
      return JSON.parse(storage?.getItem(key) ?? '[]') as T[];
    } catch {
      return [];
    }
  };
  const write = (list: T[]) => {
    try {
      storage?.setItem(key, JSON.stringify(list));
    } catch {
      // Storage full or blocked: they stay in memory until the page closes.
    }
  };
  // Without storage (private browsing), they live in memory until the page closes.
  let memory: T[] = [];
  const list = () => (storage ? read() : memory);
  const save = (next: T[]) => {
    memory = next;
    write(next);
  };
  return {
    pending: list,
    add: (o) => save([...list().filter((x) => x.id !== o.id), o]),
    remove: (id) => save(list().filter((x) => x.id !== id))
  };
}

export type SendOutcome = 'sent' | 'offline' | 'signed-out' | 'refused';

/**
 * Sends the waiting observations one by one. Stops when offline or signed out (they wait for next
 * time); one the database refuses (e.g. the learner left the class) is dropped and counted.
 */
export async function sendObservations<T extends { id: string }>(
  store: Queue<T>,
  send: (o: T) => Promise<SendOutcome>
): Promise<{ sent: number; refused: number; left: number; signedOut: boolean }> {
  let sent = 0;
  let refused = 0;
  let signedOut = false;
  for (const o of store.pending()) {
    const r = await send(o);
    if (r === 'offline') break;
    if (r === 'signed-out') {
      signedOut = true;
      break;
    }
    store.remove(o.id);
    if (r === 'sent') sent++;
    else refused++;
  }
  return { sent, refused, left: store.pending().length, signedOut };
}

/** The latest observation per learner (rows newest first, as the page asks the database for). */
export function latestByLearner<T extends { learner_id: string }>(
  rows: readonly T[]
): Map<string, T> {
  const out = new Map<string, T>();
  for (const r of rows) if (!out.has(r.learner_id)) out.set(r.learner_id, r);
  return out;
}
