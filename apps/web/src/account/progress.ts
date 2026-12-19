// Progress from recorded answer sheets (M5 step 6, FR-14 to FR-16; answer-sheets Part B). For
// each learner and lesson the newest record that hasn't been revoked counts. "Not yet" answers
// are shown so a learner knows what to work on; they never count as done (owner decision).
import { sheetBoxes, type SheetSummary } from '../lessons/answers';

export interface ProgressRecord {
  id: string;
  learner_id: string;
  lesson_id: string;
  sheet_code: string;
  steps_done: number;
  i_can: boolean[];
  built_working: boolean;
  team_sheet: boolean;
  recorded_at: string;
  checked_at: string | null;
  revoked_at: string | null;
}

export interface Cell {
  record: ProgressRecord;
  /** Steps ticked and the sheet's total boxes (null when the sheet code is unknown). */
  steps: number;
  boxes: number | null;
  /** The "I can" checks answered "Not yet", in the sheet's words where known. */
  notYet: string[];
  /** Every box ticked, every "I can" a Yes, and built and working. */
  done: boolean;
  checked: boolean;
}

/** The phase of a lesson from its id (p1-…, p2-…, p3-…). */
export const phaseOf = (lessonId: string): number => Number(/^p([1-3])-/.exec(lessonId)?.[1] ?? 0);

export function cellFor(r: ProgressRecord, sheets: Record<string, SheetSummary>): Cell {
  const sheet = sheets[r.sheet_code];
  const boxes = sheet ? sheetBoxes(sheet) : null;
  const notYet = r.i_can.flatMap((yes, i) => (yes ? [] : [sheet?.ican[i] ?? `#${i + 1}`]));
  return {
    record: r,
    steps: r.steps_done,
    boxes,
    notYet,
    done: notYet.length === 0 && r.built_working && (boxes === null || r.steps_done >= boxes),
    checked: r.checked_at !== null
  };
}

/** learner → lesson → cell, from the newest record that hasn't been revoked. */
export function progressGrid(
  records: readonly ProgressRecord[],
  sheets: Record<string, SheetSummary>
): Map<string, Map<string, Cell>> {
  const grid = new Map<string, Map<string, Cell>>();
  const newestFirst = [...records]
    .filter((r) => r.revoked_at === null)
    .sort((a, b) => b.recorded_at.localeCompare(a.recorded_at));
  for (const r of newestFirst) {
    const row = grid.get(r.learner_id) ?? new Map<string, Cell>();
    if (!row.has(r.lesson_id)) row.set(r.lesson_id, cellFor(r, sheets));
    grid.set(r.learner_id, row);
  }
  return grid;
}

/** Python pathway lessons (python-pathway PY-7): p2-python-01 to -12 and p3-python-01 to -04. */
export const isPython = (lessonId: string) => /^p[23]-python-\d{2}$/.test(lessonId);

/** A grid filter: every lesson, one phase, the Python pathway or the AI lessons. */
/** A phase, the Python track, the AI lessons, or a level (clubs and families, LW-19). */
export type GridFilter = number | 'python' | 'ai' | { level: string } | null;

/**
 * The lessons that appear in the grid, in lesson order: all of them, one phase's, the Python
 * pathway's (PY-7: teachers see the track in class progress) or the AI lessons (ai-lab AI-24),
 * which the site lists in sheets.json.
 */
export function gridLessons(
  grid: Map<string, Map<string, Cell>>,
  phase: GridFilter,
  aiLessons: readonly string[] = [],
  levels: Readonly<Record<string, string>> = {}
): string[] {
  const ids = new Set<string>();
  for (const row of grid.values()) for (const id of row.keys()) ids.add(id);
  return [...ids]
    .filter((id) =>
      phase === null
        ? true
        : phase === 'python'
          ? isPython(id)
          : phase === 'ai'
            ? aiLessons.includes(id)
            : typeof phase === 'object'
              ? levels[id] === phase.level
              : phaseOf(id) === phase
    )
    .sort();
}

/** A lesson's title from any sheet of it (the class's language first), else its id. */
export function lessonTitle(
  lessonId: string,
  sheets: Record<string, SheetSummary>,
  lang = 'en'
): string {
  const all = Object.values(sheets).filter((s) => s.lesson === lessonId);
  return (
    (all.find((s) => s.lang === lang) ?? all.find((s) => s.lang === 'en') ?? all[0])?.title ??
    lessonId
  );
}

/** The AI badges (ai-lab AI-25), shown with the class's AI lessons. */
export const AI_BADGES = ['ai-trainer', 'fair-tester', 'robot-coach'] as const;

/**
 * The class's AI view (AI-24): how many learners have done at least one AI lesson (done on the
 * answer sheet, not "Not yet") and how many hold each AI badge. Counts only, never samples.
 */
export function aiSummary(
  grid: Map<string, Map<string, Cell>>,
  learners: readonly string[],
  aiLessons: readonly string[],
  awards: readonly { learner_id: string; badge_id: string }[]
): { done: number; all: number; badges: { id: string; n: number }[] } {
  const done = learners.filter((l) =>
    aiLessons.some((lesson) => grid.get(l)?.get(lesson)?.done)
  ).length;
  const badges = AI_BADGES.map((id) => ({
    id,
    n: new Set(
      awards
        .filter((a) => a.badge_id === id && learners.includes(a.learner_id))
        .map((a) => a.learner_id)
    ).size
  }));
  return { done, all: learners.length, badges };
}
