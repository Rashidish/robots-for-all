// The programme planner (assessment spec §5.2, FR-P1, FR-P2; ASM-4a): the pack lays out each
// grade's task slots with their types and shares of the year mark (/assessment-packs.json); the
// teacher gives each a title and a week of its term. The database checks the same shape
// (programme_slots_ok, migration 0079).

export const TASK_TYPES = [
  'test',
  'examination',
  'practical',
  'project',
  'mini_practical',
  'observation'
] as const;
export type TaskType = (typeof TASK_TYPES)[number];

export interface PackSlot {
  id: string;
  term: number;
  type: TaskType;
  /** Share of the year mark in percent. */
  share: number;
}
export interface PackSummary {
  phase: 'foundation' | 'intermediate' | 'senior';
  year: number;
  version: string;
  grades: number[];
  kind: 'marks' | 'observation';
  scheme: string;
  label: string;
  pending: boolean;
  slots: PackSlot[];
}
export interface PlanSlot extends PackSlot {
  title: string;
  week: number;
}

/** The weeks a task can be set in (terms have up to 12 weeks). */
export const WEEKS = Array.from({ length: 12 }, (_, i) => i + 1);

/** The pack for a grade and year: one with marks before an observation one. */
export function packFor(packs: readonly PackSummary[], grade: number, year: number) {
  return (
    packs.find((p) => p.year === year && p.grades.includes(grade) && p.kind === 'marks') ??
    packs.find((p) => p.year === year && p.grades.includes(grade))
  );
}

/** The pack's slots, keeping the title and week already given to a slot of the same id. */
export function planSlots(pack: PackSummary, saved: readonly PlanSlot[] = []): PlanSlot[] {
  const before = new Map(saved.map((s) => [s.id, s]));
  return pack.slots.map((s) => ({
    ...s,
    title: before.get(s.id)?.title ?? '',
    week: before.get(s.id)?.week ?? 0
  }));
}

/** The ids of slots still missing a title (2–80 characters) or a week (FR-P2: every task set). */
export function missing(slots: readonly PlanSlot[]): string[] {
  return slots
    .filter(
      (s) => s.title.trim().length < 2 || s.title.trim().length > 80 || !WEEKS.includes(s.week)
    )
    .map((s) => s.id);
}

/** What is sent to save_programme: exactly the six fields per slot, titles trimmed. */
export const toSave = (slots: readonly PlanSlot[]): PlanSlot[] =>
  slots.map(({ id, term, type, share, title, week }) => ({
    id,
    term,
    type,
    share,
    title: title.trim(),
    week
  }));

/** The years a teacher plans for: this school year and the next. */
export const planYears = (now: Date): number[] => [now.getFullYear(), now.getFullYear() + 1];

/** The year the planner opens on: next year once its pack is out (planning ahead in the last
 * term), otherwise this year, so January doesn't open on a year with nothing to plan. */
export const startYear = (years: readonly number[], packs: readonly { year: number }[]): number =>
  [...years].reverse().find((y) => packs.some((p) => p.year === y)) ??
  years[0] ??
  new Date().getFullYear();

/** The slots grouped by term, in order (for the planner and the published plan). */
export function byTerm<T extends { term: number }>(slots: readonly T[]): [number, T[]][] {
  const terms = new Map<number, T[]>();
  for (const s of slots) terms.set(s.term, [...(terms.get(s.term) ?? []), s]);
  return [...terms.entries()].sort((a, b) => a[0] - b[0]);
}
