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
  /** The session's own seats; capacity falls back to its room's. */
  own_capacity?: number | null;
  capacity: number | null;
  speakers: string[];
  /** Seats booked (EV-k2b): a count only. */
  booked?: number;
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
  capacity: (s.own_capacity ?? null) === null ? '' : String(s.own_capacity),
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

/** The signed-in adult's tickets for the event and what each has booked (EV-k2b; migration 0295). */
export interface MyBookings {
  passes: { pass: string; ticket: string }[];
  bookings: { session: string; pass: string }[];
}
export const noBookings = (): MyBookings => ({ passes: [], bookings: [] });

/** Seats still free in a session, or null when it takes no bookings (anyone comes along). */
export const seatsLeft = (s: Session): number | null =>
  s.capacity === null ? null : Math.max(0, s.capacity - (s.booked ?? 0));

/**
 * What each of the adult's tickets can do for a session: book (a seat is free and the session
 * isn't over), cancel (it holds a seat), or nothing.
 */
export function ticketChoices(
  s: Session,
  mine: MyBookings,
  now: number
): { pass: string; label: string; booked: boolean; can: boolean }[] {
  if (s.capacity === null || Date.parse(s.ends_at) <= now) return [];
  const left = seatsLeft(s) ?? 0;
  const many = mine.passes.length > 1;
  return mine.passes.map((p, i) => {
    const booked = mine.bookings.some((b) => b.session === s.id && b.pass === p.pass);
    return {
      pass: p.pass,
      label: many ? `${p.ticket} ${i + 1}` : p.ticket,
      booked,
      can: booked || left > 0
    };
  });
}

export interface NowNextSession {
  id: string;
  title: string;
  room: string | null;
  starts_at: string;
  ends_at: string;
}

/** For the big screen: the sessions on now, and the ones starting next (all at the same time). */
export function nowAndNext(
  list: readonly NowNextSession[],
  now: number
): { now: NowNextSession[]; next: NowNextSession[] } {
  const on = list.filter((s) => Date.parse(s.starts_at) <= now && now < Date.parse(s.ends_at));
  const later = list.filter((s) => Date.parse(s.starts_at) > now);
  const first = later[0]?.starts_at;
  return { now: on, next: first ? later.filter((s) => s.starts_at === first) : [] };
}

/**
 * Slots in one go (EV-93, EV-SF-g2b; migration 0455): a run of numbered back-to-back slots
 * (interviews: 10 minutes to start) and, if ticked, one public viewing session, on one day.
 */
export interface SlotsForm {
  title: string;
  day: string;
  from: string;
  to: string;
  minutes: string;
  gap: string;
  room: string;
  capacity: string;
  viewing: boolean;
  viewTitle: string;
  viewFrom: string;
  viewTo: string;
  viewRoom: string;
}
export const emptySlotsForm = (title = '', viewTitle = '', day = ''): SlotsForm => ({
  title,
  day,
  from: '08:00',
  to: '12:00',
  minutes: '10',
  gap: '0',
  room: '',
  capacity: '1',
  viewing: true,
  viewTitle,
  viewFrom: '13:00',
  viewTo: '15:00',
  viewRoom: ''
});

const minutesOf = (time: string): number => {
  const [h = '0', m = '0'] = time.split(':');
  return Number(h) * 60 + Number(m);
};
const whole = (text: string, min: number, max: number): boolean =>
  /^\d+$/.test(text.trim()) && Number(text) >= min && Number(text) <= max;

/** How many slots fit between the two times (as the database counts them). */
export function slotCount(f: SlotsForm): number {
  if (!TIME.test(f.from) || !TIME.test(f.to) || !whole(f.minutes, 5, 120) || !whole(f.gap, 0, 60))
    return 0;
  const span = minutesOf(f.to) - minutesOf(f.from);
  const step = Number(f.minutes) + Number(f.gap);
  return span < Number(f.minutes) ? 0 : Math.floor((span - Number(f.minutes)) / step) + 1;
}

/** What is wrong with the slots form, as label keys (empty when it can be made). */
export function slotsProblems(f: SlotsForm): string[] {
  const out: string[] = [];
  const title = f.title.trim();
  if (title.length < 2 || title.length > 90) out.push('comp_prog_problem_title');
  if (!DAY.test(f.day) || !TIME.test(f.from) || !TIME.test(f.to))
    out.push('comp_prog_problem_time');
  else if (f.to <= f.from) out.push('comp_prog_problem_order');
  if (!whole(f.minutes, 5, 120)) out.push('comp_prog_slots_problem_minutes');
  if (!whole(f.gap, 0, 60)) out.push('comp_prog_slots_problem_gap');
  const n = slotCount(f);
  if (n === 0 && !out.length) out.push('comp_prog_slots_problem_none');
  if (n > 60) out.push('comp_prog_slots_problem_many');
  if (f.capacity !== '' && !whole(f.capacity, 1, 100000)) out.push('comp_prog_problem_capacity');
  if (f.viewing) {
    const vt = f.viewTitle.trim();
    if (vt.length < 2 || vt.length > 100) out.push('comp_prog_problem_title');
    if (!TIME.test(f.viewFrom) || !TIME.test(f.viewTo)) out.push('comp_prog_problem_time');
    else if (f.viewTo <= f.viewFrom) out.push('comp_prog_problem_order');
  }
  return [...new Set(out)];
}

/** The slots form as make_event_session_run's p argument. */
export const slotsPayload = (f: SlotsForm) => ({
  title: f.title.trim(),
  from: saTime(f.day, f.from),
  to: saTime(f.day, f.to),
  minutes: Number(f.minutes),
  gap: Number(f.gap),
  room: f.room || null,
  capacity: f.capacity === '' ? null : Number(f.capacity),
  viewing: f.viewing
    ? {
        title: f.viewTitle.trim(),
        starts_at: saTime(f.day, f.viewFrom),
        ends_at: saTime(f.day, f.viewTo),
        room: f.viewRoom || null
      }
    : null
});
