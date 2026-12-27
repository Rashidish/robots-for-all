// Replay (docs/specs/nuggets.md NG-16): the weekly Nugget, the same for everyone in the country,
// and an optional clock for playing a level again against your own best time. Both work offline:
// the week is worked out on the phone from South African time, and best times stay on the phone.

/** South Africa keeps UTC+2 all year (no summer time). */
const SA_OFFSET_MS = 2 * 60 * 60 * 1000;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
/** Monday 5 January 2026, 00:00 in South Africa: week 0. */
const FIRST_MONDAY_MS = Date.UTC(2026, 0, 5) - SA_OFFSET_MS;

/** The week number in South Africa: it turns over at midnight between Sunday and Monday. */
export function weekNumber(nowMs: number): number {
  return Math.floor((nowMs - FIRST_MONDAY_MS) / WEEK_MS);
}

/** A prime step, so the weekly Nugget moves around the list instead of to its neighbour. */
const STEP = 7919;

/**
 * The weekly Nugget (NG-16): the same id on every phone in a week, whatever order the ids come in.
 * Null when there are none.
 */
export function weeklyNugget(ids: readonly string[], nowMs: number): string | null {
  if (ids.length === 0) return null;
  const sorted = [...new Set(ids)].sort();
  const n = sorted.length;
  const i = (((weekNumber(nowMs) * STEP) % n) + n) % n;
  return sorted[i] ?? null;
}

export const TIMES_KEY = 'rfa-nugget-times';

type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** Best times (in milliseconds) kept on this phone, by Nugget id; anything broken is left out. */
export function readTimes(storage: Store | null): Record<string, number> {
  try {
    const raw = storage?.getItem(TIMES_KEY);
    const all = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    return Object.fromEntries(
      Object.entries(all).filter(
        (e): e is [string, number] => typeof e[1] === 'number' && e[1] > 0 && Number.isFinite(e[1])
      )
    );
  } catch {
    return {};
  }
}

/** Records a finished timed try and returns the best time for the Nugget. */
export function recordTime(storage: Store | null, id: string, ms: number): number {
  const all = readTimes(storage);
  const best = all[id] === undefined ? ms : Math.min(all[id], ms);
  try {
    storage?.setItem(TIMES_KEY, JSON.stringify({ ...all, [id]: best }));
  } catch {
    // Storage full or blocked: the time still shows for this visit.
  }
  return best;
}

/** A time for people to read: seconds with one decimal under a minute, else minutes and seconds. */
export function timeWords(ms: number): { minutes: number; seconds: string } {
  const tenths = Math.round(ms / 100);
  const minutes = Math.floor(tenths / 600);
  const rest = tenths - minutes * 600;
  return {
    minutes,
    seconds: minutes > 0 ? String(Math.floor(rest / 10)).padStart(2, '0') : (rest / 10).toFixed(1)
  };
}
