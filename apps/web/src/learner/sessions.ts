// Learner sessions on a shared phone (ADR-0013): each learner who signed in on this phone has
// their own 30-day session, kept in IndexedDB (not cookies, so learners never share one). Which
// learner is using the phone right now is kept only for this tab, and ends after 10 idle minutes.

export interface LearnerSession {
  learnerId: string;
  nickname: string;
  avatar: string;
  token: string;
  /** Seconds since 1970. */
  expiresAt: number;
}

export interface SessionStore {
  all(): Promise<LearnerSession[]>;
  put(s: LearnerSession): Promise<void>;
  remove(learnerId: string): Promise<void>;
}

/** The 9 pictures of the picture PIN, in pad order (ADR-0013). */
export const PIN_PICTURES = [
  { id: 'sun', emoji: '☀️' },
  { id: 'moon', emoji: '🌙' },
  { id: 'star', emoji: '⭐' },
  { id: 'tree', emoji: '🌳' },
  { id: 'fish', emoji: '🐟' },
  { id: 'cat', emoji: '🐱' },
  { id: 'ball', emoji: '⚽' },
  { id: 'car', emoji: '🚗' },
  { id: 'apple', emoji: '🍎' }
] as const;

/**
 * The pictures a Junior picture name is made from (access AP-12, AP-c2): the same ids, in the same
 * order, as `picture_name_pictures()` in migration 0399. Not the PIN pictures, so the two steps
 * don't look alike.
 */
export const NAME_PICTURES = [
  { id: 'lion', emoji: '🦁' },
  { id: 'elephant', emoji: '🐘' },
  { id: 'giraffe', emoji: '🦒' },
  { id: 'zebra', emoji: '🦓' },
  { id: 'monkey', emoji: '🐒' },
  { id: 'frog', emoji: '🐸' },
  { id: 'turtle', emoji: '🐢' },
  { id: 'penguin', emoji: '🐧' },
  { id: 'owl', emoji: '🦉' },
  { id: 'butterfly', emoji: '🦋' },
  { id: 'dog', emoji: '🐶' },
  { id: 'snail', emoji: '🐌' }
] as const;

/** A picture name's parts (e.g. owl-frog-0042), or null when it isn't one. */
export function pictureNameParts(name: string): {
  first: (typeof NAME_PICTURES)[number];
  second: (typeof NAME_PICTURES)[number];
  digits: string;
} | null {
  const m = /^([a-z]+)-([a-z]+)-([0-9]{4})$/.exec(name);
  const first = NAME_PICTURES.find((p) => p.id === m?.[1]);
  const second = NAME_PICTURES.find((p) => p.id === m?.[2]);
  return m && first && second ? { first, second, digits: m[3] ?? '' } : null;
}

export const IDLE_MINUTES = 10;

/** Sessions still valid now, most recently used first is the caller's choice; expired ones go. */
export async function liveSessions(store: SessionStore, nowSeconds: number) {
  const all = await store.all();
  const live = all.filter((s) => s.expiresAt > nowSeconds + 60);
  for (const s of all) if (!live.includes(s)) await store.remove(s.learnerId);
  return live.sort((a, b) => a.nickname.localeCompare(b.nickname));
}

/** A class code typed any way ("bcd fgh") as the six capitals the service expects. */
export const cleanCode = (input: string): string => input.replace(/[\s-]/g, '').toUpperCase();
export const validCode = (code: string): boolean => /^[BCDFGHJKLMNPQRSTVWXZ]{6}$/.test(code);

/** IndexedDB store "rfa-learners"; falls back to memory where IndexedDB is blocked. */
export function browserStore(): SessionStore {
  const memory = new Map<string, LearnerSession>();
  const open = (): Promise<IDBDatabase | null> =>
    new Promise((resolve) => {
      try {
        const req = indexedDB.open('rfa-learners', 1);
        req.onupgradeneeded = () =>
          req.result.createObjectStore('sessions', { keyPath: 'learnerId' });
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  const tx = async <T>(
    mode: IDBTransactionMode,
    work: (s: IDBObjectStore) => IDBRequest<T>
  ): Promise<T | null> => {
    const db = await open();
    if (!db) return null;
    return new Promise((resolve) => {
      const req = work(db.transaction('sessions', mode).objectStore('sessions'));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    });
  };
  return {
    async all() {
      const rows = await tx('readonly', (s) => s.getAll() as IDBRequest<LearnerSession[]>);
      return rows ?? [...memory.values()];
    },
    async put(s) {
      memory.set(s.learnerId, s);
      await tx('readwrite', (st) => st.put(s));
    },
    async remove(id) {
      memory.delete(id);
      await tx('readwrite', (st) => st.delete(id));
    }
  };
}

const CURRENT = 'rfa-learner-now';

/** The learner using the phone now (this tab only), or null after 10 idle minutes. */
export function currentLearner(storage: Pick<Storage, 'getItem' | 'removeItem'>, nowMs: number) {
  try {
    const raw = storage.getItem(CURRENT);
    if (!raw) return null;
    const v = JSON.parse(raw) as { id: string; at: number };
    if (nowMs - v.at > IDLE_MINUTES * 60_000) {
      storage.removeItem(CURRENT);
      return null;
    }
    return v.id;
  } catch {
    return null;
  }
}

export function setCurrentLearner(storage: Pick<Storage, 'setItem'>, id: string, nowMs: number) {
  try {
    storage.setItem(CURRENT, JSON.stringify({ id, at: nowMs }));
  } catch {
    // Storage blocked: the learner picks themselves again on the next page.
  }
}

export function clearCurrentLearner(storage: Pick<Storage, 'removeItem'>) {
  try {
    storage.removeItem(CURRENT);
  } catch {
    // Nothing to clear.
  }
}

const DEVICE = 'rfa-device';

/**
 * This phone's random device id (access AP-c3a), sent with each learner sign-in so the sign-in
 * service can limit tries per phone and tell parents about a new device. Made once and kept in the
 * phone's own storage; it names no one and only its hash is kept. Null when storage is blocked
 * (the sign-in still works, without the per-device limit or the notice).
 */
export function deviceId(
  storage: Pick<Storage, 'getItem' | 'setItem'>,
  random: (bytes: Uint8Array<ArrayBuffer>) => Uint8Array = (b) => crypto.getRandomValues(b)
): string | null {
  try {
    const kept = storage.getItem(DEVICE);
    if (kept && /^[0-9a-f]{32}$/.test(kept)) return kept;
    const made = Array.from(random(new Uint8Array(16)), (b) =>
      b.toString(16).padStart(2, '0')
    ).join('');
    storage.setItem(DEVICE, made);
    return made;
  } catch {
    return null;
  }
}
