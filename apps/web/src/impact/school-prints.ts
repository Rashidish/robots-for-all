// Formal assessment prints, counted for the school (paper use PU-1, PU-2): a task's learner or
// staff copy, the teacher file, the record sheet and the SA-SAMS capture sheet. The event names the
// school or class it was printed for, never the person; it waits on this device when offline and
// is sent with the signed-in teacher's session (the database checks they are the school's staff
// and keeps only the school). Counted only while the site's "counting" switch is on.
import { estimateSheets, today } from './prints';

export type SchoolPrintKind =
  'task_brief' | 'task_staff' | 'teacher_file' | 'record_sheet' | 'sa_sams_sheet';

export interface SchoolPrint {
  item: string;
  kind: SchoolPrintKind;
  language: string;
  grades: number[];
  day: string;
  sheets: number;
  copies: number;
  /** The school, or one of its classes. */
  org?: string;
  class?: string;
}

export const SCHOOL_QUEUE_KEY = 'rfa-school-print-queue';
const MAX = 100;

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
type Rpc = (fn: string, args: Record<string, unknown>) => Promise<unknown>;

const local = (): Store | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

/** Is counting switched on for this site (set on the account page from the site settings)? */
export const countingOn = (): boolean =>
  typeof document !== 'undefined' && document.querySelector('[data-counting="on"]') !== null;

export function readSchoolQueue(store: Store | null): SchoolPrint[] {
  try {
    const v = JSON.parse(store?.getItem(SCHOOL_QUEUE_KEY) ?? '[]') as unknown;
    return Array.isArray(v) ? (v as SchoolPrint[]) : [];
  } catch {
    return [];
  }
}

function write(store: Store | null, q: SchoolPrint[]) {
  try {
    if (q.length === 0) store?.removeItem(SCHOOL_QUEUE_KEY);
    else store?.setItem(SCHOOL_QUEUE_KEY, JSON.stringify(q.slice(-MAX)));
  } catch {
    // Storage full or blocked: this print just isn't counted.
  }
}

/** Sends what waits, one school or class at a time; what fails waits for the next print. */
export async function sendSchoolQueue(rpc: Rpc, store: Store | null = local()): Promise<number> {
  let sent = 0;
  for (;;) {
    const q = readSchoolQueue(store);
    const first = q[0];
    if (!first) return sent;
    const same = q.filter((e) => e.org === first.org && e.class === first.class).slice(0, 20);
    try {
      await rpc('count_school_prints', {
        p_events: same.map((e) => ({ ...e, org: undefined, class: undefined })),
        p_org: first.org ?? null,
        p_class: first.class ?? null
      });
    } catch {
      return sent;
    }
    // Take the sent ones out (by value: the queue may have grown meanwhile).
    const done = same.map((e) => JSON.stringify(e));
    const rest: SchoolPrint[] = [];
    for (const e of readSchoolQueue(store)) {
      const i = done.indexOf(JSON.stringify(e));
      if (i >= 0) done.splice(i, 1);
      else rest.push(e);
    }
    write(store, rest);
    sent += same.length;
  }
}

/** Counts one formal print (queued, then sent when online). */
export function countSchoolPrint(
  rpc: Rpc,
  e: Omit<SchoolPrint, 'day' | 'language'> & { language?: string },
  store: Store | null = local()
): void {
  if (!countingOn()) return;
  write(store, [
    ...readSchoolQueue(store),
    {
      ...e,
      language: e.language ?? (document.documentElement.lang || 'en'),
      day: today()
    }
  ]);
  if (navigator.onLine) void sendSchoolQueue(rpc, store);
}

/** The sheets an on-screen print copy takes, estimated from its text and pictures. */
export function sheetsOf(el: Element | null): number {
  if (!el) return 1;
  const text = el instanceof HTMLElement ? el.innerText : (el.textContent ?? '');
  return estimateSheets(text.length, el.querySelectorAll('img, svg').length);
}
