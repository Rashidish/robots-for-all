// Learn your way (docs/specs/learn-your-way.md LW-7, LW-8): every lesson has one of five levels,
// worked out at build from its phase, grades, hardware, AI use and prerequisites by the one rule
// below; an optional `level` in front matter overrides it (reviewed like other fields). Levels
// never show a grade or an age. Browser-safe: no content imports.

export const LEVELS = ['explorer', 'builder', 'maker', 'innovator', 'entrepreneur'] as const;
export type Level = (typeof LEVELS)[number];

/** What the rule reads from a lesson's front matter. */
export interface LevelFacts {
  phase: number;
  grades: readonly number[];
  hardware?: string;
  ai?: readonly string[];
  prerequisites?: readonly string[];
  level?: Level | null | undefined;
}

/**
 * The rule (LW-8):
 * - a `level` in front matter wins;
 * - Junior (phase 0) is Explorer;
 * - anything with AI, and Integrate (phase 3), is Innovator;
 * - Control (phase 2) is Maker with a motor board, otherwise Builder;
 * - Build (phase 1) is Explorer for a first lesson (no prerequisites) up to Grade 6, otherwise
 *   Builder.
 * Entrepreneur is only ever set by hand: no lesson data says "product idea" yet.
 */
export function lessonLevel(l: LevelFacts): Level {
  if (l.level) return l.level;
  if (l.phase === 0) return 'explorer';
  if ((l.ai?.length ?? 0) > 0 || l.phase === 3) return 'innovator';
  if (l.phase === 2) return l.hardware === 'microbit-motor' ? 'maker' : 'builder';
  const first = (l.prerequisites?.length ?? 0) === 0;
  return first && Math.min(...l.grades) <= 6 ? 'explorer' : 'builder';
}

/** The build's summary of levels, one line per level, so reviewers can spot odd ones (LW-8). */
export function levelReport(lessons: readonly ({ id: string } & LevelFacts)[]): string[] {
  return LEVELS.map((level) => {
    const ids = lessons.filter((l) => lessonLevel(l) === level).map((l) => l.id);
    return `${level} (${ids.length}): ${ids.join(', ') || '-'}`;
  });
}
