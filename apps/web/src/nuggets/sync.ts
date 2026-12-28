// Nugget tries kept with a learner's account (nuggets NG-d1: NG-2, NG-6; migration 0536). When a
// learner is signed in on this phone, each run of a Nugget is also counted in this learner's own
// tally, apart from the phone's stars (several learners can share a phone), and waits there until
// it is sent with their own session, so it works offline and never lands under another learner.
// Only the Nugget, the tries and which of its three goals were reached: no program, no times.
// The tally is a running total, so sending it twice, or late, changes nothing on the server.
// With a goal reached, the learner's stars for the wall of fame go too (NG-e2a, migration 0540:
// the number of goals reached and the smallest working size); the server keeps the best.
import { EMPTY, goalsReached, type NuggetResult } from './progress';

type Store = Pick<Storage, 'getItem' | 'setItem'>;

export const TRIES_KEY = 'rfa-nugget-tries';

export type Goals = [boolean, boolean, boolean];

export interface Tally {
  /** This learner's own result for the Nugget, kept like the phone's (progress.ts). */
  result: NuggetResult;
  goals: Goals;
  /** The tries and goals the server has already been sent. */
  sent: boolean;
}

type Box = Record<string, Record<string, Tally>>;

const ID = /^[a-z]+(-[a-z]+)*$/;
const MAX_TRIES = 10000;

function isTally(v: unknown): v is Tally {
  const t = v as Partial<Tally> | null;
  const r = t?.result as Partial<NuggetResult> | undefined;
  return (
    typeof t === 'object' &&
    t !== null &&
    typeof t.sent === 'boolean' &&
    Array.isArray(t.goals) &&
    t.goals.length === 3 &&
    t.goals.every((g) => typeof g === 'boolean') &&
    typeof r === 'object' &&
    r !== null &&
    typeof r.tries === 'number' &&
    typeof r.works === 'boolean' &&
    typeof r.short === 'boolean' &&
    Array.isArray(r.maps) &&
    (r.best === null || typeof r.best === 'number')
  );
}

function read(store: Store | null): Box {
  try {
    const raw: unknown = JSON.parse(store?.getItem(TRIES_KEY) ?? '{}');
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const out: Box = {};
    for (const [learner, list] of Object.entries(raw as Record<string, unknown>)) {
      if (!list || typeof list !== 'object') continue;
      for (const [id, v] of Object.entries(list as Record<string, unknown>))
        if (ID.test(id) && isTally(v)) (out[learner] ??= {})[id] = v;
    }
    return out;
  } catch {
    return {};
  }
}

function write(store: Store | null, box: Box): void {
  try {
    store?.setItem(TRIES_KEY, JSON.stringify(box));
  } catch {
    // Storage blocked or full: this run isn't counted for the account.
  }
}

/** The three goals of a result whose goals are kept like a world and its maps (NG-3). */
export const goalsOf = (r: NuggetResult, world: string, maps: readonly string[]): Goals => {
  const g = goalsReached(r, { world, maps });
  return [g.works, g.short, g.everyMap];
};

/**
 * Counts one run of a Nugget for the learner: `add` is the same step the phone's stars take
 * (addRun, addLabRun or addQuizRun), applied to the learner's own result.
 */
export function noteRun(
  store: Store | null,
  learnerId: string,
  id: string,
  add: (prev: NuggetResult) => NuggetResult,
  goals: (r: NuggetResult) => Goals
): Tally | null {
  if (!ID.test(id)) return null;
  const box = read(store);
  const mine = (box[learnerId] ??= {});
  const result = add(mine[id]?.result ?? EMPTY);
  if (result.tries > MAX_TRIES) return mine[id] ?? null;
  const next: Tally = { result, goals: goals(result), sent: false };
  mine[id] = next;
  write(store, box);
  return next;
}

export interface PendingTries {
  nugget: string;
  tries: number;
  goals: Goals;
  /** The fewest blocks or lines of a program that worked, when there was one (1 to 999). */
  size: number | null;
}

/** A learner's stars for a Nugget: one per goal reached (NG-3). */
export const starsOfGoals = (g: Goals): number => g.filter(Boolean).length;

const sizeOf = (best: number | null): number | null =>
  best !== null && Number.isInteger(best) && best >= 1 && best <= 999 ? best : null;

/** The learner's tallies not yet sent. */
export function pendingTries(store: Store | null, learnerId: string): PendingTries[] {
  return Object.entries(read(store)[learnerId] ?? {})
    .filter(([, t]) => !t.sent && t.result.tries > 0)
    .map(([nugget, t]) => ({
      nugget,
      tries: t.result.tries,
      goals: t.goals,
      size: sizeOf(t.result.best)
    }));
}

function markSent(store: Store | null, learnerId: string, p: PendingTries): void {
  const box = read(store);
  const t = box[learnerId]?.[p.nugget];
  // A run counted since the send began waits for the next send.
  if (!t || t.result.tries !== p.tries) return;
  t.sent = true;
  write(store, box);
}

export type TriesSent = { sent: number; left: number; signedOut: boolean };

/**
 * Sends one learner's waiting tallies with their own session, then their stars for each Nugget
 * with a goal reached (the wall of fame, NG-e2a). Stops at the first failure; a refused session
 * (401) means the learner must sign in again. A tally is marked sent only when both went.
 */
export async function sendTries(
  store: Store | null,
  learnerId: string,
  token: string,
  doFetch: typeof fetch
): Promise<TriesSent> {
  const waiting = pendingTries(store, learnerId);
  let sent = 0;
  const post = async (rpc: string, body: unknown): Promise<Response | null> => {
    try {
      return await doFetch(`/db/rest/v1/rpc/${rpc}`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify(body)
      });
    } catch {
      return null;
    }
  };
  for (const p of waiting) {
    const res = await post('record_nugget_tries', {
      p_nugget: p.nugget,
      p_tries: p.tries,
      p_goal_1: p.goals[0],
      p_goal_2: p.goals[1],
      p_goal_3: p.goals[2]
    });
    // A refused session means signing in again; a refusal for consent or a module switched off
    // (403) keeps the tally waiting, as it is.
    if (res?.status === 401) return { sent, left: waiting.length - sent, signedOut: true };
    if (!res?.ok) break;
    const stars = starsOfGoals(p.goals);
    if (stars > 0) {
      const kept = await post('record_nugget_stars', {
        p_nugget: p.nugget,
        p_stars: stars,
        p_size: p.size,
        p_solved_at: new Date().toISOString()
      });
      if (kept?.status === 401) return { sent, left: waiting.length - sent, signedOut: true };
      if (!kept?.ok) break;
    }
    markSent(store, learnerId, p);
    sent += 1;
  }
  return { sent, left: waiting.length - sent, signedOut: false };
}
