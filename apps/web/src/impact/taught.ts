// "I taught this to N learners" (impact reporting IR-2, §4.2, §5.3): checks, the call's arguments,
// and a small queue on this device for when the teacher is offline.

export interface Taught {
  lesson: string;
  learners: number;
  /** YYYY-MM-DD, the day it was taught. */
  on: string;
  grade: number | null;
  province: string | null;
  /** The class's girls and boys: signed-out teachers only (§5.3). */
  girls: number | null;
  boys: number | null;
  signedIn: boolean;
}

export const TAUGHT_QUEUE = 'rfa-taught-queue';
const MAX = 20;

/** Problems (keys of interface words) before sending. */
export function taughtProblems(t: Taught): string[] {
  const whole = (n: number | null, lo: number) =>
    n === null || (Number.isInteger(n) && n >= lo && n <= 500);
  if (!whole(t.learners, 1) || !whole(t.girls, 0) || !whole(t.boys, 0)) return ['taught_error'];
  if ((t.girls ?? 0) + (t.boys ?? 0) > t.learners) return ['taught_too_many'];
  return [];
}

/** Arguments for record_taught; a signed-in teacher's record never carries girls and boys. */
export function taughtArgs(t: Taught): Record<string, unknown> {
  return {
    p_lesson: t.lesson,
    p_learners: t.learners,
    p_on: t.on || null,
    p_grade: t.grade,
    p_province: t.province,
    p_girls: t.signedIn ? null : t.girls,
    p_boys: t.signedIn ? null : t.boys
  };
}

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function readTaught(store: Store | null): Taught[] {
  try {
    const v = JSON.parse(store?.getItem(TAUGHT_QUEUE) ?? '[]') as unknown;
    return Array.isArray(v) ? (v as Taught[]) : [];
  } catch {
    return [];
  }
}

export function writeTaught(store: Store | null, q: Taught[]): void {
  try {
    if (q.length === 0) store?.removeItem(TAUGHT_QUEUE);
    else store?.setItem(TAUGHT_QUEUE, JSON.stringify(q.slice(-MAX)));
  } catch {
    // Storage blocked: nothing kept.
  }
}

/** A number field's value, or null when empty. */
export const numberOrNull = (v: FormDataEntryValue | null): number | null => {
  const s = String(v ?? '').trim();
  return s === '' ? null : Number(s);
};
