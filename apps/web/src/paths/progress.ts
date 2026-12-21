// A learner's progress through a learning path (learn your way LW-15): which of its lessons are
// done (every box ticked, every "I can" Yes, built and working: the badge rules' "done") and the
// next one to open. Pure: the path page's script gives it the learner's answer sheet records.
import { type BadgeRecord, lessonResults } from '../../../../packages/badges/src/badge';

export interface PathProgress {
  /** The path's lessons that are done, in path order. */
  done: string[];
  /** The first lesson not done yet, or null when the path is finished. */
  next: string | null;
}

export function pathProgress(
  lessons: readonly string[],
  records: readonly BadgeRecord[],
  boxes: Record<string, number>
): PathProgress {
  const done = new Set(
    lessonResults(records, boxes)
      .filter((r) => r.done)
      .map((r) => r.lesson)
  );
  return {
    done: lessons.filter((id) => done.has(id)),
    next: lessons.find((id) => !done.has(id)) ?? null
  };
}
