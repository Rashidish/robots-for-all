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
  /** Signed links to the lesson's pictures, good for an hour (FO-c4a). */
  pictures?: { name: string; url: string }[];
  /** Its published translations (FO-c4b): the words and text, and whether the English changed. */
  translations?: { lang: string; words: Record<string, unknown>; body: string; stale: boolean }[];
}

/**
 * The lesson in one of its languages: the translation's words over the English facts (parts keep
 * their quantities), or the English when there is no such translation.
 */
export function inLanguage(
  lesson: StoredLesson,
  lang: string
): { front: Record<string, unknown>; body: string; lang: string; stale: boolean } {
  const tr = lesson.translations?.find((t) => t.lang === lang);
  if (!tr) return { front: lesson.front, body: lesson.body, lang: 'en', stale: false };
  const w = tr.words;
  const front: Record<string, unknown> = { ...lesson.front };
  for (const key of ['title', 'history', 'outcomes', 'concepts', 'assessment', 'home_question']) {
    if (w[key] !== undefined) front[key] = w[key];
  }
  const parts = Array.isArray(lesson.front['parts'])
    ? (lesson.front['parts'] as Record<string, unknown>[])
    : [];
  const words = Array.isArray(w['parts']) ? (w['parts'] as Record<string, unknown>[]) : [];
  front['parts'] = parts.map((p, i) => {
    const t = words[i];
    if (!t) return p;
    const { substitute, ...rest } = p;
    void substitute;
    return {
      ...rest,
      item: t['item'] ?? p['item'],
      ...(t['substitute'] ? { substitute: t['substitute'] } : {})
    };
  });
  const safety = (lesson.front['safety'] ?? {}) as Record<string, unknown>;
  if (Array.isArray(w['safety_notes'])) front['safety'] = { ...safety, notes: w['safety_notes'] };
  return { front, body: tr.body, lang, stale: tr.stale };
}

export interface Copy {
  member: string;
  id: string;
  lesson: StoredLesson;
  /** The lesson's pictures, kept with it so it opens offline whole. */
  pictures?: Record<string, Blob>;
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
  | { kind: 'lesson'; lesson: StoredLesson; pictures: Record<string, Blob>; offline: boolean }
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
    return fromCopy(await store.get(member, id));
  }
  if (res.status === 401) return { kind: 'signed_out' };
  if (res.status === 404) {
    await store.remove(member, id);
    return { kind: 'not_found' };
  }
  if (!res.ok) {
    return fromCopy(await store.get(member, id));
  }
  const lesson = (await res.json()) as StoredLesson;
  const before = (await store.get(member, id))?.pictures ?? {};
  const pictures: Record<string, Blob> = {};
  for (const p of lesson.pictures ?? []) {
    try {
      const got = await fetcher(p.url);
      if (got.ok) pictures[p.name] = await got.blob();
    } catch {
      // Kept from before, when there was a copy; else shown as its words until next time.
    }
    const kept = before[p.name];
    if (!pictures[p.name] && kept) pictures[p.name] = kept;
  }
  await store.put({ member, id, lesson, pictures });
  return { kind: 'lesson', lesson, pictures, offline: false };
}

const fromCopy = (copy: Copy | undefined): Opened =>
  copy
    ? { kind: 'lesson', lesson: copy.lesson, pictures: copy.pictures ?? {}, offline: true }
    : { kind: 'offline' };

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

/** The pictures as data, for the page (the site's content policy allows data, not blob: links). */
export async function pictureSources(
  pictures: Record<string, Blob>
): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const [name, blob] of Object.entries(pictures)) {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let text = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
      text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    const type = name.endsWith('.webp') ? 'image/webp' : 'image/jpeg';
    out[name] = `data:${type};base64,${btoa(text)}`;
  }
  return out;
}
