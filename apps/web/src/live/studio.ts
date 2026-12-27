// The coach studio's calls and rules (live sessions spec §3 Thabo, §7, FR-1, FR-3, FR-12 to FR-14,
// FR-18; LS-4b1). Everything goes to our own domain: /db/ for what the database answers as the
// person (migrations 0236 to 0238), /live/api/ for what also touches the media server (remove,
// end, a learner's mic: the session service holds its key). The database checks every call;
// these helpers only shape the requests and the lists the studio shows.
import { estimates, settingsFor, type Joined, type Result } from './learner';
import type { RecordedCode } from './record-code';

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
const rpc = <T>(f: Fetch, token: string, name: string, body: unknown = {}) =>
  post<T>(f, token, `/db/rest/v1/rpc/${name}`, body);

async function read<T>(f: Fetch, token: string, path: string): Promise<Result<T>> {
  try {
    const res = await f(`/db/rest/v1/${path}`, {
      headers: { authorization: `Bearer ${token}`, accept: 'application/json' }
    });
    if (!res.ok) return { ok: false, error: String(res.status) };
    return { ok: true, value: (await res.json()) as T };
  } catch {
    return { ok: false, error: 'offline' };
  }
}

export interface Person {
  identity: string;
  role: 'coach' | 'cohost' | 'learner' | 'observer';
  status: 'waiting' | 'admitted' | 'removed' | 'left';
  name: string | null;
  joined_at: string;
}
export interface Hand {
  identity: string;
  name: string | null;
  up_at: string;
}
export interface StudioQuestion {
  id: number;
  asker: string | null;
  name: string | null;
  body: string;
  shown: boolean;
  answered: boolean;
}
export interface StudioState {
  title: string;
  starts_at: string;
  duration_minutes: number;
  audience: 'class' | 'organisation' | 'public';
  locked: boolean;
  waiting_room: boolean;
  view_choice: boolean;
  adaptive: boolean;
  ended: boolean;
  is_host: boolean;
}
export interface Place {
  id: string;
  name: string;
}

/** The classes and schools the person may schedule for (row-level security picks them). */
export const myClasses = (f: Fetch, token: string) =>
  read<Place[]>(f, token, 'classes?select=id,name&order=name');
export const mySchools = (f: Fetch, token: string) =>
  read<Place[]>(f, token, 'organisations?select=id,name&order=name');

export const studioState = (f: Fetch, token: string, session: string) =>
  rpc<StudioState[]>(f, token, 'live_studio_state', { p_session: session });
export const people = (f: Fetch, token: string, session: string) =>
  rpc<Person[]>(f, token, 'live_people_in', { p_session: session });
export const hands = (f: Fetch, token: string, session: string) =>
  rpc<Hand[]>(f, token, 'live_hands', { p_session: session });
export const handDown = (f: Fetch, token: string, session: string, identity: string | null) =>
  rpc<null>(f, token, 'live_hand_down', { p_session: session, p_identity: identity });
export const studioQuestions = (f: Fetch, token: string, session: string) =>
  rpc<StudioQuestion[]>(f, token, 'live_questions_for', { p_session: session });
export const setQuestion = (
  f: Fetch,
  token: string,
  session: string,
  question: number,
  action: 'show' | 'unshow' | 'answered' | 'hide'
) =>
  rpc<null>(f, token, 'live_question_set', {
    p_session: session,
    p_question: question,
    p_action: action
  });
/** The shared code for an open recording (LS-REC2b): true kept, false not recording, null failed. */
export const recordCode = async (
  f: Fetch,
  token: string,
  session: string,
  m: RecordedCode
): Promise<boolean | null> => {
  const r = await rpc<boolean>(f, token, 'live_recording_code', { p_session: session, p_code: m });
  return r.ok ? r.value === true : null;
};
export const mics = (f: Fetch, token: string, session: string) =>
  rpc<string[]>(f, token, 'live_mics', { p_session: session });
/** Admit some waiting people, or everyone waiting with null. */
export const admit = (f: Fetch, token: string, session: string, identities: string[] | null) =>
  rpc<number>(f, token, 'live_admit', { p_session: session, p_identities: identities });
export const control = (
  f: Fetch,
  token: string,
  session: string,
  action: 'lock' | 'unlock' | 'waiting_on' | 'waiting_off'
) => rpc<string>(f, token, 'live_control', { p_session: session, p_action: action });
export const setSwitches = (
  f: Fetch,
  token: string,
  session: string,
  viewChoice: boolean,
  adaptive: boolean
) =>
  rpc<{ view_choice: boolean; adaptive: boolean }[]>(f, token, 'live_session_set', {
    p_session: session,
    p_view_choice: viewChoice,
    p_adaptive: adaptive
  });
export const cancel = (f: Fetch, token: string, session: string) =>
  rpc<null>(f, token, 'live_cancel', { p_session: session });

/** The host's own join token for the media server (LS-4b2): hosts are always admitted. */
export const joinStudio = (f: Fetch, token: string, session: string) =>
  post<Joined>(f, token, '/live/api/join', { session });

/** Through the session service: it also tells the media server. */
export const remove = (f: Fetch, token: string, session: string, identity: string) =>
  post<{ media: boolean }>(f, token, '/live/api/remove', { session, identity });
export const end = (f: Fetch, token: string, session: string) =>
  post<{ media: boolean }>(f, token, '/live/api/end', { session });
/** Allow or stop one learner's mic; identity null with on false mutes everyone. */
export const mic = (
  f: Fetch,
  token: string,
  session: string,
  identity: string | null,
  on: boolean
) =>
  post<{ media: boolean; changed: number }>(f, token, '/live/api/mic', { session, identity, on });

/** Someone the host may invite as co-host (FR-13): a display name, never an email. */
export interface CohostChoice {
  user_id: string;
  name: string;
  kind: 'staff' | 'coach';
  invited: boolean;
}
export const cohostChoices = (f: Fetch, token: string, session: string) =>
  rpc<CohostChoice[]>(f, token, 'live_cohost_choices', { p_session: session });
export const inviteCohost = (f: Fetch, token: string, session: string, user: string) =>
  rpc<string>(f, token, 'live_control', { p_session: session, p_action: 'cohost', p_user: user });
/** Take the role back: through the session service, which also ends their connection. */
export const uncohost = (f: Fetch, token: string, session: string, user: string) =>
  post<{ media: boolean }>(f, token, '/live/api/uncohost', { session, user });

/**
 * The names switch (FR-23): the class whose names this person may see (null when they are not
 * one of the class's own teachers or coaches), the learner ids behind the identities, and the
 * names from the certificate service (it checks again, asks for a recent sign-in and logs it).
 */
export const namesClass = (f: Fetch, token: string, session: string) =>
  rpc<string | null>(f, token, 'live_names_class', { p_session: session });
export const classLearners = (f: Fetch, token: string, session: string) =>
  rpc<{ identity: string; learner_id: string }[]>(f, token, 'live_class_learners', {
    p_session: session
  });
export const classNames = (f: Fetch, token: string, classId: string) =>
  post<{ names: { learner: string; name: string }[] }>(f, token, '/cert/show-names', {
    class: classId
  });

/** Identity → first name + initial, for the identities the names cover. Kept in memory only. */
export function namesByIdentity(
  learners: readonly { identity: string; learner_id: string }[],
  names: readonly { learner: string; name: string }[]
): Record<string, string> {
  const byLearner = new Map(names.map((n) => [n.learner, n.name]));
  const out: Record<string, string> = {};
  for (const l of learners) {
    const name = byLearner.get(l.learner_id);
    if (name) out[l.identity] = name;
  }
  return out;
}

/**
 * The data-use meter (§7 top bar): about how much each learner has downloaded so far, in whole
 * MB, at Standard and with Data saver, from what the studio is sending now; and the rate per 30
 * minutes. An estimate from the layers' top bitrates, never a measurement of anyone's phone.
 */
export function dataUse(
  switches: { viewChoice: boolean; adaptive: boolean },
  cameras: string[],
  main: string,
  startedAt: number,
  now: number
) {
  const s = settingsFor(switches);
  const minutes = Math.max(0, (now - startedAt) / 60_000);
  const so = estimates(s, cameras, main, minutes);
  const rate = estimates(s, cameras, main, 30);
  return { standard: so.standard, dataSaver: so.dataSaver, per30: rate.standard };
}

/** A phone camera (FR-6): a code waiting to be scanned, or a phone that joined. */
export interface PhoneCam {
  id: number;
  name: string;
  expires_at: string;
  claimed: boolean;
  identity: string | null;
}
export const newCam = (f: Fetch, token: string, session: string, name: string) =>
  rpc<{ id: number; code: string; expires_at: string }[]>(f, token, 'live_cam_new', {
    p_session: session,
    p_name: name
  });
export const camsOf = (f: Fetch, token: string, session: string) =>
  rpc<PhoneCam[]>(f, token, 'live_cams_of', { p_session: session });
/** Through the session service: it also ends the phone's connection. */
export const uncam = (f: Fetch, token: string, session: string, camera: number) =>
  post<{ media: boolean }>(f, token, '/live/api/uncam', { session, camera });

/**
 * The phone's link. The code travels after `#`, so it never reaches a server log or the
 * address the browser sends; the page hands it to the session service itself.
 */
export const camLink = (origin: string, code: string) => `${origin}/live/cam/#c=${code}`;

/** How the studio shows a phone camera: waiting for its scan, live in the room, or offline. */
export function camStatus(
  c: PhoneCam,
  inRoom: readonly string[],
  mediaOn: boolean
): 'waiting' | 'live' | 'offline' | 'joined' {
  if (!c.claimed) return 'waiting';
  if (!mediaOn) return 'joined';
  return c.identity && inRoom.includes(c.identity) ? 'live' : 'offline';
}

/** Seconds between refreshes of the people, hands and questions panels. */
export const STUDIO_POLL_MS = 5000;

/** The studio's lists: who waits, who is in (learners first), and the adults watching. */
export function sortPeople(list: readonly Person[]) {
  const by = (a: Person, b: Person) => a.joined_at.localeCompare(b.joined_at);
  return {
    waiting: list.filter((p) => p.status === 'waiting').sort(by),
    learners: list.filter((p) => p.status === 'admitted' && p.role === 'learner').sort(by),
    adults: list
      .filter((p) => p.status === 'admitted' && p.role !== 'learner' && p.role !== 'coach')
      .sort(by)
  };
}

/** The schedule form (FR-1), as the person filled it in. */
export interface ScheduleForm {
  title: string;
  lessons: string;
  grade: string;
  date: string;
  time: string;
  duration: string;
  max: string;
  audience: 'class' | 'organisation' | 'public';
  place: string;
}

export type ScheduleArgs = {
  p_title: string;
  p_lessons: string[];
  p_grade: number | null;
  p_starts_at: string;
  p_duration: number;
  p_max: number;
  p_audience: 'class' | 'organisation' | 'public';
  p_class: string | null;
  p_org: string | null;
  p_view_choice: boolean;
  p_adaptive: boolean;
};

const LESSON = /^[a-z0-9][a-z0-9-]{1,60}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * Checks the form and builds the database call, or names the field that is wrong (the database
 * checks the same again, and who may host). The date and time are the person's own local time.
 */
export function scheduleArgs(
  form: ScheduleForm,
  nowMs: number
): { ok: true; args: ScheduleArgs } | { ok: false; field: keyof ScheduleForm } {
  const title = form.title.trim().replace(/\s+/g, ' ');
  if (title.length < 3 || title.length > 120) return { ok: false, field: 'title' };
  const lessons = form.lessons
    .split(/[\s,]+/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lessons.length > 5 || lessons.some((l) => !LESSON.test(l)))
    return { ok: false, field: 'lessons' };
  let grade: number | null = null;
  if (form.grade !== '') {
    grade = form.grade === 'R' ? 0 : Number(form.grade);
    if (!Number.isInteger(grade) || grade < 0 || grade > 12) return { ok: false, field: 'grade' };
  }
  const starts = new Date(`${form.date}T${form.time}`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.date) || Number.isNaN(starts.getTime()))
    return { ok: false, field: 'date' };
  if (!/^\d{2}:\d{2}$/.test(form.time) || starts.getTime() < nowMs - 5 * 60_000)
    return { ok: false, field: 'time' };
  const duration = Number(form.duration);
  if (!Number.isInteger(duration) || duration < 15 || duration > 180)
    return { ok: false, field: 'duration' };
  const max = Number(form.max);
  if (!Number.isInteger(max) || max < 1 || max > 200) return { ok: false, field: 'max' };
  if (form.audience !== 'public' && !UUID.test(form.place)) return { ok: false, field: 'place' };
  return {
    ok: true,
    args: {
      p_title: title,
      p_lessons: lessons,
      p_grade: grade,
      p_starts_at: starts.toISOString(),
      p_duration: duration,
      p_max: max,
      p_audience: form.audience,
      p_class: form.audience === 'class' ? form.place : null,
      p_org: form.audience === 'organisation' ? form.place : null,
      p_view_choice: true,
      p_adaptive: true
    }
  };
}

export const schedule = (f: Fetch, token: string, args: ScheduleArgs) =>
  rpc<string>(f, token, 'live_schedule', args);

/** The studio's words for a refusal from the database or the session service. */
export function studioError(error: string): string {
  if (error === 'offline') return 'live_offline';
  if (/not on/.test(error)) return 'live_studio_not_on';
  if (/can't host/.test(error)) return 'live_studio_cant_host';
  if (/start is in the past/.test(error)) return 'live_studio_past';
  if (/live server is full/.test(error)) return 'live_studio_server_full';
  if (/learners in one session here/.test(error)) return 'live_studio_too_many';
  if (/minutes/.test(error) && /at most/.test(error)) return 'live_studio_too_long';
  if (/the most it may run at once/.test(error)) return 'live_studio_at_once';
  if (/has ended/.test(error)) return 'live_ended';
  if (/Not your session/.test(error)) return 'live_studio_not_yours';
  if (/co-host/.test(error)) return 'live_studio_cohost_bad';
  if (/Too many phone cameras/.test(error)) return 'live_studio_phone_too_many';
  if (/recent sign-in/.test(error)) return 'live_studio_names_signin';
  if (/verified/.test(error)) return 'live_studio_names_unverified';
  return 'live_problem';
}
