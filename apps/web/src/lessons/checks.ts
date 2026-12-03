// Before-and-after checks (impact reporting IR-5, spec §4.3): marked on the phone, kept on the
// phone per learner and lesson, and sent only as two scores with the learner's answer sheet record.

export const CHECKS_KEY = 'rfa-checks';
/** Scores when no learner is signed in on the phone: shown, never sent. */
export const NOBODY = 'device';
const MAX_LESSONS = 50;

export type Moment = 'before' | 'after';
export interface Scores {
  total: number;
  before?: number;
  after?: number;
}
type All = Record<string, Record<string, Scores>>;
type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** How many answers are right; an unanswered question counts as wrong. */
export const mark = (answers: readonly number[], chosen: readonly (number | null)[]): number =>
  answers.reduce((n, a, i) => n + (chosen[i] === a ? 1 : 0), 0);

const isScore = (v: unknown, total: number) =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= total;

function readAll(store: Store | null): All {
  try {
    const v: unknown = JSON.parse(store?.getItem(CHECKS_KEY) ?? '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as All) : {};
  } catch {
    return {};
  }
}

/** A learner's scores for a lesson, or null; anything malformed reads as nothing. */
export function readScores(store: Store | null, who: string, lesson: string): Scores | null {
  const s = readAll(store)[who]?.[lesson];
  if (!s || !Number.isInteger(s.total) || s.total < 3 || s.total > 5) return null;
  const out: Scores = { total: s.total };
  if (isScore(s.before, s.total)) out.before = s.before as number;
  if (isScore(s.after, s.total)) out.after = s.after as number;
  return out.before === undefined && out.after === undefined ? null : out;
}

/**
 * Keep a score. Doing the check again replaces that moment's score; a new total (the lesson's check
 * changed) starts again. Keeps the latest 50 lessons per learner.
 */
export function saveScore(
  store: Store | null,
  who: string,
  lesson: string,
  moment: Moment,
  score: number,
  total: number
): void {
  if (!store || !isScore(score, total) || total < 3 || total > 5) return;
  const all = readAll(store);
  const before = all[who] ?? {};
  const old = before[lesson]?.total === total ? before[lesson] : undefined;
  // The lesson moves to the end (the latest), and only the latest 50 are kept.
  const entries = Object.entries(before).filter(([k]) => k !== lesson);
  entries.push([lesson, { ...old, total, [moment]: score }]);
  all[who] = Object.fromEntries(entries.slice(-MAX_LESSONS));
  try {
    store.setItem(CHECKS_KEY, JSON.stringify(all));
  } catch {
    // Storage full or blocked: the score is shown but not kept.
  }
}

/** The columns an answer sheet record carries (migration 0041), or none. */
export function checkColumns(
  scores: Scores | null
): { check_total: number; check_before: number | null; check_after: number | null } | object {
  if (!scores) return {};
  return {
    check_total: scores.total,
    check_before: scores.before ?? null,
    check_after: scores.after ?? null
  };
}
