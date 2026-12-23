// Allocating formal tasks to a class (assessment spec §5.3, FR-T4–T6; ASM-4b2): the shapes the
// class's teacher sends to allocate_task and set_learner_option, and the evidence checklist a
// learner sees in the brief (FR-T7).

export type Mode = 'individual' | 'pairs' | 'groups';
export type Attainment = 'grade' | 'modified' | 'alternate';
export type Need = 'required' | 'optional' | 'off';

export interface Evidence {
  code: Need;
  photos: { min: number; max: number; shots?: string[] } | null;
  /** A short video (SUB-6b2c); shown only while video is allowed for the learner. */
  video?: { sound: 'on' | 'off' };
  notes: Need;
  answer_sheet: 'optional' | 'off';
}

export interface ClassTask {
  task_id: string;
  year: number;
  grade: number;
  slot_id: string;
  title: string;
  version: number;
  marks: number | null;
  duration_minutes: number;
  evidence: Evidence;
  brief_published_at: string | null;
  allocation_id: string | null;
  mode: Mode | null;
  learners: string[] | null;
  groups: string[][] | null;
  opens_at: string | null;
  due_at: string | null;
  is_open: boolean;
  options: { learner_id: string; attainment: Attainment; evidence: Evidence | null }[];
  /** The task's lesson (0086), for the program on the teacher's phone in Collect. */
  lesson_id?: string | null;
  /** False when the teacher hid *Build it step by step* in the lab for this task (0390). */
  lab_guide?: boolean;
}

/** Group numbers per learner (0: not in the task) from a saved allocation. */
export function assignmentFrom(groups: string[][] | null): Record<string, number> {
  const out: Record<string, number> = {};
  (groups ?? []).forEach((g, i) => g.forEach((id) => (out[id] = i + 1)));
  return out;
}

/** Learners into groups of `size` in list order (a last group of one joins the one before). */
export function fillGroups(ids: string[], size: number): Record<string, number> {
  const out: Record<string, number> = {};
  const count = Math.max(1, Math.floor(ids.length / size));
  ids.forEach((id, i) => (out[id] = Math.min(count, Math.floor(i / size) + 1)));
  return out;
}

/** The groups to send, in group order; learners with 0 are left out. */
export function groupsFrom(assign: Record<string, number>, order: string[]): string[][] {
  const byGroup = new Map<number, string[]>();
  for (const id of order) {
    const g = assign[id] ?? 0;
    if (g > 0) byGroup.set(g, [...(byGroup.get(g) ?? []), id]);
  }
  return [...byGroup.entries()].sort(([a], [b]) => a - b).map(([, list]) => list);
}

/** What is wrong with the groups for the mode, as a label key, or null. */
export function groupProblem(mode: Mode, groups: string[][]): string | null {
  if (mode === 'individual') return null;
  if (groups.length === 0) return 'task_alloc_problem_empty';
  const max = mode === 'pairs' ? 3 : 6;
  return groups.every((g) => g.length >= 2 && g.length <= max)
    ? null
    : mode === 'pairs'
      ? 'task_alloc_problem_pairs'
      : 'task_alloc_problem_groups';
}

/** yyyy-mm-dd on this phone: the start of the day it opens, the end of the day it is due. */
export const openAt = (day: string) => new Date(`${day}T00:00:00`).toISOString();
export const dueAt = (day: string) => new Date(`${day}T23:59:00`).toISOString();
/** An ISO time back to yyyy-mm-dd on this phone. */
export function dayOf(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** The ready-made other evidence (FR-T6): photos instead of written notes. */
export function photosInsteadOfNotes(task: Evidence): Evidence {
  return {
    ...task,
    notes: 'off',
    photos: task.photos && task.photos.min > 0 ? task.photos : { min: 1, max: 3 }
  };
}

export interface CheckItem {
  key: 'code' | 'photos' | 'notes' | 'answer_sheet';
  required: boolean;
  min?: number;
  max?: number;
}

/** The evidence checklist in the learner's brief (FR-T7): only what is asked for. */
export function checklist(e: Evidence): CheckItem[] {
  const out: CheckItem[] = [];
  if (e.code !== 'off') out.push({ key: 'code', required: e.code === 'required' });
  if (e.photos && e.photos.max > 0)
    out.push({ key: 'photos', required: e.photos.min > 0, min: e.photos.min, max: e.photos.max });
  if (e.notes !== 'off') out.push({ key: 'notes', required: e.notes === 'required' });
  if (e.answer_sheet !== 'off') out.push({ key: 'answer_sheet', required: false });
  return out;
}
