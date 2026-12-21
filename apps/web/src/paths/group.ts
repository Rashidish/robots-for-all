// A group's path on the learner's page (learn your way LW-16): when a club leader, parent or
// centre picks a path for the learner's group, the learner sees that path's next lesson first.
// Pure: Me.svelte gives it the group's path ids, /paths.json and the learner's sheet records.
import type { BadgeRecord } from '../../../../packages/badges/src/badge';
import { pathProgress } from './progress';

/** A path as /paths.json lists it. */
export interface IndexPath {
  id: string;
  name: string;
  level: string;
  lessons: { id: string; title: string }[];
}

export interface GroupPath {
  id: string;
  name: string;
  done: number;
  total: number;
  /** The first lesson not done yet, or null when the path is finished. */
  next: { id: string; title: string } | null;
}

/**
 * The group's paths that this build has (a withdrawn or unknown path is left out), each with the
 * learner's progress; unfinished paths first, keeping the group's order otherwise.
 */
export function groupPaths(
  ids: readonly string[],
  index: readonly IndexPath[],
  records: readonly BadgeRecord[],
  boxes: Record<string, number>
): GroupPath[] {
  const out: GroupPath[] = [];
  for (const id of ids) {
    const path = index.find((p) => p.id === id);
    if (!path) continue;
    const lessons = path.lessons.map((l) => l.id);
    const { done, next } = pathProgress(lessons, records, boxes);
    out.push({
      id: path.id,
      name: path.name,
      done: done.length,
      total: lessons.length,
      next: path.lessons.find((l) => l.id === next) ?? null
    });
  }
  return [...out.filter((p) => p.next), ...out.filter((p) => !p.next)];
}
