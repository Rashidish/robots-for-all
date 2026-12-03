// The Junior picture check (impact reporting IR-5b, migration 0042): the teacher records how many of
// a Junior lesson's check missions each learner got right, before the lesson and after it. Saved on
// the phone first and sent when there is a connection, like observations.
import { localQueue, type Queue } from './observations';

export interface JuniorCheck {
  id: string;
  class_id: string;
  learner_id: string;
  lesson_id: string;
  moment: 'before' | 'after';
  total: number;
  score: number;
  checked_on: string;
}

export const JUNIOR_CHECKS_KEY = 'rfa-junior-checks';

export const localJuniorChecks = (
  storage: Pick<Storage, 'getItem' | 'setItem'> | null
): Queue<JuniorCheck> => localQueue<JuniorCheck>(storage, JUNIOR_CHECKS_KEY);

/** The record's id: SHA-256 of what was recorded and when it was saved on the phone. */
export async function juniorCheckId(c: Omit<JuniorCheck, 'id'>, savedAt: string): Promise<string> {
  const text = [
    c.class_id,
    c.learner_id,
    c.lesson_id,
    c.moment,
    c.total,
    c.score,
    c.checked_on,
    savedAt
  ].join('|');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** The latest before and after score per learner (rows newest first, as the page asks for them). */
export function latestScores(
  rows: readonly { learner_id: string; moment: string; score: number; total: number }[],
  total: number
): Map<string, { before?: number; after?: number }> {
  const out = new Map<string, { before?: number; after?: number }>();
  for (const r of rows) {
    if (r.total !== total || (r.moment !== 'before' && r.moment !== 'after')) continue;
    const mine = out.get(r.learner_id) ?? {};
    if (mine[r.moment] === undefined) mine[r.moment] = r.score;
    out.set(r.learner_id, mine);
  }
  return out;
}
