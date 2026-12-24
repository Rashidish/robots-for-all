// Hand-ins saved on the phone and sent when there is a connection (submissions spec §4.1, the
// per-learner outbox of ADR-0014). Each hand-in is sent only with its own learner's session, so
// work never lands under someone else on a shared phone. Collect mode (§4.2) uses the same
// outbox under the teacher's own id, sent with the teacher's session. The text items go to the database
// (hand_in), then each file to the files service; both are safe to repeat. A school task
// (SUB-3b2) goes to hand_in_task against its allocation; one the database refuses (the due date
// has passed, the teacher has checked it) stays on the phone with the reason, is tried again
// next time (the teacher may give a second opportunity) and doesn't hold up the others. Collect
// for a school task (SUB-3b3) goes to collect_task, with the same rule.

export interface NoteItem {
  type: 'notes';
  prompt: 'made' | 'tested' | 'improved';
  body: string;
}
export interface SheetItem {
  type: 'answer_sheet';
  sheet_code: string;
}
export interface FileItem {
  type: 'code' | 'photo' | 'file' | 'video';
  position: number;
  /** The file: text for code; photos (SUB-1c) and videos (SUB-6b) as bytes. */
  text?: string;
  bytes?: Uint8Array;
  meta: Record<string, string | boolean | number>;
}

/** A video waits for Wi-Fi unless the learner chose mobile data for it (submissions §3.3). */
export function waitsForWifi(f: FileItem, onMobileData: boolean): boolean {
  return f.type === 'video' && onMobileData && f.meta['mobile_data'] !== true;
}

/** The phone says it is on mobile data (only some browsers can tell; otherwise false). */
export function onMobileData(): boolean {
  const c = (navigator as Navigator & { connection?: { type?: string; saveData?: boolean } })
    .connection;
  return c?.type === 'cellular';
}

/** The x-rfa-video header for a clip: only the fields the files service accepts. */
export function clipHeader(submission: string, f: FileItem): string {
  return JSON.stringify({
    submission,
    position: f.position,
    duration_s: f.meta['duration_s'],
    has_audio: f.meta['has_audio'] === true,
    face_check: f.meta['face_check'],
    source: f.meta['source'],
    ...(typeof f.meta['captured_at'] === 'string' ? { captured_at: f.meta['captured_at'] } : {})
  });
}

/** Collect mode (§4.2, SUB-2b): a teacher hands in for a learner or a team of their class. */
export interface Collected {
  class_id: string;
  /** The learners credited (1–6). */
  learner_ids: string[];
  /** The teacher's "built and working" tick; null when not ticked. */
  built_working: boolean | null;
}

export interface HandIn {
  id: string;
  /** The learner who handed in; for Collect, the teacher's own user id (whose outbox it is). */
  learner_id: string;
  collect?: Collected;
  /** A school task's allocation (SUB-3b2): sent to hand_in_task, or collect_task (SUB-3b3). */
  allocation?: string;
  /** A solved Try it challenge set for the learner's class (TI-c2c2): sent to hand_in_challenge. */
  challenge?: string;
  /** A remote build challenge's team (SUB-4d2): sent to hand_in_competition. */
  team?: string;
  /** One of a project's documents for an event (EV-SF-c2): sent to hand_in_stand_document. */
  document?: StandDocument;
  /** Why the database last refused this school task or challenge, kept to show the learner. */
  refused?: string;
  /** The lesson; empty for a school task without one. */
  lesson: string;
  recorded_at: string;
  items: (NoteItem | SheetItem)[];
  files: FileItem[];
  /** The text part reached the database. */
  textSent: boolean;
  /** Positions of files the files service has. */
  filesSent: number[];
}

/** A project's document handed in before an event (EV-89): its pages are the hand-in's files. */
export interface StandDocument {
  stand: string;
  document: string;
  /** The abstract's words, for the abstract only. */
  abstract: string | null;
  /** The plagiarism declaration ticked, for the declaration only. */
  declared: boolean | null;
}

export interface HandInStore {
  pending(learnerId: string): Promise<HandIn[]>;
  put(h: HandIn): Promise<void>;
  remove(id: string): Promise<void>;
}

/** The hand-in's id: SHA-256 of learner, lesson and time (ADR-0014). */
export async function handInId(learner: string, lesson: string, at: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(['hand-in', learner, lesson, at].join('|'))
  );
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export type SendResult = {
  sent: number;
  left: number;
  signedOut: boolean;
  full: boolean;
};

/** The database's message from a PostgREST error body, or the body itself. */
function refusal(body: string): string {
  try {
    const m = (JSON.parse(body) as { message?: unknown }).message;
    return typeof m === 'string' ? m.slice(0, 200) : body.slice(0, 200);
  } catch {
    return body.slice(0, 200);
  }
}

const json = (token: string) => ({
  authorization: `Bearer ${token}`,
  'content-type': 'application/json'
});

/**
 * Sends one learner's waiting hand-ins. Stops at the first failure and keeps what isn't
 * accepted; a refused session means signing in again; a full store (50 MB) stops the files.
 */
export async function sendHandIns(
  store: HandInStore,
  learnerId: string,
  token: string,
  doFetch: typeof fetch,
  mobileData = false
): Promise<SendResult> {
  const waiting = (await store.pending(learnerId)).filter((h) => h.learner_id === learnerId);
  let sent = 0;
  hand_ins: for (const h of waiting) {
    try {
      if (!h.textSent) {
        const common = {
          p_id: h.id,
          p_lesson: h.lesson,
          p_recorded_at: h.recorded_at,
          p_items: h.items,
          p_files: h.files.length
        };
        const res = h.document
          ? await doFetch('/db/rest/v1/rpc/hand_in_stand_document', {
              method: 'POST',
              headers: json(token),
              body: JSON.stringify({
                p_id: h.id,
                p_stand: h.document.stand,
                p_document: h.document.document,
                p_recorded_at: h.recorded_at,
                p_abstract: h.document.abstract,
                p_declared: h.document.declared,
                p_files: h.files.length
              })
            })
          : h.team
            ? await doFetch('/db/rest/v1/rpc/hand_in_competition', {
                method: 'POST',
                headers: json(token),
                body: JSON.stringify({
                  p_id: h.id,
                  p_team: h.team,
                  p_recorded_at: h.recorded_at,
                  p_items: h.items,
                  p_files: h.files.length
                })
              })
            : h.challenge
              ? await doFetch('/db/rest/v1/rpc/hand_in_challenge', {
                  method: 'POST',
                  headers: json(token),
                  body: JSON.stringify({
                    p_id: h.id,
                    p_challenge: h.challenge,
                    p_recorded_at: h.recorded_at
                  })
                })
              : h.allocation && h.collect
                ? await doFetch('/db/rest/v1/rpc/collect_task', {
                    method: 'POST',
                    headers: json(token),
                    body: JSON.stringify({
                      p_id: h.id,
                      p_allocation: h.allocation,
                      p_learners: h.collect.learner_ids,
                      p_recorded_at: h.recorded_at,
                      p_built_working: h.collect.built_working,
                      p_items: h.items,
                      p_files: h.files.length
                    })
                  })
                : h.allocation
                  ? await doFetch('/db/rest/v1/rpc/hand_in_task', {
                      method: 'POST',
                      headers: json(token),
                      body: JSON.stringify({
                        p_id: h.id,
                        p_allocation: h.allocation,
                        p_recorded_at: h.recorded_at,
                        p_items: h.items,
                        p_files: h.files.length
                      })
                    })
                  : h.collect
                    ? await doFetch('/db/rest/v1/rpc/collect_hand_in', {
                        method: 'POST',
                        headers: json(token),
                        body: JSON.stringify({
                          ...common,
                          p_class: h.collect.class_id,
                          p_learners: h.collect.learner_ids,
                          p_built_working: h.collect.built_working
                        })
                      })
                    : await doFetch('/db/rest/v1/rpc/hand_in', {
                        method: 'POST',
                        headers: json(token),
                        body: JSON.stringify(common)
                      });
        if (res.status === 401 || res.status === 403)
          return { sent, left: waiting.length - sent, signedOut: true, full: false };
        if ((h.allocation || h.challenge || h.team || h.document) && res.status === 400) {
          h.refused = refusal(await res.text());
          await store.put(h);
          continue;
        }
        if (!res.ok) break;
        h.textSent = true;
        delete h.refused;
        await store.put(h);
      }
      for (const f of h.files) {
        if (h.filesSent.includes(f.position)) continue;
        // A video on mobile data waits for Wi-Fi; the hand-in stays on the phone till then.
        if (waitsForWifi(f, mobileData)) continue hand_ins;
        const body = f.bytes ?? new TextEncoder().encode(f.text ?? '');
        const res =
          f.type === 'video'
            ? await doFetch('/files/video', {
                method: 'POST',
                headers: {
                  authorization: `Bearer ${token}`,
                  'x-rfa-video': clipHeader(h.id, f)
                },
                body: body as Uint8Array<ArrayBuffer>
              })
            : await doFetch('/files/upload', {
                method: 'POST',
                headers: {
                  authorization: `Bearer ${token}`,
                  'x-rfa-upload': JSON.stringify({
                    submission: h.id,
                    type: f.type,
                    position: f.position,
                    meta: f.meta
                  })
                },
                body: body as Uint8Array<ArrayBuffer>
              });
        if (res.status === 401 || res.status === 403)
          return { sent, left: waiting.length - sent, signedOut: true, full: false };
        if (res.status === 507)
          return { sent, left: waiting.length - sent, signedOut: false, full: true };
        const why = res.status === 400 ? await res.text() : '';
        const already = /files are in/.test(why);
        // A photo kept with faces while the face blur was off, refused because it is back on
        // (SUB-1c2): it is never sent, and the rest of the hand-in goes on.
        const unblurred = /faces must be blurred/.test(why);
        if (!res.ok && !already && !unblurred) throw new Error('not sent');
        h.filesSent = [...h.filesSent, f.position];
        await store.put(h);
      }
    } catch {
      break; // offline or cut off: try again later
    }
    await store.remove(h.id);
    sent += 1;
  }
  return { sent, left: waiting.length - sent, signedOut: false, full: false };
}

/** IndexedDB store "rfa-hand-ins" (hand-ins keyed by id, found by learner). */
export function browserHandIns(): HandInStore {
  const memory = new Map<string, HandIn>();
  const open = (): Promise<IDBDatabase | null> =>
    new Promise((resolve) => {
      try {
        const req = indexedDB.open('rfa-hand-ins', 1);
        req.onupgradeneeded = () =>
          req.result
            .createObjectStore('hand_ins', { keyPath: 'id' })
            .createIndex('learner', 'learner_id');
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  const run = async <T>(
    mode: IDBTransactionMode,
    work: (s: IDBObjectStore) => IDBRequest<T>
  ): Promise<T | null> => {
    const db = await open();
    if (!db) return null;
    return new Promise((resolve) => {
      const req = work(db.transaction('hand_ins', mode).objectStore('hand_ins'));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    });
  };
  void navigator.storage?.persist?.().catch(() => false);
  return {
    async pending(learnerId) {
      const rows = await run(
        'readonly',
        (s) => s.index('learner').getAll(learnerId) as IDBRequest<HandIn[]>
      );
      return (rows ?? [...memory.values()].filter((h) => h.learner_id === learnerId)).sort((a, b) =>
        a.recorded_at.localeCompare(b.recorded_at)
      );
    },
    async put(h) {
      memory.set(h.id, h);
      await run('readwrite', (s) => s.put(h));
    },
    async remove(id) {
      memory.delete(id);
      await run('readwrite', (s) => s.delete(id));
    }
  };
}
