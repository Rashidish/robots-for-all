// Guide counts (guides spec GD-12, migration 0269): finding the hard parts of a tool without
// trackers. Opening, finishing or skipping a guide queues one event on this device, and the queue
// is sent to /db/ (our own domain) when online, always signed out: no session, no cookie, no
// account id, no language, no day (only the month). Nobody is linked to a count; the back office
// sees counts of 10 or more only. Behind the guides module's sub-switch guides_counts.

export type GuideEvent = 'opened' | 'completed' | 'skipped';

export interface GuideCount {
  tool: string;
  /** The guide's file id in the tool, e.g. "add-part". */
  guide: string;
  /** The step in the guide's file, from 1. */
  step: number;
  event: GuideEvent;
  /** The month it happened (YYYY-MM), so a queued event counts in its own month. */
  month: string;
}

export const COUNTS_KEY = 'rfa-guide-counts';
/** Kept on the device at most; older ones are dropped (a phone offline for weeks). */
export const COUNTS_MAX = 100;
const BATCH = 20;

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function readCounts(store: Store | null): GuideCount[] {
  try {
    const v = JSON.parse(store?.getItem(COUNTS_KEY) ?? '[]') as unknown;
    return Array.isArray(v) ? (v as GuideCount[]) : [];
  } catch {
    return [];
  }
}

function writeCounts(store: Store | null, q: GuideCount[]): void {
  try {
    if (q.length === 0) store?.removeItem(COUNTS_KEY);
    else store?.setItem(COUNTS_KEY, JSON.stringify(q.slice(-COUNTS_MAX)));
  } catch {
    // Storage full or blocked: this one just isn't counted.
  }
}

/** This month on this device, YYYY-MM. */
export const thisMonth = (d = new Date()): string =>
  `${String(d.getFullYear())}-${String(d.getMonth() + 1).padStart(2, '0')}`;

export function queueCount(store: Store | null, count: Omit<GuideCount, 'month'>, d?: Date): void {
  writeCounts(store, [...readCounts(store), { ...count, month: thisMonth(d) }]);
}

/**
 * Sends the queue in batches, signed out (no Authorization header, no cookies: the /db/ proxy adds
 * only the public key). Sent events leave the queue; on any failure the rest wait for the next try.
 */
export async function sendCounts(store: Store | null, post: typeof fetch): Promise<number> {
  let sent = 0;
  for (;;) {
    const batch = readCounts(store).slice(0, BATCH);
    if (batch.length === 0) return sent;
    let ok: boolean;
    try {
      const r = await post('/db/rest/v1/rpc/count_guide_events', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'omit',
        body: JSON.stringify({ p_events: batch })
      });
      ok = r.ok;
    } catch {
      ok = false;
    }
    if (!ok) return sent;
    writeCounts(store, readCounts(store).slice(batch.length));
    sent += batch.length;
  }
}

/** The device's local storage, or null where it's blocked. */
function localStore(): Store | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

let listening = false;
let sending = false;
let again = false;

/** Sends the device's queue, one send at a time, so no event goes twice. */
function flush(store: Store | null): void {
  if (sending) {
    again = true;
    return;
  }
  sending = true;
  void sendCounts(store, (...a) => fetch(...a)).finally(() => {
    sending = false;
    if (again) {
      again = false;
      if (navigator.onLine) flush(store);
    }
  });
}

/** Counts one guide event on this device and sends the queue when online (GuideHelp). */
export function countGuide(count: Omit<GuideCount, 'month'>): void {
  const store = localStore();
  queueCount(store, count);
  if (!listening) {
    listening = true;
    window.addEventListener('online', () => flush(store));
  }
  if (navigator.onLine) flush(store);
}
