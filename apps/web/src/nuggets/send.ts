// Nugget stars to the server (docs/specs/nuggets.md NG-2, NG-e2a): offline first. A run in the
// editor keeps its stars on the phone (progress.ts); when a learner is signed in on this phone at
// that moment, the stars also wait in a small queue for that learner and go to the server
// (record_nugget_stars, migration 0529) when there is a connection. Only that learner's own runs
// are queued for them, so a shared phone never sends one child's stars as another's. Adults and
// signed-out players keep their stars on the phone only.

import { isResult, type NuggetResult } from './progress';

export const SEND_KEY = 'rfa-nugget-send';
/** Each signed-in learner's own results on this phone, by learner id, then by Nugget id. */
export const LEARNER_RESULTS_KEY = 'rfa-nugget-learners';

export interface PendingStars {
  nugget: string;
  stars: number;
  /** The fewest blocks or lines of a program that worked, or null. */
  size: number | null;
  /** When it was solved (ms since 1970). */
  solvedAt: number;
}

/** Waiting stars by learner id, then by Nugget id. */
export type SendQueue = Record<string, Record<string, PendingStars>>;

const ID = /^[a-z]+(-[a-z]+)*$/;

function isPending(v: unknown): v is PendingStars {
  const p = v as Partial<PendingStars> | null;
  return (
    typeof p === 'object' &&
    p !== null &&
    typeof p.nugget === 'string' &&
    ID.test(p.nugget) &&
    typeof p.stars === 'number' &&
    [1, 2, 3].includes(p.stars) &&
    (p.size === null || (typeof p.size === 'number' && p.size >= 1 && p.size <= 999)) &&
    typeof p.solvedAt === 'number'
  );
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** The queue kept on this phone; anything broken is left out. */
export function readQueue(storage: Store | null): SendQueue {
  try {
    const raw = storage?.getItem(SEND_KEY);
    const all = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    const out: SendQueue = {};
    for (const [learner, list] of Object.entries(all)) {
      if (typeof list !== 'object' || list === null) continue;
      const kept = Object.fromEntries(
        Object.entries(list as Record<string, unknown>).filter(
          ([id, p]) => isPending(p) && p.nugget === id
        )
      ) as Record<string, PendingStars>;
      if (Object.keys(kept).length > 0) out[learner] = kept;
    }
    return out;
  } catch {
    return {};
  }
}

export function writeQueue(storage: Store | null, queue: SendQueue): void {
  try {
    storage?.setItem(SEND_KEY, JSON.stringify(queue));
  } catch {
    // Storage full or blocked: the stars still go now if there is a connection.
  }
}

/** Adds a run's stars for a learner: the best stars and the smallest size waiting win. */
export function queueStars(queue: SendQueue, learner: string, p: PendingStars): SendQueue {
  if (!isPending(p)) return queue;
  const mine = queue[learner] ?? {};
  const prev = mine[p.nugget];
  const next: PendingStars = prev
    ? {
        nugget: p.nugget,
        stars: Math.max(prev.stars, p.stars),
        size:
          prev.size === null ? p.size : p.size === null ? prev.size : Math.min(prev.size, p.size),
        solvedAt: p.stars > prev.stars ? p.solvedAt : prev.solvedAt
      }
    : p;
  return { ...queue, [learner]: { ...mine, [p.nugget]: next } };
}

/** Takes away what was sent, unless something better was queued while it was on its way. */
export function dropSent(queue: SendQueue, learner: string, sent: PendingStars): SendQueue {
  const now = queue[learner]?.[sent.nugget];
  if (!now) return queue;
  const better = now.stars > sent.stars || (now.size ?? 1000) < (sent.size ?? 1000);
  if (better) return queue;
  const mine = Object.fromEntries(
    Object.entries(queue[learner] ?? {}).filter(([id]) => id !== sent.nugget)
  );
  const others = Object.entries(queue).filter(([id]) => id !== learner);
  return Object.fromEntries(Object.keys(mine).length > 0 ? [...others, [learner, mine]] : others);
}

/** What a send's answer means: keep it to try again later, or let it go. */
export function afterSend(status: number | 'offline'): 'sent' | 'retry' | 'drop' {
  if (status === 'offline' || status === 401 || status === 408 || status === 429) return 'retry';
  if (status >= 500) return 'retry';
  if (status >= 200 && status < 300) return 'sent';
  // Refused for good (switched off, no consent, a bad value): trying again won't help.
  return 'drop';
}

type Results = Record<string, Record<string, NuggetResult>>;

/** Learners' own results kept on this phone; anything broken is left out. */
export function learnerResults(storage: Store | null): Results {
  try {
    const raw = storage?.getItem(LEARNER_RESULTS_KEY);
    const all = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    const out: Results = {};
    for (const [learner, list] of Object.entries(all)) {
      if (typeof list !== 'object' || list === null) continue;
      out[learner] = Object.fromEntries(
        Object.entries(list as Record<string, unknown>).filter(([, r]) => isResult(r))
      ) as Record<string, NuggetResult>;
    }
    return out;
  } catch {
    return {};
  }
}

export function writeLearnerResults(storage: Store | null, all: Results): void {
  try {
    storage?.setItem(LEARNER_RESULTS_KEY, JSON.stringify(all));
  } catch {
    // Storage full or blocked: this run's stars are still queued.
  }
}
