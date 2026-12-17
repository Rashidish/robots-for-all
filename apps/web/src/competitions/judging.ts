// Competitions CPT-4 (spec CP-7, CP-8): the judge app's phone side. A judge opens the app once
// with a connection; the competition and its teams are kept on the phone, and every score is
// kept until the database has it (save_judge_scores), so a venue without internet works. Each
// score has an id made on the phone, so sending it twice saves it once.
import type { Sheet } from '../../../../packages/events/src/blocks';
import type { FieldDrawSettings } from '../../../../packages/events/src/scoring';

export interface JudgeTeam {
  id: string;
  name: string;
  /** Null for a walk-in team (CPT-4b). */
  class: string | null;
  members: string[] | null;
  /** On event day (CPT-4b): the robot's inspection; runs count once it has passed. */
  inspection?: 'passed' | 'fix' | 'failed' | 'none' | null;
  /** The team's category (migration 0118): which sheet and field draw it plays. */
  category?: string | null;
}

export interface JudgeEvent {
  id: string;
  name: string;
  format: 'robot_timed' | 'robot_showcase' | 'robot_match' | 'robot_missions' | 'build_remote';
  opens_at: string;
  closes_at: string;
  two_judges: boolean;
  head: boolean;
  teams: JudgeTeam[];
  /** A mission event's sheets, round timer and field draw (EV-d), kept with the event. */
  scoring?: Scoring | null;
}

/** What the referee's phone needs from a mission template (competition_scoring, migration 0107). */
export interface Scoring {
  template: string;
  sheets: Sheet[];
  timer: {
    seconds: number;
    direction: 'down' | 'up';
    start: string;
    reset: 'keep_time_and_penalties' | 'restart';
    early_stop: boolean;
  } | null;
  draw:
    | (Omit<FieldDrawSettings, 'pieces'> & {
        pieces: { id: string; label: string; count: number }[];
      })
    | null;
}

/** The same field draw on every referee's phone: a number from the competition's id. */
export const drawSeed = (competition: string): number =>
  Number.parseInt(competition.replaceAll('-', '').slice(0, 8), 16) || 1;

export const CRITERIA = ['works', 'design', 'explain', 'teamwork'] as const;
export type Rubric = Record<(typeof CRITERIA)[number], number>;

export interface Score {
  id: string;
  competition: string;
  team: string;
  run: number;
  time_ms?: number;
  penalties?: number;
  did_not_finish?: boolean;
  rubric?: Rubric;
  /** A mission round: counts per item and penalty (the database computes the points). */
  counts?: Record<string, number>;
  head?: boolean;
  judged_at: string;
  /** Set on the phone when the database refused it: why. */
  problem?: string;
}

/** Seconds a penalty adds to a timed run (the database counts the same). */
export const PENALTY_MS = 5000;
export const EVENTS_STORE = 'rfa-judge-events-v1';
export const OUTBOX_STORE = 'rfa-judge-outbox-v1';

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

export const keptEvent = (store: Store | undefined, id: string): JudgeEvent | null =>
  read<Record<string, JudgeEvent>>(store, EVENTS_STORE, {})[id] ?? null;

export function keepEvent(store: Store | undefined, event: JudgeEvent): void {
  const all = read<Record<string, JudgeEvent>>(store, EVENTS_STORE, {});
  all[event.id] = event;
  write(store, EVENTS_STORE, all);
}

export const waitingScores = (store: Store | undefined): Score[] =>
  read<Score[]>(store, OUTBOX_STORE, []);

/** Keeps a score to send; false if the phone can't keep it. */
export const keepScore = (store: Store | undefined, score: Score): boolean =>
  write(store, OUTBOX_STORE, [...waitingScores(store).filter((s) => s.id !== score.id), score]);

/** The next run number for a team, after the ones this phone has saved (sent or waiting). */
export function nextRun(saved: readonly Score[], team: string): number {
  const runs = saved.filter((s) => s.team === team).map((s) => s.run);
  return Math.min(10, (runs.length ? Math.max(...runs) : 0) + 1);
}

/** A timed run's total, as the database ranks it: time plus penalties. */
export const timedTotal = (timeMs: number, penalties: number): number =>
  timeMs + penalties * PENALTY_MS;

export const rubricPoints = (r: Rubric): number => CRITERIA.reduce((n, k) => n + r[k], 0);

/** "1:02.35" from milliseconds. */
export function clock(ms: number): string {
  const total = Math.max(0, Math.round(ms / 10));
  const minutes = Math.floor(total / 6000);
  const seconds = Math.floor((total % 6000) / 100);
  const hundredths = total % 100;
  return `${minutes}:${String(seconds).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

/** Reads a typed time ("62.35", "1:02.35" or "1:02"), or null. */
export function parseClock(text: string): number | null {
  const m = /^\s*(?:(\d{1,2}):)?(\d{1,4})(?:[.,](\d{1,2}))?\s*$/.exec(text);
  if (!m) return null;
  const minutes = Number(m[1] ?? 0);
  const seconds = Number(m[2]);
  if (m[1] !== undefined && seconds >= 60) return null;
  const hundredths = Number((m[3] ?? '0').padEnd(2, '0'));
  const ms = (minutes * 60 + seconds) * 1000 + hundredths * 10;
  return ms <= 3_600_000 ? ms : null;
}

/** Drops a waiting score (the judge removes one the database refused). */
export const dropScore = (store: Store | undefined, id: string): boolean =>
  write(
    store,
    OUTBOX_STORE,
    waitingScores(store).filter((s) => s.id !== id)
  );

/**
 * Sends the waiting scores one by one. A sent score leaves the phone. One the database refuses
 * (a rule: outside the dates, not a judge here) stays with the reason and is not sent again
 * until the judge saves it again or removes it; offline, everything waits.
 */
export async function sendScores(
  store: Store | undefined,
  token: string,
  doFetch: typeof fetch
): Promise<{ sent: number; left: number; signedOut?: boolean }> {
  let sent = 0;
  for (const score of waitingScores(store).filter((s) => !s.problem)) {
    const body: Score = { ...score };
    delete body.problem;
    let res: Response;
    try {
      res = await doFetch('/db/rest/v1/rpc/save_judge_scores', {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ p_scores: [body] })
      });
    } catch {
      break; // offline: try again later
    }
    if (res.status === 401) return { sent, left: waitingScores(store).length, signedOut: true };
    if (res.status >= 500 || res.status === 429) break;
    if (res.ok) {
      dropScore(store, score.id);
      sent++;
    } else {
      const reply = (await res.json().catch(() => ({}))) as { message?: string };
      write(
        store,
        OUTBOX_STORE,
        waitingScores(store).map((s) =>
          s.id === score.id ? { ...s, problem: reply.message ?? res.statusText } : s
        )
      );
    }
  }
  return { sent, left: waitingScores(store).length };
}

export const LOG_STORE = 'rfa-judge-log-v1';
/** Scores kept in this phone's log (sent or not), newest last. */
export const MAX_LOG = 300;

/** This phone's saved scores for a competition (for run numbers and the list on screen). */
export const loggedScores = (store: Store | undefined, competition: string): Score[] =>
  read<Score[]>(store, LOG_STORE, []).filter((s) => s.competition === competition);

export function logScore(store: Store | undefined, score: Score): void {
  const log = read<Score[]>(store, LOG_STORE, []).filter((s) => s.id !== score.id);
  write(store, LOG_STORE, [...log, score].slice(-MAX_LOG));
}
