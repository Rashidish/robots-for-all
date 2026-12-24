// The learner's view of a live help session (live sessions spec §4 FR-2, FR-3, FR-8 to FR-10,
// FR-12; LS-3b). Calls go to our own domain only: /live/api/ for the join token (the session
// service, LS-2b) and /db/ for everything the database answers (LS-2a, LS-3a), each with the
// person's own session. What to receive comes from packages/live's learnerPlan, the same rules
// the spike measured (ADR-0022), so the page downloads only the views the learner chose.
import {
  learnerPlan,
  megabytes,
  planBitrate,
  PLATFORM_DEFAULTS,
  type LearnerChoice,
  type LiveSettings,
  type Subscription
} from '../../../../packages/live/src/policy';

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };
type Fetch = typeof fetch;

async function post<T>(
  doFetch: Fetch,
  token: string,
  url: string,
  body: unknown
): Promise<Result<T>> {
  try {
    const res = await doFetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify(body)
    });
    const text = await res.text();
    const parsed: unknown = text ? JSON.parse(text) : null;
    if (!res.ok) {
      const p = parsed as { message?: unknown } | null;
      return { ok: false, error: String(p?.message ?? res.status) };
    }
    return { ok: true, value: parsed as T };
  } catch {
    return { ok: false, error: 'offline' };
  }
}
export const rpc = <T>(doFetch: Fetch, token: string, name: string, body: unknown = {}) =>
  post<T>(doFetch, token, `/db/rest/v1/rpc/${name}`, body);

export interface MySession {
  id: string;
  title: string;
  lesson_ids: string[];
  starts_at: string;
  duration_minutes: number;
  my_role: 'coach' | 'cohost' | 'learner' | 'observer';
}

export type Joined =
  | { status: 'waiting'; role: string }
  | {
      status: 'admitted';
      role: string;
      identity: string;
      url: string;
      token: string;
      viewChoice: boolean;
      adaptive: boolean;
    };

export interface Question {
  id: number;
  body: string;
  mine: boolean;
  shown: boolean;
  answered: boolean;
}

export const mySessions = (f: Fetch, token: string) =>
  rpc<MySession[]>(f, token, 'live_my_sessions');
/** Join, or ask again while waiting: the token comes only once the coach admits them. */
export const join = (f: Fetch, token: string, session: string) =>
  post<Joined>(f, token, '/live/api/join', { session });
export const leave = (f: Fetch, token: string, session: string) =>
  rpc<null>(f, token, 'live_leave', { p_session: session });
export const raiseHand = (f: Fetch, token: string, session: string, up: boolean) =>
  rpc<null>(f, token, 'live_hand', { p_session: session, p_up: up });
export const myHand = (f: Fetch, token: string, session: string) =>
  rpc<boolean>(f, token, 'live_my_hand', { p_session: session });
/** Whether raising a hand is switched on for this session (modules MOD-g4x). */
export const handOn = (f: Fetch, token: string, session: string) =>
  rpc<boolean>(f, token, 'live_hand_on', { p_session: session });
export const ask = (f: Fetch, token: string, session: string, body: string) =>
  rpc<number>(f, token, 'live_ask', { p_session: session, p_body: body });
export const questions = (f: Fetch, token: string, session: string) =>
  rpc<Question[]>(f, token, 'live_questions_for', { p_session: session });

/** Seconds between asks while waiting, and between Q&A refreshes. */
export const WAIT_POLL_MS = 5000;
export const QUESTIONS_POLL_MS = 10000;
export const MAX_QUESTION = 280;

/**
 * Is the session open to join now (FR-3): from 15 minutes before it starts until 30 minutes
 * after it ends, as the database checks.
 */
export function joinable(s: Pick<MySession, 'starts_at' | 'duration_minutes'>, nowMs: number) {
  const start = Date.parse(s.starts_at);
  return nowMs >= start - 15 * 60_000 && nowMs <= start + (s.duration_minutes + 30) * 60_000;
}

/**
 * Data saver starts on for mobile networks and when the phone asks to save data (FR-10); the
 * learner can change it, and the choice is kept on this phone.
 */
export function dataSaverDefault(connection: { type?: string; saveData?: boolean } | undefined) {
  return Boolean(connection?.saveData) || connection?.type === 'cellular';
}

/** The session's settings as the session service sent them: its two switches (§4a). */
export function settingsFor(j: { viewChoice: boolean; adaptive: boolean }): LiveSettings {
  return { ...PLATFORM_DEFAULTS, viewChoice: j.viewChoice, adaptive: j.adaptive };
}

/**
 * The coach's layout (FR-7): the coach studio (LS-4) puts the main camera's name in its
 * participant attribute `main`; until it does, the first camera is the main view.
 */
export function coachMain(attributes: Record<string, string> | undefined, cameras: string[]) {
  const main = attributes?.['main'];
  return main && cameras.includes(main) ? main : (cameras[0] ?? '');
}

/** What to receive now: none while the page is hidden with Data saver on (FR-10). */
export function plan(
  s: LiveSettings,
  cameras: string[],
  main: string,
  choice: LearnerChoice,
  hidden: boolean
): Subscription[] {
  if (hidden && choice.dataSaver) return [];
  return learnerPlan(s, { cameras, coachMain: main }, choice);
}

/** The estimate for each mode over the session's length (FR-2), in whole MB. */
export function estimates(s: LiveSettings, cameras: string[], main: string, minutes: number) {
  const mb = (choice: LearnerChoice) =>
    Math.ceil(
      megabytes(planBitrate(learnerPlan(s, { cameras, coachMain: main }, choice)), minutes)
    );
  return {
    standard: mb({}),
    dataSaver: mb({ dataSaver: true }),
    audioOnly: mb({ audioOnly: true })
  };
}

/** The learner's choice, kept per viewer on this phone (never sent anywhere). */
const KEY = 'live_choice';
export function readChoice(store: Pick<Storage, 'getItem'> | null, fallbackSaver: boolean) {
  try {
    const raw: unknown = JSON.parse(store?.getItem(KEY) ?? 'null');
    if (raw && typeof raw === 'object') {
      const r = raw as Record<string, unknown>;
      return {
        dataSaver: typeof r['dataSaver'] === 'boolean' ? r['dataSaver'] : fallbackSaver,
        audioOnly: r['audioOnly'] === true
      };
    }
  } catch {
    // Private mode or a bad value: the defaults.
  }
  return { dataSaver: fallbackSaver, audioOnly: false };
}
export function saveChoice(
  store: Pick<Storage, 'setItem'> | null,
  c: { dataSaver: boolean; audioOnly: boolean }
) {
  try {
    store?.setItem(KEY, JSON.stringify(c));
  } catch {
    // Nothing to do: the choice still works for this visit.
  }
}
