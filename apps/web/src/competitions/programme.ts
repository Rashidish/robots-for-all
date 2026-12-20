// The programme and stream link blocks (event builder EV-58, EV-k2a; migration 0294): the agenda
// by day, and the organiser's session form checked on the phone before the database checks it
// again.
import { PROGRAMME_LIMITS } from '../../../../packages/events/src/blocks';

export interface Room {
  id: string;
  name: string;
  capacity: number | null;
}
export interface Session {
  id: string;
  title: string;
  about: string | null;
  starts_at: string;
  ends_at: string;
  room_id: string | null;
  room: string | null;
  capacity: number | null;
  speakers: string[];
}
export interface Programme {
  id: string;
  name: string;
  can_edit: boolean;
  programme_on: boolean;
  stream_on: boolean;
  stream_url: string | null;
  rooms: Room[];
  sessions: Session[];
}

/** The day a time falls on, in South Africa (events run there), as YYYY-MM-DD. */
export const dayOf = (iso: string): string =>
  new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Africa/Johannesburg' });

/** Sessions grouped by day, each day in time order (the database sends them in order). */
export function byDay(sessions: readonly Session[]): { day: string; sessions: Session[] }[] {
  const days = new Map<string, Session[]>();
  for (const s of sessions) {
    const d = dayOf(s.starts_at);
    days.set(d, [...(days.get(d) ?? []), s]);
  }
  return [...days].map(([day, list]) => ({ day, sessions: list }));
}

/** "09:00" in South Africa's time. */
export const clock = (iso: string): string =>
  new Date(iso).toLocaleTimeString('en-ZA', {
    timeZone: 'Africa/Johannesburg',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  });

export interface SessionForm {
  id: string | null;
  title: string;
  about: string;
  day: string;
  starts: string;
  ends: string;
  room: string;
  capacity: string;
  speakers: string;
}

export const emptySessionForm = (day = ''): SessionForm => ({
  id: null,
  title: '',
  about: '',
  day,
  starts: '',
  ends: '',
  room: '',
  capacity: '',
  speakers: ''
});

export const formFromSession = (s: Session): SessionForm => ({
  id: s.id,
  title: s.title,
  about: s.about ?? '',
  day: dayOf(s.starts_at),
  starts: clock(s.starts_at),
  ends: clock(s.ends_at),
  room: s.room_id ?? '',
  capacity: s.capacity === null ? '' : String(s.capacity),
  speakers: s.speakers.join(', ')
});

/** Speakers typed with commas between them, blanks left out. */
export const speakerList = (text: string): string[] =>
  text
    .split(',')
    .map((x) => x.trim())
    .filter((x) => x.length > 0);

/** A day and a clock time in South Africa (UTC+2, no daylight saving) as an ISO time. */
export const saTime = (day: string, time: string): string => `${day}T${time}:00+02:00`;

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** What is wrong with the form, as label keys (empty when it can be saved). */
export function sessionProblems(f: SessionForm): string[] {
  const out: string[] = [];
  const title = f.title.trim();
  if (title.length < 2 || title.length > 100) out.push('comp_prog_problem_title');
  if (f.about.length > 500) out.push('comp_prog_problem_about');
  if (!DAY.test(f.day) || !TIME.test(f.starts) || !TIME.test(f.ends))
    out.push('comp_prog_problem_time');
  else if (f.ends <= f.starts) out.push('comp_prog_problem_order');
  if (f.capacity !== '' && !(Number.isInteger(Number(f.capacity)) && Number(f.capacity) >= 1))
    out.push('comp_prog_problem_capacity');
  const speakers = speakerList(f.speakers);
  if (speakers.length > PROGRAMME_LIMITS.speakers) out.push('comp_prog_problem_speakers');
  if (speakers.some((x) => x.length < 2 || x.length > 80)) out.push('comp_prog_problem_speaker');
  return out;
}

/** The form as the database's p argument. */
export const sessionPayload = (f: SessionForm) => ({
  title: f.title.trim(),
  about: f.about.trim(),
  starts_at: saTime(f.day, f.starts),
  ends_at: saTime(f.day, f.ends),
  room: f.room || null,
  capacity: f.capacity === '' ? null : Number(f.capacity),
  speakers: speakerList(f.speakers)
});

/** A stream address the database will take: https, at most 300 letters. */
export const streamOk = (url: string): boolean =>
  url.trim() === '' ||
  (/^https:\/\/[A-Za-z0-9.-]+(:[0-9]+)?(\/\S*)?$/.test(url.trim()) && url.trim().length <= 300);
