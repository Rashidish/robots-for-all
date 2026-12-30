// School tasks on the learner's phone (submissions SUB-3b2): the learner's page keeps a short
// copy of each open task (no brief, no partners), so the hand-in screen opens offline; and the
// rules the screen shows before the database checks them again (late, checked, closed).
import type { Evidence } from '../account/allocation';

export interface TaskCopy {
  allocation_id: string;
  school: string;
  title: string;
  due_at: string;
  evidence: Evidence;
  lesson_id: string | null;
  handed_in_version: number | null;
  /** When it was handed in, for "What I did lately" on My page (APR-18). */
  handed_in_at?: string | null;
  late: boolean | null;
  locked: boolean | null;
  reopened: boolean | null;
  /** False when the teacher hid the lab's *Build it step by step* for this task (EL-h4, 0390). */
  lab_guide?: boolean;
}

const KEY = (learner: string) => `rfa-school-tasks:${learner}`;

/** Keeps only what the hand-in screen needs. */
export function saveTasks(
  storage: Pick<Storage, 'setItem'> | undefined,
  learner: string,
  tasks: readonly TaskCopy[]
): void {
  const copy = tasks.map((t) => ({
    allocation_id: t.allocation_id,
    school: t.school,
    title: t.title,
    due_at: t.due_at,
    evidence: t.evidence,
    lesson_id: t.lesson_id ?? null,
    handed_in_version: t.handed_in_version,
    handed_in_at: t.handed_in_at ?? null,
    late: t.late,
    locked: t.locked,
    reopened: t.reopened,
    lab_guide: t.lab_guide !== false
  }));
  try {
    storage?.setItem(KEY(learner), JSON.stringify(copy));
  } catch {
    // Full or blocked: the hand-in screen needs a connection instead.
  }
}

export function readTasks(
  storage: Pick<Storage, 'getItem'> | undefined,
  learner: string
): TaskCopy[] {
  try {
    const list: unknown = JSON.parse(storage?.getItem(KEY(learner)) ?? '[]');
    return Array.isArray(list) ? (list as TaskCopy[]) : [];
  } catch {
    return [];
  }
}

/** The allocation in the hand-in screen's address: /me/task/#a=<id>. */
export function allocationFrom(hash: string): string | null {
  const m = /^#a=([0-9a-f-]{36})$/.exec(hash);
  return m?.[1] ?? null;
}

export type TaskState =
  | 'open' // hand in (again) before the due date
  | 'late' // not handed in yet, the due date has passed: handed in late
  | 'checked' // the teacher has authenticated it
  | 'closed'; // handed in and the due date has passed

/** What the learner can do now (the database decides again when it arrives). */
export function taskState(t: TaskCopy, now: number): TaskState {
  if (t.locked && !t.reopened) return 'checked';
  const past = now > Date.parse(t.due_at);
  if (!past) return 'open';
  return t.handed_in_version === null ? 'late' : 'closed';
}

/**
 * Whether the lab on a lesson page leaves out *Build it step by step* (EL-h4): the learner on
 * this phone has a task for that lesson, still to hand in or open to hand in again, whose teacher
 * hid the guide. Once the task is checked or closed, the guide comes back.
 */
export function labGuideHidden(tasks: readonly TaskCopy[], lesson: string, now: number): boolean {
  return tasks.some(
    (t) =>
      t.lesson_id === lesson &&
      t.lab_guide === false &&
      (taskState(t, now) === 'open' || taskState(t, now) === 'late')
  );
}
