// The lesson last opened on this phone (brand §5b: the Continue card on the learner's home).
// Only the lesson's id, title and slide number, kept in this browser; nothing about the learner,
// and never sent anywhere. Storage can be missing or blocked: then there is simply no card.

export interface LastLesson {
  id: string;
  title: string;
  /** The slide the learner reached (1-based), when they used the slides view. */
  step?: number;
  steps?: number;
}

const KEY = 'rfa-last-lesson';

type Store = Pick<Storage, 'getItem' | 'setItem'>;

const valid = (v: unknown): v is LastLesson => {
  if (!v || typeof v !== 'object') return false;
  const { id, title, step, steps } = v as Record<string, unknown>;
  const count = (n: unknown) => n === undefined || (Number.isInteger(n) && (n as number) > 0);
  return (
    typeof id === 'string' &&
    /^[a-z0-9-]{1,60}$/.test(id) &&
    typeof title === 'string' &&
    title.length > 0 &&
    title.length <= 200 &&
    count(step) &&
    count(steps) &&
    (step === undefined || (steps !== undefined && (step as number) <= (steps as number)))
  );
};

export function readLastLesson(store: Store | null): LastLesson | null {
  try {
    const raw = store?.getItem(KEY);
    if (!raw) return null;
    const v: unknown = JSON.parse(raw);
    return valid(v) ? v : null;
  } catch {
    return null;
  }
}

/** Remembers the lesson; the slide number is kept when the same lesson is opened again. */
export function saveLastLesson(store: Store | null, lesson: LastLesson): void {
  try {
    const before = readLastLesson(store);
    const next: LastLesson =
      lesson.step === undefined && before?.id === lesson.id && before.step && before.steps
        ? { ...lesson, step: before.step, steps: before.steps }
        : lesson;
    if (valid(next)) store?.setItem(KEY, JSON.stringify(next));
  } catch {
    // Storage is full or blocked: the Continue card just won't show.
  }
}

/** This browser's storage, or null where it is blocked. */
export function browserStorage(): Store | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
