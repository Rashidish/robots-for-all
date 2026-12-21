// Boards by type and distinct boards (impact reporting IR-8c, IR-39 and IR-40). A flash or a
// connection queues one event with the board type (micro:bit V1 or V2, Pico, ESP32) and, for a
// micro:bit flash, the robot profile whose driver went onto it. When the board's ID can be read
// (as Meet your board does), the phone scrambles it with this month's code from the server and
// sends only the scrambled value, once a month per board; the ID itself never leaves the phone.
// The server forgets the scrambled values and the code when the month ends (migration 0346).
// Sent signed out like the other use counts, and only while the page carries UseCounts' marker.

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export type Controller = 'microbit-v1' | 'microbit-v2' | 'pico' | 'esp32';

export interface BoardEvent {
  kind: 'flash' | 'connect';
  controller: Controller;
  /** The robot profile's driver flashed onto a micro:bit. */
  profile?: string;
  /** Whether the expansion board's chip was found on a live connection. */
  confirmed?: boolean;
  /** The board's ID scrambled with this month's code. */
  scrambled?: string;
  /** The month the event was queued ('YYYY-MM'); a scrambled value from another month is dropped. */
  month: string;
}

interface BoardNote {
  month: string;
  code: string | null;
  /** Scrambled values (with profile) already sent this month. */
  sent: string[];
}

export const BOARD_NOTE_KEY = 'rfa-board-note';
export const BOARD_QUEUE_KEY = 'rfa-board-queue';
export const QUEUE_MAX = 100;
const SENT_MAX = 50;
const BATCH = 20;

const monthOf = (d = new Date()): string => d.toISOString().slice(0, 7);

function read<T>(store: Store | null, key: string): T | null {
  try {
    const raw = store?.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function write(store: Store | null, key: string, value: unknown): void {
  try {
    store?.setItem(key, JSON.stringify(value));
  } catch {
    // A full or blocked store just means this one isn't counted.
  }
}

export function readBoardQueue(store: Store | null): BoardEvent[] {
  const q = read<unknown>(store, BOARD_QUEUE_KEY);
  return Array.isArray(q) ? (q as BoardEvent[]) : [];
}

/** The board's ID scrambled with the month's code: the first 32 hex characters of SHA-256. */
export async function scramble(code: string, controller: Controller, id: string): Promise<string> {
  const bytes = new TextEncoder().encode(`${code}:${controller}:${id.toUpperCase()}`);
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(hash.slice(0, 16), (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Queues one board event. With the board's ID and the month's code, it adds the scrambled value
 * the first time this month only. Returns the queued event (null when storage is blocked).
 */
export async function noteBoard(
  store: Store | null,
  ev: {
    kind: 'flash' | 'connect';
    controller: Controller;
    profile?: string;
    confirmed?: boolean;
    id?: string | null;
  },
  monthCode: () => Promise<string | null>,
  d = new Date()
): Promise<BoardEvent | null> {
  if (!store) return null;
  const month = monthOf(d);
  const event: BoardEvent = { kind: ev.kind, controller: ev.controller, month };
  // A micro:bit's profile: the driver flashed onto it, or its chip found on a live connection
  // (IR-8c2). A plain connection carries none.
  const profile =
    ev.controller.startsWith('microbit') && (ev.kind === 'flash' || ev.confirmed === true)
      ? ev.profile
      : undefined;
  if (profile) {
    event.profile = profile;
    event.confirmed = ev.confirmed === true;
  }
  if (ev.id) {
    const saved = read<BoardNote>(store, BOARD_NOTE_KEY);
    const note: BoardNote =
      saved && saved.month === month && Array.isArray(saved.sent)
        ? saved
        : { month, code: null, sent: [] };
    if (!note.code) {
      try {
        note.code = await monthCode();
      } catch {
        note.code = null;
      }
    }
    if (note.code && /^[0-9a-f]{32}$/.test(note.code)) {
      const scrambled = await scramble(note.code, ev.controller, ev.id);
      const key = `${scrambled}:${profile ?? ''}:${event.confirmed ? 1 : 0}`;
      if (!note.sent.includes(key)) {
        event.scrambled = scrambled;
        note.sent = [...note.sent, key].slice(-SENT_MAX);
      }
    }
    write(store, BOARD_NOTE_KEY, note);
  }
  write(store, BOARD_QUEUE_KEY, [...readBoardQueue(store), event].slice(-QUEUE_MAX));
  return event;
}

/** Sends the queue in batches; a scrambled value from an earlier month is left out. */
export async function sendBoards(
  store: Store | null,
  post: typeof fetch,
  d = new Date()
): Promise<number> {
  let sent = 0;
  const month = monthOf(d);
  for (;;) {
    const batch = readBoardQueue(store).slice(0, BATCH);
    if (batch.length === 0) return sent;
    const events = batch.map(({ month: m, scrambled, ...rest }) =>
      m === month && scrambled ? { ...rest, scrambled } : rest
    );
    let ok: boolean;
    try {
      const r = await post('/db/rest/v1/rpc/count_boards', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'omit',
        body: JSON.stringify({ p_events: events })
      });
      ok = r.ok;
    } catch {
      ok = false;
    }
    if (!ok) return sent;
    write(store, BOARD_QUEUE_KEY, readBoardQueue(store).slice(batch.length));
    sent += batch.length;
  }
}

/** This month's code from the server, signed out; null while the counts are switched off. */
export async function fetchMonthCode(post: typeof fetch): Promise<string | null> {
  const r = await post('/db/rest/v1/rpc/board_month_code', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    credentials: 'omit',
    body: '{}'
  });
  if (!r.ok) return null;
  const code: unknown = await r.json();
  return typeof code === 'string' ? code : null;
}

/** A micro:bit's type from a USB connection that can tell its version. */
export function microbitType(link: unknown): Controller {
  try {
    const v = (link as { getBoardVersion?: () => string }).getBoardVersion?.();
    return v === 'V1' ? 'microbit-v1' : 'microbit-v2';
  } catch {
    return 'microbit-v2';
  }
}

let timer: ReturnType<typeof setTimeout> | null = null;

/** For the components: counts a flash or connection in the background, sent 30 seconds later. */
export function countBoard(ev: {
  kind: 'flash' | 'connect';
  controller: Controller;
  profile?: string;
  confirmed?: boolean;
  id?: string | null;
}): void {
  if (typeof document === 'undefined' || !document.querySelector('[data-use-counts]')) return;
  let store: Store | null = null;
  try {
    store = window.localStorage;
  } catch {
    return;
  }
  const post = (...a: Parameters<typeof fetch>) => fetch(...a);
  const online = () => navigator.onLine;
  void noteBoard(store, ev, () => (online() ? fetchMonthCode(post) : Promise.resolve(null)))
    .then(() => {
      if (timer !== null) return;
      timer = setTimeout(() => {
        timer = null;
        if (online()) void sendBoards(store, post);
      }, 30_000);
    })
    .catch(() => undefined);
}

/** A micro:bit's ID from a USB connection, as upper-case hex (as the board register reads it). */
export function microbitId(link: unknown): string | null {
  try {
    const id = (link as { getDeviceId?: () => number }).getDeviceId?.();
    return typeof id === 'number' && Number.isSafeInteger(id) && id > 0
      ? id.toString(16).toUpperCase().padStart(8, '0')
      : null;
  } catch {
    return null;
  }
}

/** For a connected micro:bit: its type and ID read while it is connected, then counted. */
export function countMicrobit(kind: 'flash' | 'connect', link: unknown, profile?: string): void {
  countBoard({
    kind,
    controller: microbitType(link),
    id: microbitId(link),
    ...(profile ? { profile } : {})
  });
}
