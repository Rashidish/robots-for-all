// Nugget tries kept with a learner's account (nuggets NG-d1: NG-2, NG-6; migration 0536). When a
// learner is signed in on this phone, each run of a Nugget is also counted in this learner's own
// tally, apart from the phone's stars (several learners can share a phone), and waits there until
// it is sent with their own session, so it works offline and never lands under another learner.
// Only the Nugget, the tries and which of its three goals were reached: no program.
// The tally is a running total, so sending it twice, or late, changes nothing on the server.
// With the tries go the learner's stars for the wall of fame's class and club boards (NG-e2a,
// NG-31: migration 0556): how many goals were reached, the fewest blocks or lines of a program
// that worked and when the stars last went up. The server keeps the best, so a resend is harmless.
// And a learner's best time on this week's Nugget (NG-e3b, NG-32: migration 0566), from the
// editor's timed mode, for the class board's Fastest this week: one time per learner, for the
// week it was made in; a time from an earlier week is dropped, not sent.
import { EMPTY, goalsReached, type NuggetResult } from './progress';
import { weekNumber } from './replay';

type Store = Pick<Storage, 'getItem' | 'setItem'>;

export const TRIES_KEY = 'rfa-nugget-tries';

export type Goals = [boolean, boolean, boolean];

export interface Tally {
  /** This learner's own result for the Nugget, kept like the phone's (progress.ts). */
  result: NuggetResult;
  goals: Goals;
  /** The tries and goals the server has already been sent. */
  sent: boolean;
  /** When this learner's stars last went up on this phone (ISO time); kept for the wall. */
  starsAt?: string;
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
    (t.starsAt === undefined || (typeof t.starsAt === 'string' && !isNaN(Date.parse(t.starsAt)))) &&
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
  goals: (r: NuggetResult) => Goals,
  now: Date = new Date()
): Tally | null {
  if (!ID.test(id)) return null;
  const box = read(store);
  const mine = (box[learnerId] ??= {});
  const prev = mine[id];
  const result = add(prev?.result ?? EMPTY);
  if (result.tries > MAX_TRIES) return prev ?? null;
  const reached = goals(result);
  const up = starsOf(reached) > (prev ? starsOf(prev.goals) : 0);
  const starsAt = up ? now.toISOString() : prev?.starsAt;
  const next: Tally = {
    result,
    goals: reached,
    sent: false,
    ...(starsAt === undefined ? {} : { starsAt })
  };
  mine[id] = next;
  write(store, box);
  return next;
}

/** Stars on the wall: one for each goal reached (NG-3). */
export const starsOf = (g: Goals): number => g.filter(Boolean).length;

/** The size the server keeps (1–999 blocks or lines); anything else is sent as unknown. */
const wallSize = (best: number | null): number | null =>
  best !== null && Number.isInteger(best) && best >= 1 && best <= 999 ? best : null;

export interface PendingTries {
  nugget: string;
  tries: number;
  goals: Goals;
  /** The fewest blocks or lines of a program that worked, for the wall (null: none known). */
  size: number | null;
  /** When the stars last went up (null: not known, the server uses the time it receives them). */
  starsAt: string | null;
}

/** The learner's tallies not yet sent. */
export function pendingTries(store: Store | null, learnerId: string): PendingTries[] {
  return Object.entries(read(store)[learnerId] ?? {})
    .filter(([, t]) => !t.sent && t.result.tries > 0)
    .map(([nugget, t]) => ({
      nugget,
      tries: t.result.tries,
      goals: t.goals,
      size: wallSize(t.result.best),
      starsAt: t.starsAt ?? null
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

const post = (doFetch: typeof fetch, fn: string, token: string, body: unknown) =>
  doFetch(`/db/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(body)
  });

/**
 * Sends one learner's waiting tallies with their own session: the tries, then the stars when at
 * least one goal is reached. Stops at the first failure; a refused session (401) means the
 * learner must sign in again.
 */
export async function sendTries(
  store: Store | null,
  learnerId: string,
  token: string,
  doFetch: typeof fetch
): Promise<TriesSent> {
  const waiting = pendingTries(store, learnerId);
  let sent = 0;
  for (const p of waiting) {
    let res: Response;
    try {
      res = await post(doFetch, 'record_nugget_tries', token, {
        p_nugget: p.nugget,
        p_tries: p.tries,
        p_goal_1: p.goals[0],
        p_goal_2: p.goals[1],
        p_goal_3: p.goals[2]
      });
      const stars = starsOf(p.goals);
      if (res.ok && stars > 0)
        res = await post(doFetch, 'record_nugget_stars', token, {
          p_nugget: p.nugget,
          p_stars: stars,
          p_size: p.size,
          p_solved_at: p.starsAt
        });
    } catch {
      break;
    }
    // A refused session means signing in again; a refusal for consent or a module switched off
    // (403) keeps the tally waiting, as it is (the tries are a running total and the stars the
    // best, so sending both again later changes nothing).
    if (res.status === 401) return { sent, left: waiting.length - sent, signedOut: true };
    if (!res.ok) break;
    markSent(store, learnerId, p);
    sent += 1;
  }
  // The week's time after the stars: the board's people are those with a star (migration 0556).
  if (sent === waiting.length) {
    const week = await sendWeekTime(store, learnerId, token, doFetch);
    if (week.signedOut) return { sent, left: 0, signedOut: true };
  }
  return { sent, left: waiting.length - sent, signedOut: false };
}

export const WEEK_TIME_KEY = 'rfa-nugget-week-time';

/** A learner's best time this week on the weekly Nugget, waiting to be sent or already sent. */
export interface WeekTime {
  nugget: string;
  week: number;
  ms: number;
  /** When the best was made (ISO time). */
  at: string;
  sent: boolean;
}

/** The server keeps 1 second to 1 hour (migration 0566). */
export const MIN_WEEK_MS = 1000;
export const MAX_WEEK_MS = 3600000;

function isWeekTime(v: unknown): v is WeekTime {
  const w = v as Partial<WeekTime> | null;
  return (
    typeof w === 'object' &&
    w !== null &&
    typeof w.nugget === 'string' &&
    ID.test(w.nugget) &&
    typeof w.week === 'number' &&
    Number.isInteger(w.week) &&
    typeof w.ms === 'number' &&
    Number.isInteger(w.ms) &&
    w.ms >= MIN_WEEK_MS &&
    w.ms <= MAX_WEEK_MS &&
    typeof w.at === 'string' &&
    !isNaN(Date.parse(w.at)) &&
    typeof w.sent === 'boolean'
  );
}

function readWeekTimes(store: Store | null): Record<string, WeekTime> {
  try {
    const raw: unknown = JSON.parse(store?.getItem(WEEK_TIME_KEY) ?? '{}');
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    return Object.fromEntries(
      Object.entries(raw as Record<string, unknown>).filter((e): e is [string, WeekTime] =>
        isWeekTime(e[1])
      )
    );
  } catch {
    return {};
  }
}

const without = (all: Record<string, WeekTime>, learnerId: string) =>
  Object.fromEntries(Object.entries(all).filter(([id]) => id !== learnerId));

function writeWeekTimes(store: Store | null, all: Record<string, WeekTime>): void {
  try {
    store?.setItem(WEEK_TIME_KEY, JSON.stringify(all));
  } catch {
    // Storage blocked or full: this time stays on the phone's own clock only.
  }
}

/**
 * Keeps a timed try on this week's Nugget for the learner: the best this week, replacing a time
 * from another week or Nugget. Times outside 1 second to 1 hour are not kept.
 */
export function noteWeekTime(
  store: Store | null,
  learnerId: string,
  nugget: string,
  ms: number,
  now: Date = new Date()
): WeekTime | null {
  const whole = Math.round(ms);
  if (!ID.test(nugget) || whole < MIN_WEEK_MS || whole > MAX_WEEK_MS) return null;
  const all = readWeekTimes(store);
  const week = weekNumber(now.getTime());
  const prev = all[learnerId];
  if (prev && prev.week === week && prev.nugget === nugget && prev.ms <= whole) return prev;
  const next: WeekTime = { nugget, week, ms: whole, at: now.toISOString(), sent: false };
  all[learnerId] = next;
  writeWeekTimes(store, all);
  return next;
}

/** The learner's time waiting to be sent: this week's only (an older one is dropped). */
export function pendingWeekTime(
  store: Store | null,
  learnerId: string,
  now: Date = new Date()
): WeekTime | null {
  const all = readWeekTimes(store);
  const w = all[learnerId];
  if (!w) return null;
  if (w.week !== weekNumber(now.getTime())) {
    writeWeekTimes(store, without(all, learnerId));
    return null;
  }
  return w.sent ? null : w;
}

function settleWeekTime(store: Store | null, learnerId: string, w: WeekTime, drop: boolean): void {
  const all = readWeekTimes(store);
  const now = all[learnerId];
  // A better time made while sending waits for the next send.
  if (!now || now.ms !== w.ms || now.week !== w.week || now.nugget !== w.nugget) return;
  if (drop) {
    writeWeekTimes(store, without(all, learnerId));
    return;
  }
  now.sent = true;
  writeWeekTimes(store, all);
}

/**
 * Sends the learner's waiting time on this week's Nugget with their own session. True when
 * nothing is left waiting. A refusal of the time itself (400: from another week, or odd) drops
 * it; a refused session or a switch (401, 403) keeps it waiting.
 */
export async function sendWeekTime(
  store: Store | null,
  learnerId: string,
  token: string,
  doFetch: typeof fetch,
  now: Date = new Date()
): Promise<{ done: boolean; signedOut: boolean }> {
  const w = pendingWeekTime(store, learnerId, now);
  if (!w) return { done: true, signedOut: false };
  let res: Response;
  try {
    res = await post(doFetch, 'record_nugget_week_time', token, {
      p_nugget: w.nugget,
      p_ms: w.ms,
      p_timed_at: w.at
    });
  } catch {
    return { done: false, signedOut: false };
  }
  if (res.status === 401) return { done: false, signedOut: true };
  if (res.ok || res.status === 400) {
    settleWeekTime(store, learnerId, w, !res.ok);
    return { done: true, signedOut: false };
  }
  return { done: false, signedOut: false };
}
