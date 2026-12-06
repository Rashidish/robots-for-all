// The offline markbook (assessment §5.4, FR-M1; ASM-5c1): how a task is marked, the % shown while
// marking (the same engine as the server, packages/assess), and the teacher's queue of saves on
// the phone. A save names the version it changes; the database refuses one that would overwrite
// a newer mark from another phone, and that save stays on the phone, marked, for the teacher to
// look at again. Nothing here holds a name: learners are ids and nicknames.
import { roundPercent, taskPercent, type TaskScore } from '../../../../packages/assess/src/calc';

export type MarkStatus = 'marked' | 'excused' | 'missing';
export type Reason = 'illness' | 'family' | 'school' | 'technical' | 'other';
export const REASONS: readonly Reason[] = ['illness', 'family', 'school', 'technical', 'other'];

/** How a task is marked: out of its total, or per criterion of a rubric or checklist. */
export type Scoring =
  | { kind: 'marks'; total: number }
  | { kind: 'rubric' | 'checklist'; criteria: { name: string; levels: string[] }[] };

export interface Marking {
  title: string;
  marks: number | null;
  rubric_id: string | null;
  school_rubric_kind: 'rubric' | 'checklist' | null;
  school_criteria: { name: string; levels: string[] }[] | null;
}
/** A library rubric's words in the page's language (/assessment-packs.json). */
export interface LibraryRubric {
  id: string;
  kind: 'rubric' | 'checklist';
  criteria: { name: string; levels: string[] }[];
}

/** The task's scoring: its school rubric, its library rubric, or its total marks. */
export function scoringOf(m: Marking, library: readonly LibraryRubric[]): Scoring | null {
  if (m.school_rubric_kind && m.school_criteria)
    return { kind: m.school_rubric_kind, criteria: m.school_criteria };
  if (m.rubric_id) {
    const r = library.find((x) => x.id === m.rubric_id);
    return r ? { kind: r.kind, criteria: r.criteria } : null;
  }
  return m.marks && m.marks > 0 ? { kind: 'marks', total: m.marks } : null;
}

/** What the database stores for a mark (save_mark's p_scores). */
export type Scores =
  | { kind: 'marks'; marks: number[] }
  | { kind: 'rubric'; levels: number[] }
  | { kind: 'checklist'; seen: boolean[] };

/** A fresh set of scores for a scoring: one question, or nothing chosen per criterion. */
export function blankScores(s: Scoring): Scores {
  if (s.kind === 'marks') return { kind: 'marks', marks: [0] };
  if (s.kind === 'rubric') return { kind: 'rubric', levels: s.criteria.map(() => 0) };
  return { kind: 'checklist', seen: s.criteria.map(() => false) };
}

/** Why the scores can't be saved yet (translation keys), or none. */
export function scoreProblems(s: Scoring, sc: Scores): string[] {
  if (s.kind === 'marks' && sc.kind === 'marks') {
    if (sc.marks.length === 0 || sc.marks.length > 50) return ['task_mark_questions'];
    if (sc.marks.some((m) => !Number.isFinite(m) || m < 0)) return ['task_mark_negative'];
    const sum = sc.marks.reduce((a, b) => a + b, 0);
    return sum > s.total ? ['task_mark_too_many'] : [];
  }
  if (s.kind === 'rubric' && sc.kind === 'rubric')
    return sc.levels.length === s.criteria.length &&
      sc.levels.every((l) => Number.isInteger(l) && l >= 1 && l <= 4)
      ? []
      : ['task_mark_every_level'];
  if (s.kind === 'checklist' && sc.kind === 'checklist')
    return sc.seen.length === s.criteria.length ? [] : ['task_mark_every_level'];
  return ['task_mark_kind'];
}

/** The % the engine gives (rounded half up), or null while the scores aren't complete. */
export function previewPercent(s: Scoring, sc: Scores): number | null {
  if (scoreProblems(s, sc).length > 0) return null;
  const score: TaskScore =
    sc.kind === 'marks' && s.kind === 'marks'
      ? { kind: 'marks', mark: sc.marks.reduce((a, b) => a + b, 0), total: s.total }
      : sc.kind === 'rubric'
        ? { kind: 'rubric', levels: sc.levels }
        : { kind: 'checklist', seen: sc.kind === 'checklist' ? sc.seen : [] };
  return roundPercent(taskPercent(score));
}

/** One save waiting on the phone. */
export interface MarkSave {
  allocation: string;
  learner: string;
  /** The version it changes (0 for a first mark). */
  base: number;
  status: MarkStatus;
  scores: Scores | null;
  reason: Reason | null;
  feedback: string;
  marked_at: string;
  /** The database refused it: a newer mark was saved on another phone. */
  conflict?: boolean;
}

const QUEUE = (adult: string) => `rfa-markbook:${adult}`;

export function readQueue(
  storage: Pick<Storage, 'getItem'> | undefined,
  adult: string
): MarkSave[] {
  try {
    const list: unknown = JSON.parse(storage?.getItem(QUEUE(adult)) ?? '[]');
    return Array.isArray(list) ? (list as MarkSave[]) : [];
  } catch {
    return [];
  }
}

export function writeQueue(
  storage: Pick<Storage, 'setItem' | 'removeItem'> | undefined,
  adult: string,
  list: readonly MarkSave[]
): void {
  try {
    if (list.length === 0) storage?.removeItem(QUEUE(adult));
    else storage?.setItem(QUEUE(adult), JSON.stringify(list));
  } catch {
    // Full or blocked: saves need a connection.
  }
}

/** Adds a save, replacing any waiting save for the same learner and task (the newest wins). */
export function enqueue(list: readonly MarkSave[], s: MarkSave): MarkSave[] {
  const same = list.find((x) => x.allocation === s.allocation && x.learner === s.learner);
  // A save made on top of one still waiting changes the same server version.
  const base = same && !same.conflict ? same.base : s.base;
  return [
    ...list.filter((x) => !(x.allocation === s.allocation && x.learner === s.learner)),
    { ...s, base }
  ];
}

export type Rpc = (fn: string, args: Record<string, unknown>) => Promise<unknown>;

/**
 * Sends the waiting saves in order. A refused one because of a newer mark stays, marked as a
 * conflict; going offline stops the round and keeps the rest.
 */
export async function sendQueue(
  rpc: Rpc,
  list: readonly MarkSave[]
): Promise<{ left: MarkSave[]; sent: number; problems: string[] }> {
  const left: MarkSave[] = [];
  const problems: string[] = [];
  let sent = 0;
  let offline = false;
  for (const s of list) {
    if (offline || s.conflict) {
      left.push(s);
      continue;
    }
    try {
      await rpc('save_mark', {
        p_allocation: s.allocation,
        p_learner: s.learner,
        p_base: s.base,
        p_status: s.status,
        p_scores: s.scores,
        p_reason: s.reason,
        p_feedback: s.feedback.trim() || null,
        p_marked_at: s.marked_at
      });
      sent += 1;
    } catch (err) {
      const why = err instanceof Error ? err.message : '';
      if (/newer mark/.test(why)) left.push({ ...s, conflict: true });
      else if (/fetch|network|offline|Failed/i.test(why) || why === '') {
        offline = true;
        left.push(s);
      } else {
        // Refused for a reason the teacher must fix (e.g. authenticate first): kept, with why.
        left.push(s);
        problems.push(why);
      }
    }
  }
  return { left, sent, problems };
}
