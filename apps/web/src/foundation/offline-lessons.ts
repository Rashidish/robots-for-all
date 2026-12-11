// Foundation lessons on the phone (foundations FO-12, FO-13; ADR-0028). A member's opened
// lessons are kept in IndexedDB under that member, never in the service worker's shared cache, so
// another learner on the same phone never sees them. At each connection the lesson store says which
// lessons the member may still open, and the rest are deleted: a member who left the foundation,
// or a lesson taken back or removed, is gone from the phone.

export interface StoredLesson {
  id: string;
  foundation: string;
  front: Record<string, unknown>;
  body: string;
  updated_at: string;
}

export interface Copy {
  member: string;
  id: string;
  lesson: StoredLesson;
}

export interface CopyStore {
  get(member: string, id: string): Promise<Copy | undefined>;
  put(copy: Copy): Promise<void>;
  /** Every copy kept for this member. */
  all(member: string): Promise<Copy[]>;
  remove(member: string, id: string): Promise<void>;
}

/** A store in memory, for tests. */
export function memoryCopies(): CopyStore {
  const copies = new Map<string, Copy>();
  const key = (member: string, id: string) => `${member}|${id}`;
  return {
    get: (member, id) => Promise.resolve(copies.get(key(member, id))),
    put: (c) => {
      copies.set(key(c.member, c.id), c);
      return Promise.resolve();
    },
    all: (member) => Promise.resolve([...copies.values()].filter((c) => c.member === member)),
    remove: (member, id) => {
      copies.delete(key(member, id));
      return Promise.resolve();
    }
  };
}

const DB = 'rfa-foundation-lessons';

/** The phone's store (IndexedDB), keyed by member and lesson. */
export function browserCopies(): CopyStore {
  const open = () =>
    new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => {
        const store = req.result.createObjectStore('copies', { keyPath: ['member', 'id'] });
        store.createIndex('member', 'member');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('IndexedDB'));
    });
  const run = async <T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>) => {
    const db = await open();
    try {
      return await new Promise<T>((resolve, reject) => {
        const req = work(db.transaction('copies', mode).objectStore('copies'));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error ?? new Error('IndexedDB'));
      });
    } finally {
      db.close();
    }
  };
  return {
    get: (member, id) => run<Copy | undefined>('readonly', (s) => s.get([member, id])),
    put: async (c) => {
      await run('readwrite', (s) => s.put(c));
    },
    all: (member) => run<Copy[]>('readonly', (s) => s.index('member').getAll(member)),
    remove: async (member, id) => {
      await run('readwrite', (s) => s.delete([member, id]));
    }
  };
}

export type Opened =
  | { kind: 'lesson'; lesson: StoredLesson; offline: boolean }
  | { kind: 'not_found' }
  | { kind: 'offline' }
  | { kind: 'signed_out' };

/**
 * Opens a lesson for a member: from the lesson store when there is a connection (keeping a copy),
 * else the phone's copy. "Not found" from the store deletes any copy (FO-13).
 */
export async function openLesson(
  id: string,
  member: string,
  token: string,
  store: CopyStore,
  fetcher: typeof fetch
): Promise<Opened> {
  let res: Response;
  try {
    res = await fetcher(`/lesson-store/lesson/${id}`, {
      headers: { authorization: `Bearer ${token}`, accept: 'application/json' }
    });
  } catch {
    const copy = await store.get(member, id);
    return copy ? { kind: 'lesson', lesson: copy.lesson, offline: true } : { kind: 'offline' };
  }
  if (res.status === 401) return { kind: 'signed_out' };
  if (res.status === 404) {
    await store.remove(member, id);
    return { kind: 'not_found' };
  }
  if (!res.ok) {
    const copy = await store.get(member, id);
    return copy ? { kind: 'lesson', lesson: copy.lesson, offline: true } : { kind: 'offline' };
  }
  const lesson = (await res.json()) as StoredLesson;
  await store.put({ member, id, lesson });
  return { kind: 'lesson', lesson, offline: false };
}

/** Deletes the member's copies the lesson store no longer lists for them (FO-13). */
export async function prune(
  member: string,
  token: string,
  store: CopyStore,
  fetcher: typeof fetch
): Promise<number> {
  let res: Response;
  try {
    res = await fetcher('/lesson-store/mine', {
      headers: { authorization: `Bearer ${token}`, accept: 'application/json' }
    });
  } catch {
    return 0;
  }
  if (!res.ok) return 0;
  const mine = new Set(((await res.json()) as { id: string }[]).map((l) => l.id));
  const gone = (await store.all(member)).filter((c) => !mine.has(c.id));
  for (const c of gone) await store.remove(member, c.id);
  return gone.length;
}
