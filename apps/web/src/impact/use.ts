// Device and use counts (impact reporting IR-8a, IR-36 to IR-38; migration 0345). The phone keeps
// a small note in its own storage: the month it was last counted in, whether it was counted as
// active or registered that month, and the lessons and tools counted today. The first time each
// thing happens, one event joins a queue that is sent to /db/ (our own domain) when online, always
// signed out: no session, no cookie, no account id, no device id. The only hint is whether someone
// was signed in on the phone. Nothing here is shown to anyone. Behind the site switch use_counts
// (and the use_counts legal switch the server checks).

export type UseMeasure =
  | 'devices_visited'
  | 'devices_active'
  | 'devices_registered'
  | 'lesson_opens'
  | 'tool_uses'
  | 'learning_actions';

export type Tool =
  'code' | 'simulator' | 'lab' | 'ai_lab' | 'junior' | 'machines' | 'electronics' | 'cyber';

export type LearningAction =
  | 'program_run'
  | 'board_flash'
  | 'board_connect'
  | 'sensor_reading'
  | 'mission_finished'
  | 'circuit_works'
  | 'model_trained';

export interface UseEvent {
  measure: UseMeasure;
  item?: string;
  /** The day it happened (YYYY-MM-DD), so a queued event counts on its own day. */
  day: string;
}

/** What this phone remembers, so each thing counts once (a month, or a day). */
export interface UseNote {
  /** The month the phone was last counted as visited (YYYY-MM). */
  month: string;
  /** Counted as active in `month`. */
  active: boolean;
  /** Counted as registered, once on this phone. */
  registered: boolean;
  /** Someone was seen signed out on this phone (so a later sign-in is a new registration). */
  signedOut: boolean;
  /** The day of `items` (YYYY-MM-DD). */
  day: string;
  /** Lessons and tools counted on `day`, as "lesson:<id>" or "tool:<tool>". */
  items: string[];
}

export const NOTE_KEY = 'rfa-use-note';
export const QUEUE_KEY = 'rfa-use-queue';
/** Kept on the device at most; older ones are dropped (a phone offline for weeks). */
export const QUEUE_MAX = 100;
const BATCH = 20;
/** At most this many lessons and tools noted a day; more are not counted. */
const ITEMS_MAX = 60;

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Today on this device, YYYY-MM-DD. */
export const today = (d = new Date()): string =>
  `${String(d.getFullYear())}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const EMPTY: UseNote = {
  month: '',
  active: false,
  registered: false,
  signedOut: false,
  day: '',
  items: []
};

export function readNote(store: Store | null): UseNote {
  try {
    const v = JSON.parse(store?.getItem(NOTE_KEY) ?? 'null') as Partial<UseNote> | null;
    if (!v || typeof v !== 'object') return { ...EMPTY };
    return {
      month: typeof v.month === 'string' ? v.month : '',
      active: v.active === true,
      registered: v.registered === true,
      signedOut: v.signedOut === true,
      day: typeof v.day === 'string' ? v.day : '',
      items: Array.isArray(v.items) ? v.items.filter((i) => typeof i === 'string') : []
    };
  } catch {
    return { ...EMPTY };
  }
}

function write(store: Store | null, key: string, value: unknown): boolean {
  try {
    store?.setItem(key, JSON.stringify(value));
    return store !== null;
  } catch {
    return false;
  }
}

export function readQueue(store: Store | null): UseEvent[] {
  try {
    const v = JSON.parse(store?.getItem(QUEUE_KEY) ?? '[]') as unknown;
    return Array.isArray(v) ? (v as UseEvent[]) : [];
  } catch {
    return [];
  }
}

function writeQueue(store: Store | null, q: UseEvent[]): void {
  try {
    if (q.length === 0) store?.removeItem(QUEUE_KEY);
    else store?.setItem(QUEUE_KEY, JSON.stringify(q.slice(-QUEUE_MAX)));
  } catch {
    // Storage full or blocked: these just aren't counted.
  }
}

/**
 * Notes what happened on this page load and queues the events that are new: the device visited
 * this month; registered (signed in for the first time on a phone that was seen signed out); and,
 * when a lesson or tool is open, active this month and the lesson or tool today. Nothing is
 * queued where the note can't be kept (blocked storage), so nothing counts twice.
 */
export function noteVisit(
  store: Store | null,
  page: { lesson?: string | null; tool?: Tool | null },
  signedIn: boolean,
  d = new Date()
): UseEvent[] {
  const day = today(d);
  const month = day.slice(0, 7);
  const note = readNote(store);
  const events: UseEvent[] = [];
  if (note.month !== month) {
    events.push({ measure: 'devices_visited', day });
    note.month = month;
    note.active = false;
  }
  if (signedIn && note.signedOut && !note.registered) {
    events.push({ measure: 'devices_registered', day });
    note.registered = true;
  }
  if (!signedIn) note.signedOut = true;
  if (note.day !== day) {
    note.day = day;
    note.items = [];
  }
  const items: [string, UseEvent][] = [];
  if (page.lesson && /^[a-z0-9][a-z0-9-]{0,59}$/.test(page.lesson))
    items.push([`lesson:${page.lesson}`, { measure: 'lesson_opens', item: page.lesson, day }]);
  if (page.tool) items.push([`tool:${page.tool}`, { measure: 'tool_uses', item: page.tool, day }]);
  if (items.length > 0 && !note.active) {
    events.push({ measure: 'devices_active', day });
    note.active = true;
  }
  for (const [key, e] of items) {
    if (note.items.includes(key) || note.items.length >= ITEMS_MAX) continue;
    note.items.push(key);
    events.push(e);
  }
  if (events.length === 0) return [];
  if (!write(store, NOTE_KEY, note)) return [];
  writeQueue(store, [...readQueue(store), ...events]);
  return events;
}

/** A learning action (a program run, a board flashed…): every one counts. */
export function noteAction(store: Store | null, action: LearningAction, d = new Date()): void {
  writeQueue(store, [
    ...readQueue(store),
    { measure: 'learning_actions', item: action, day: today(d) }
  ]);
}

/**
 * The lesson or tool a page is, from its path: /lessons/<id>/ (also under a language, /zu/…),
 * /code/, /code/lab/, /code/junior/ and /junior/, /ai/, and the Machines, Electronics and Cyber
 * topics.
 */
export function pageUse(path: string): { lesson: string | null; tool: Tool | null } {
  const parts = path.split('/').filter(Boolean);
  if (parts.length > 1 && /^[a-z]{2,3}$/.test(parts[0] ?? '') && parts[0] !== 'ai') parts.shift();
  const [a, b] = parts;
  if (a === 'lessons' && b && parts.length === 2) return { lesson: b, tool: null };
  if (a === 'code') {
    if (b === 'lab') return { lesson: null, tool: 'lab' };
    if (b === 'junior') return { lesson: null, tool: 'junior' };
    if (!b) return { lesson: null, tool: 'code' };
  }
  if (a === 'junior') return { lesson: null, tool: 'junior' };
  if (a === 'ai') return { lesson: null, tool: 'ai_lab' };
  if (b && (a === 'machines' || a === 'electronics' || a === 'cyber'))
    return { lesson: null, tool: a };
  return { lesson: null, tool: null };
}

/**
 * Sends the queue in batches, signed out (no Authorization header, no cookies: the /db/ proxy adds
 * only the public key). Sent events leave the queue; on any failure the rest wait for the next try.
 */
export async function sendUse(
  store: Store | null,
  post: typeof fetch,
  signedIn: boolean
): Promise<number> {
  let sent = 0;
  for (;;) {
    const batch = readQueue(store).slice(0, BATCH);
    if (batch.length === 0) return sent;
    let ok: boolean;
    try {
      const r = await post('/db/rest/v1/rpc/count_use', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'omit',
        body: JSON.stringify({ p_events: batch, p_signed_in: signedIn })
      });
      ok = r.ok;
    } catch {
      ok = false;
    }
    if (!ok) return sent;
    writeQueue(store, readQueue(store).slice(batch.length));
    sent += batch.length;
  }
}
