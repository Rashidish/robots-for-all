// A signed-in learner's best times this week (nuggets NG-e3b1: NG-16, NG-32; migration 0569).
// Timed mode keeps the phone's best time for ever (replay.ts); for the class board's *Fastest
// this week*, each learner's own best this week is also kept apart (several learners can share
// a phone) and sent with their own session when there is a connection, so it works offline and
// never lands under another learner. Only the Nugget, the time and when it was made. A time from
// an earlier week is dropped: the board is this week's (the weekly Nugget's turn).
import { weekNumber } from './replay';

type Store = Pick<Storage, 'getItem' | 'setItem'>;

export const WEEK_TIMES_KEY = 'rfa-nugget-week-times';

/** What the server keeps: 1 second to 1 hour (record_nugget_time). */
export const MIN_MS = 1000;
export const MAX_MS = 3600000;

export interface WeekTime {
  ms: number;
  /** When the best time was made (ISO time). */
  at: string;
  sent: boolean;
}

type Box = Record<string, Record<string, WeekTime>>;

const ID = /^[a-z]+(-[a-z]+)*$/;

const isWeekTime = (v: unknown): v is WeekTime => {
  const w = v as Partial<WeekTime> | null;
  return (
    typeof w === 'object' &&
    w !== null &&
    typeof w.ms === 'number' &&
    Number.isInteger(w.ms) &&
    w.ms >= MIN_MS &&
    w.ms <= MAX_MS &&
    typeof w.at === 'string' &&
    !isNaN(Date.parse(w.at)) &&
    typeof w.sent === 'boolean'
  );
};

function read(store: Store | null): Box {
  try {
    const raw: unknown = JSON.parse(store?.getItem(WEEK_TIMES_KEY) ?? '{}');
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const out: Box = {};
    for (const [learner, list] of Object.entries(raw as Record<string, unknown>)) {
      if (!list || typeof list !== 'object') continue;
      for (const [id, v] of Object.entries(list as Record<string, unknown>))
        if (ID.test(id) && isWeekTime(v)) (out[learner] ??= {})[id] = v;
    }
    return out;
  } catch {
    return {};
  }
}

function write(store: Store | null, box: Box): void {
  try {
    store?.setItem(WEEK_TIMES_KEY, JSON.stringify(box));
  } catch {
    // Storage blocked or full: this time isn't sent for the board.
  }
}

const thisWeek = (at: string, nowMs: number) => weekNumber(Date.parse(at)) === weekNumber(nowMs);

/**
 * Notes a finished timed try for the learner: kept when it is their best this week (an earlier
 * week's best is replaced). Returns the learner's best this week, or null for an odd time.
 */
export function noteTime(
  store: Store | null,
  learnerId: string,
  id: string,
  ms: number,
  now: Date = new Date()
): number | null {
  const whole = Math.round(ms);
  if (!ID.test(id) || !Number.isFinite(ms) || whole < MIN_MS || whole > MAX_MS) return null;
  const box = read(store);
  const mine = (box[learnerId] ??= {});
  const prev = mine[id];
  if (prev && thisWeek(prev.at, now.getTime()) && prev.ms <= whole) return prev.ms;
  mine[id] = { ms: whole, at: now.toISOString(), sent: false };
  write(store, box);
  return whole;
}

export interface PendingTime {
  nugget: string;
  ms: number;
  at: string;
}

/** The learner's times from this week not yet sent (older ones are no use to the board). */
export function pendingTimes(
  store: Store | null,
  learnerId: string,
  nowMs: number = Date.now()
): PendingTime[] {
  return Object.entries(read(store)[learnerId] ?? {})
    .filter(([, w]) => !w.sent && thisWeek(w.at, nowMs))
    .map(([nugget, w]) => ({ nugget, ms: w.ms, at: w.at }));
}

function markSent(store: Store | null, learnerId: string, p: PendingTime): void {
  const box = read(store);
  const w = box[learnerId]?.[p.nugget];
  // A better time made since the send began waits for the next send.
  if (!w || w.ms !== p.ms) return;
  w.sent = true;
  write(store, box);
}

export type TimesSent = { sent: number; left: number; signedOut: boolean };

/**
 * Sends one learner's waiting times with their own session. Stops at the first failure; a
 * refused session (401) means signing in again; a refusal for consent or a switch keeps them
 * waiting (the server keeps the best, so sending again later changes nothing).
 */
export async function sendTimes(
  store: Store | null,
  learnerId: string,
  token: string,
  doFetch: typeof fetch,
  nowMs: number = Date.now()
): Promise<TimesSent> {
  const waiting = pendingTimes(store, learnerId, nowMs);
  let sent = 0;
  for (const p of waiting) {
    let res: Response;
    try {
      res = await doFetch('/db/rest/v1/rpc/record_nugget_time', {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ p_nugget: p.nugget, p_ms: p.ms, p_timed_at: p.at })
      });
    } catch {
      break;
    }
    if (res.status === 401) return { sent, left: waiting.length - sent, signedOut: true };
    if (!res.ok) break;
    markSent(store, learnerId, p);
    sent += 1;
  }
  return { sent, left: waiting.length - sent, signedOut: false };
}
