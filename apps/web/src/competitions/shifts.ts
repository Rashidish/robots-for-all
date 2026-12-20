// The volunteer shifts block (event builder EV-58, EV-k3b; migration 0297): the roster by day, the
// organiser's shift form checked on the phone before the database checks it again, and which
// shifts a staff member could still take.
import { SHIFT_LIMITS } from '../../../../packages/events/src/blocks';
import { clock, dayOf, saTime } from './programme';

export interface ShiftPerson {
  user: string;
  name: string;
}
export interface Shift {
  id: string;
  name: string;
  place: string | null;
  starts_at: string;
  ends_at: string;
  needed: number;
  taken: number;
  mine: boolean;
  /** Who is on it: the organiser only (null for staff). */
  people: ShiftPerson[] | null;
}
export interface Shifts {
  id: string;
  name: string;
  on: boolean;
  can_edit: boolean;
  on_staff: boolean;
  shifts: Shift[];
  staff: ShiftPerson[];
}

/** Shifts grouped by day, in time order (the database sends them in order). */
export function shiftsByDay(list: readonly Shift[]): { day: string; shifts: Shift[] }[] {
  const days = new Map<string, Shift[]>();
  for (const s of list) {
    const d = dayOf(s.starts_at);
    days.set(d, [...(days.get(d) ?? []), s]);
  }
  return [...days].map(([day, shifts]) => ({ day, shifts }));
}

export const placesLeft = (s: Shift): number => Math.max(0, s.needed - s.taken);

const overlaps = (a: Shift, b: Shift) =>
  Date.parse(a.starts_at) < Date.parse(b.ends_at) &&
  Date.parse(b.starts_at) < Date.parse(a.ends_at);

/** Why the caller can't take this shift (a label key), or null when they can. */
export function cannotTake(s: Shift, all: readonly Shift[], now: number): string | null {
  if (s.mine) return null;
  if (Date.parse(s.ends_at) <= now) return 'comp_shift_over';
  if (placesLeft(s) === 0) return 'comp_shift_full';
  if (all.some((o) => o.mine && o.id !== s.id && overlaps(o, s))) return 'comp_shift_clash';
  return null;
}

/** May the caller give the shift up themselves (before it starts)? */
export const mayGiveUp = (s: Shift, now: number): boolean =>
  s.mine && Date.parse(s.starts_at) > now;

/** The staff the organiser could still put on a shift: not on it, not on another at that time. */
export function freeStaff(s: Shift, all: readonly Shift[], staff: readonly ShiftPerson[]) {
  const busy = new Set<string>();
  for (const o of all)
    if (o.id === s.id || overlaps(o, s)) for (const p of o.people ?? []) busy.add(p.user);
  return staff.filter((p) => !busy.has(p.user));
}

/** "08:00–10:00" in South Africa's time. */
export const shiftTimes = (s: Shift): string => `${clock(s.starts_at)}–${clock(s.ends_at)}`;

export interface ShiftForm {
  id: string | null;
  name: string;
  place: string;
  day: string;
  starts: string;
  ends: string;
  needed: string;
}

export const emptyShiftForm = (day = ''): ShiftForm => ({
  id: null,
  name: '',
  place: '',
  day,
  starts: '',
  ends: '',
  needed: '1'
});

export const formFromShift = (s: Shift): ShiftForm => ({
  id: s.id,
  name: s.name,
  place: s.place ?? '',
  day: dayOf(s.starts_at),
  starts: clock(s.starts_at),
  ends: clock(s.ends_at),
  needed: String(s.needed)
});

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** What is wrong with the form, as label keys (empty when it can be saved). */
export function shiftProblems(f: ShiftForm): string[] {
  const out: string[] = [];
  const name = f.name.trim();
  if (name.length < 2 || name.length > 60) out.push('comp_shift_problem_name');
  if (f.place.trim().length > 40) out.push('comp_shift_problem_place');
  if (!DAY.test(f.day) || !TIME.test(f.starts) || !TIME.test(f.ends))
    out.push('comp_prog_problem_time');
  else if (f.ends <= f.starts) out.push('comp_prog_problem_order');
  const n = Number(String(f.needed));
  if (!(Number.isInteger(n) && n >= 1 && n <= SHIFT_LIMITS.needed))
    out.push('comp_shift_problem_needed');
  return out;
}

/** The form as the database's p argument. */
export const shiftPayload = (f: ShiftForm) => ({
  name: f.name.trim(),
  place: f.place.trim(),
  starts_at: saTime(f.day, f.starts),
  ends_at: saTime(f.day, f.ends),
  needed: Number(String(f.needed))
});
