// The anonymous print counter (impact reporting IR-2, spec §4.2, §9). Printing or downloading a
// handbook, slides, answer sheet, template or Junior mission sheet adds one event to a queue on this
// device; the queue is sent to /db/ (our own domain) when online, always signed out: no session,
// no cookie, no account id. The only hint of who printed is "learner" or "adult" when someone is
// signed in on this device. Nothing here is shown to anyone.

export type PrintKind =
  | 'handbook'
  | 'slides'
  | 'answer_sheet'
  | 'template'
  | 'mission_sheet'
  | 'moderation_pack'
  | 'badge_poster'
  | 'guide_sheet'
  | 'care_poster'
  | 'pinout_card'
  | 'ai_unplugged'
  | 'newsletter';

export interface PrintEvent {
  item: string;
  kind: PrintKind;
  language: string;
  grades: number[];
  /** The day it was printed (YYYY-MM-DD), so a queued print counts on its own day. */
  day: string;
  /** Sheets of A4 paper in one copy (paper use PU-1); 1 when unknown. */
  sheets?: number;
  /** Copies made; 1 when not asked. */
  copies?: number;
}

export const QUEUE_KEY = 'rfa-print-queue';
/** Kept on the device at most; older ones are dropped (a phone offline for weeks). */
export const QUEUE_MAX = 100;
export const BATCH = 20;

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function readQueue(store: Store | null): PrintEvent[] {
  try {
    const v = JSON.parse(store?.getItem(QUEUE_KEY) ?? '[]') as unknown;
    return Array.isArray(v) ? (v as PrintEvent[]) : [];
  } catch {
    return [];
  }
}

function writeQueue(store: Store | null, q: PrintEvent[]): void {
  try {
    if (q.length === 0) store?.removeItem(QUEUE_KEY);
    else store?.setItem(QUEUE_KEY, JSON.stringify(q.slice(-QUEUE_MAX)));
  } catch {
    // Storage full or blocked: this print just isn't counted.
  }
}

export function queuePrint(store: Store | null, e: PrintEvent): void {
  writeQueue(store, [...readQueue(store), e]);
}

/**
 * "learner" or "adult" when someone is signed in on this device; nothing else. The learner using
 * the phone now is kept in the tab's session storage (learner/sessions.ts), an adult's session in
 * local storage.
 */
export function whoHint(
  store: Store | null,
  session: Pick<Storage, 'getItem'> | null = null
): 'learner' | 'adult' | null {
  try {
    if (session?.getItem('rfa-learner-now')) return 'learner';
    if (store?.getItem('rfa-session')) return 'adult';
  } catch {
    // Blocked storage: no hint.
  }
  return null;
}

/**
 * Sends the queue in batches, signed out (no Authorization header: the /db/ proxy adds only the
 * public key). Sent events leave the queue; on any failure the rest wait for the next try.
 */
export async function sendQueue(
  store: Store | null,
  post: typeof fetch,
  session: Pick<Storage, 'getItem'> | null = null
): Promise<number> {
  let sent = 0;
  const who = whoHint(store, session);
  for (;;) {
    const q = readQueue(store);
    const batch = q.slice(0, BATCH);
    if (batch.length === 0) return sent;
    let ok: boolean;
    try {
      const r = await post('/db/rest/v1/rpc/count_prints', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'omit',
        body: JSON.stringify({ p_events: batch, p_who: who })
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

/** Today's date on this device, YYYY-MM-DD. */
export const today = (d = new Date()): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Characters of running text on one printed A4 page, roughly (11–12 pt with headings). */
export const CHARS_PER_SHEET = 2800;
/** Pictures that fill about one page. */
export const PICTURES_PER_SHEET = 4;

/**
 * An estimate of the A4 sheets a flowing document prints on (paper use PU-1): from its text and
 * pictures, since the browser doesn't say how many pages it printed. 1 to 200.
 */
export function estimateSheets(chars: number, pictures = 0): number {
  const n = Math.ceil(chars / CHARS_PER_SHEET + pictures / PICTURES_PER_SHEET);
  return Math.min(200, Math.max(1, n));
}

/**
 * The pages in a PDF: the page tree's largest /Count, else the page objects ("/Type /Page"; the
 * tree itself is "/Type /Pages"). 1 to 200; 1 when neither can be read.
 */
export function pdfPages(bytes: Uint8Array): number {
  let text = '';
  for (let i = 0; i < bytes.length; i += 8192)
    text += String.fromCharCode(...bytes.subarray(i, i + 8192));
  const counts = [...text.matchAll(/\/Count\s+(\d+)/g)].map((x) => Number(x[1]));
  const n = counts.length
    ? Math.max(...counts)
    : (text.match(/\/Type\s*\/Page(?![s\w])/g) ?? []).length;
  return Math.min(200, Math.max(1, n));
}
