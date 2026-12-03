// Teacher course progress on the phone (teacher PD spec PD-1, PD-4 to PD-6, TPD-1). Everything is
// kept here first, so a course works offline; for a signed-in adult each step is also queued and
// sent to their account when there is a connection (migration 0043).
import { localQueue, type Queue } from '../junior/observations';
import { passes } from './schema';

export const COURSES_KEY = 'rfa-courses';
export const COURSE_OUTBOX_KEY = 'rfa-course-outbox';
/** Every module pass on this phone, in order (the training record, PD-12). */
export const COURSE_RECORD_KEY = 'rfa-course-record';

type Store = Pick<Storage, 'getItem' | 'setItem'>;

export interface Ratings {
  content: number;
  method: number;
  pace: number;
  usefulness: number;
}

export interface CourseState {
  /** Module id → the day it was passed (the latest pass). */
  modules: Record<string, string>;
  /** The best final check so far. */
  final?: { score: number; total: number; on: string };
  /** Feedback given: module ids, and "course" for the end-of-course form. */
  feedback: string[];
  /** The day the practice task reflection was saved (PD-3); the text is not kept here. */
  practice?: string;
  /** The day the 30-day follow-up reflection was saved (PD-11). */
  followUp?: string;
}

/** One module pass in the training record (PD-12); the id is the one sent to the account. */
export interface RecordEntry {
  id: string;
  course: string;
  module: string;
  on: string;
}

function readAll(s: Store | null): Record<string, CourseState> {
  try {
    const v: unknown = JSON.parse(s?.getItem(COURSES_KEY) ?? '{}');
    return v && typeof v === 'object' ? (v as Record<string, CourseState>) : {};
  } catch {
    return {};
  }
}

function writeAll(s: Store | null, all: Record<string, CourseState>): void {
  try {
    s?.setItem(COURSES_KEY, JSON.stringify(all));
  } catch {
    // Storage full or blocked: progress lasts until the page closes.
  }
}

export function readCourse(s: Store | null, course: string): CourseState {
  const c = readAll(s)[course];
  return {
    modules: c && typeof c.modules === 'object' ? { ...c.modules } : {},
    feedback: Array.isArray(c?.feedback) ? [...c.feedback] : [],
    ...(c?.final ? { final: c.final } : {}),
    ...(typeof c?.practice === 'string' ? { practice: c.practice } : {}),
    ...(typeof c?.followUp === 'string' ? { followUp: c.followUp } : {})
  };
}

function update(s: Store | null, course: string, f: (c: CourseState) => void): CourseState {
  const all = readAll(s);
  const c = readCourse(s, course);
  f(c);
  writeAll(s, { ...all, [course]: c });
  return c;
}

/** The training record on this phone, oldest first. */
export function readRecord(s: Store | null): RecordEntry[] {
  try {
    const v: unknown = JSON.parse(s?.getItem(COURSE_RECORD_KEY) ?? '[]');
    return Array.isArray(v) ? (v as RecordEntry[]) : [];
  } catch {
    return [];
  }
}

/** A pass: the course's progress, and a new row in the training record (never replacing one). */
export function passModule(
  s: Store | null,
  course: string,
  module: string,
  on: string,
  id: string = eventId()
): CourseState {
  try {
    s?.setItem(COURSE_RECORD_KEY, JSON.stringify([...readRecord(s), { id, course, module, on }]));
  } catch {
    // Storage full or blocked.
  }
  return update(s, course, (c) => {
    c.modules[module] = on;
  });
}

/**
 * Joins the phone's record with the account's rows (the same ids), newest first; rows from
 * another phone are added.
 */
export function mergeRecord(local: RecordEntry[], account: RecordEntry[]): RecordEntry[] {
  const all = new Map<string, RecordEntry>();
  for (const r of [...local, ...account]) all.set(r.id, r);
  return [...all.values()].sort((a, b) => b.on.localeCompare(a.on) || a.id.localeCompare(b.id));
}

/** The latest pass of a module in another course ("Already completed in …", PD-11). */
export function passedElsewhere(
  record: readonly RecordEntry[],
  course: string,
  module: string
): RecordEntry | null {
  let best: RecordEntry | null = null;
  for (const r of record)
    if (r.module === module && r.course !== course && (!best || r.on > best.on)) best = r;
  return best;
}

/** A course's progress counting shared modules passed in another course (PD-11). */
export function withShared(
  c: CourseState,
  course: string,
  modules: readonly string[],
  record: readonly RecordEntry[]
): CourseState {
  const done = { ...c.modules };
  for (const m of modules) {
    const other = done[m] ? null : passedElsewhere(record, course, m);
    if (other) done[m] = other.on;
  }
  return { ...c, modules: done };
}

export const saveFollowUp = (s: Store | null, course: string, on: string) =>
  update(s, course, (c) => {
    c.followUp = on;
  });

/** The 30-day follow-up (PD-11) is due 30 days after the practice reflection, until given. */
export function followUpDue(c: CourseState, today: string): boolean {
  if (!c.practice || c.followUp) return false;
  const days = (Date.parse(today) - Date.parse(c.practice)) / 86_400_000;
  return days >= 30;
}

/** Keeps the best final check (a retry that does worse doesn't undo a pass). */
export const recordFinal = (
  s: Store | null,
  course: string,
  score: number,
  total: number,
  on: string
) =>
  update(s, course, (c) => {
    const best = c.final;
    if (!best || score / total > best.score / best.total) c.final = { score, total, on };
  });

export const giveFeedback = (s: Store | null, course: string, about: string) =>
  update(s, course, (c) => {
    if (!c.feedback.includes(about)) c.feedback.push(about);
  });

export const savePractice = (s: Store | null, course: string, on: string) =>
  update(s, course, (c) => {
    c.practice = on;
  });

/** Words in a reflection, as the database counts them (at most 300, PD-3). */
export const wordCount = (text: string): number => {
  const t = text.trim();
  return t === '' ? 0 : t.split(/\s+/).length;
};
export const MAX_REFLECTION_WORDS = 300;

/** What a course's certificate still needs, as far as this phone knows (PD-7). */
export function certificateNeeds(
  modules: readonly string[],
  c: CourseState
): ('modules' | 'final' | 'feedback' | 'practice')[] {
  return [
    ...(nextModule(modules, c) === null ? [] : (['modules'] as const)),
    ...(finalPassed(c) ? [] : (['final'] as const)),
    ...(c.feedback.includes('course') ? [] : (['feedback'] as const)),
    ...(c.practice ? [] : (['practice'] as const))
  ];
}

/** The first module not yet passed, or null when all are. */
export const nextModule = (modules: readonly string[], c: CourseState): string | null =>
  modules.find((m) => !c.modules[m]) ?? null;

/** Notional hours done (PD-6): the minutes of passed modules, in hours to one decimal. */
export function hoursDone(minutes: Readonly<Record<string, number>>, c: CourseState): number {
  const total = Object.keys(c.modules).reduce((n, m) => n + (minutes[m] ?? 0), 0);
  return Math.round((total / 60) * 10) / 10;
}

export const finalPassed = (c: CourseState): boolean =>
  c.final !== undefined && passes(c.final.score, c.final.total);

/** Questions for one try at the final check: `count` from the bank, shuffled by `random`. */
export function pickQuestions<T>(bank: readonly T[], count: number, random = Math.random): T[] {
  const a = [...bank];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j] as T, a[i] as T];
  }
  return a.slice(0, count);
}

/** One step waiting to be sent to the teacher's account. */
export type CourseEvent =
  | { id: string; kind: 'module'; course: string; module: string; on: string }
  | { id: string; kind: 'final'; course: string; score: number; total: number; on: string }
  | {
      id: string;
      kind: 'feedback';
      course: string;
      module: string | null;
      ratings: Ratings;
      comment: string;
      on: string;
    }
  | {
      id: string;
      kind: 'reflection';
      course: string;
      text: string;
      on: string;
      /** Missing on events queued before follow-ups existed: a practice reflection. */
      reflection?: 'practice' | 'follow_up';
    };

export const courseOutbox = (s: Store | null): Queue<CourseEvent> =>
  localQueue<CourseEvent>(s, COURSE_OUTBOX_KEY);

/** A random id for an event (sending it twice is harmless). */
export const eventId = (): string =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
    b.toString(16).padStart(2, '0')
  ).join('');

/** The database call for an event (migration 0043). */
export function eventCall(e: CourseEvent): { fn: string; args: Record<string, unknown> } {
  if (e.kind === 'module')
    return {
      fn: 'record_module_pass',
      args: { p_id: e.id, p_course: e.course, p_module: e.module, p_on: e.on }
    };
  if (e.kind === 'final')
    return {
      fn: 'record_final_check',
      args: { p_id: e.id, p_course: e.course, p_score: e.score, p_total: e.total, p_on: e.on }
    };
  if (e.kind === 'reflection')
    return {
      fn: 'give_reflection',
      args: {
        p_id: e.id,
        p_course: e.course,
        p_kind: e.reflection ?? 'practice',
        p_body: e.text,
        p_on: e.on
      }
    };
  return {
    fn: 'give_course_feedback',
    args: {
      p_id: e.id,
      p_course: e.course,
      p_module: e.module,
      p_content: e.ratings.content,
      p_method: e.ratings.method,
      p_pace: e.ratings.pace,
      p_usefulness: e.ratings.usefulness,
      p_comment: e.comment.trim() || null,
      p_on: e.on
    }
  };
}
