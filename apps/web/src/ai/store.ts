// AI Lab storage (docs/specs/ai-lab.md AI-6, §9): a learner's trainer projects (classes, samples
// and the trained model) are kept on this phone only, in IndexedDB, never uploaded. On a shared
// phone each learner's projects are kept apart (the learner signed in on this tab, or "device"
// when nobody is), and *clear my samples* removes the samples while keeping the model.
import { MAX_CLASSES, readModel, type AiClass, type AiModel, type Sample } from './model';
import { AI_TRAINERS, type AiTrainer } from './trainers';

/** Whose projects these are: a learner id, or DEVICE when nobody is signed in on this tab. */
export const DEVICE = 'device';
/** At most this many projects per learner on a phone; the oldest goes when a new one is saved. */
export const MAX_PROJECTS = 20;
/** At most this many samples per class: plenty to learn from, small on a cheap phone. */
export const MAX_SAMPLES = 50;

export interface AiProject {
  id: string;
  owner: string;
  trainer: AiTrainer;
  classes: AiClass[];
  samples: Sample[];
  model: AiModel | null;
  /** When it was last saved (ms). */
  at: number;
}

export interface AiStore {
  all(): Promise<AiProject[]>;
  put(p: AiProject): Promise<void>;
  remove(id: string): Promise<void>;
}

/** A project read back from storage, checked; null if it isn't one. */
export function readProject(input: unknown): AiProject | null {
  if (typeof input !== 'object' || input === null) return null;
  const p = input as Record<string, unknown>;
  if (typeof p['id'] !== 'string' || typeof p['owner'] !== 'string') return null;
  if (!(AI_TRAINERS as readonly unknown[]).includes(p['trainer'])) return null;
  if (typeof p['at'] !== 'number' || !Array.isArray(p['classes']) || !Array.isArray(p['samples']))
    return null;
  const classes = p['classes'] as AiClass[];
  if (
    classes.length > MAX_CLASSES ||
    !classes.every((c) => typeof c?.id === 'string' && typeof c?.name === 'string')
  )
    return null;
  const samples = (p['samples'] as Sample[]).filter(
    (s) =>
      typeof s?.classId === 'string' &&
      Array.isArray(s.features) &&
      s.features.every((n) => typeof n === 'number' && Number.isFinite(n))
  );
  const model = p['model'] === null ? null : readModel(p['model']);
  if (p['model'] !== null && model === null) return null;
  return {
    id: p['id'],
    owner: p['owner'],
    trainer: p['trainer'] as AiTrainer,
    classes,
    samples,
    model,
    at: p['at']
  };
}

/** One learner's projects on this phone, newest first. */
export async function projectsOf(store: AiStore, owner: string): Promise<AiProject[]> {
  const all = await store.all();
  return all
    .map(readProject)
    .filter((p): p is AiProject => p !== null && p.owner === owner)
    .sort((a, b) => b.at - a.at);
}

/** Keep only the newest MAX_SAMPLES samples of each class. */
export function capSamples(samples: readonly Sample[]): Sample[] {
  const seen = new Map<string, number>();
  const out: Sample[] = [];
  for (const s of [...samples].reverse()) {
    const n = seen.get(s.classId) ?? 0;
    if (n < MAX_SAMPLES) out.push(s);
    seen.set(s.classId, n + 1);
  }
  return out.reverse();
}

/** Save a project; the owner's oldest projects go past MAX_PROJECTS. */
export async function saveProject(store: AiStore, p: AiProject): Promise<void> {
  await store.put({ ...p, samples: capSamples(p.samples) });
  const mine = await projectsOf(store, p.owner);
  for (const old of mine.slice(MAX_PROJECTS)) await store.remove(old.id);
}

/** *Clear my samples* (AI Lab §9): the samples go, the trained model stays. */
export async function clearSamples(store: AiStore, p: AiProject, at: number): Promise<AiProject> {
  const cleared = { ...p, samples: [], at };
  await store.put(cleared);
  return cleared;
}

/** Everything one learner made on this phone goes (when they leave the phone). */
export async function forgetOwner(store: AiStore, owner: string): Promise<void> {
  for (const p of await projectsOf(store, owner)) await store.remove(p.id);
}

const DB = 'rfa-ai-lab';
const STORE = 'projects';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function run<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const req = f(tx.objectStore(STORE));
        tx.oncomplete = () => {
          db.close();
          resolve(req.result as T);
        };
        tx.onerror = () => {
          db.close();
          reject(tx.error);
        };
      })
  );
}

/** The phone's own store (IndexedDB). */
export function browserStore(): AiStore {
  return {
    all: () => run<AiProject[]>('readonly', (s) => s.getAll()),
    put: (p) => run<unknown>('readwrite', (s) => s.put(p)).then(() => undefined),
    remove: (id) => run<unknown>('readwrite', (s) => s.delete(id)).then(() => undefined)
  };
}
