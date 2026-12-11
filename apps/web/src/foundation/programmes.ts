// Programmes in the Foundation console (foundations FO-b1; spec FO-6 to FO-9): the lessons in
// order, what is no longer available, and CAPS coverage. The database checks the list again
// (migration 0162); these rules only explain and draw.

/** A lesson in the public index (/programme-lessons.json). */
export interface IndexLesson {
  id: string;
  title: string;
  phase: number;
  grades: number[];
  caps: string[];
}
/** A CAPS reference code (content/caps). */
export interface IndexCode {
  code: string;
  grades: number[];
  summary: string;
}
/** A programme's lesson as saved. */
export interface ProgrammeItem {
  lesson_id: string;
  slot: number | null;
  note: string | null;
}

/** Grades a band covers; Grade R is 0, "mixed" is every grade. */
export function bandGrades(band: string): number[] {
  if (band === 'R-2') return [0, 1, 2];
  const m = /^(\d+)-(\d+)$/.exec(band);
  if (!m) return Array.from({ length: 13 }, (_, i) => i);
  const [from, to] = [Number(m[1]), Number(m[2])];
  return Array.from({ length: to - from + 1 }, (_, i) => from + i);
}

/** Lessons in the programme that are no longer on the site: withdrawn or removed (FO-9). */
export const missingLessons = (items: ProgrammeItem[], index: IndexLesson[]) =>
  items.filter((i) => !index.some((l) => l.id === i.lesson_id)).map((i) => i.lesson_id);

/** Move the item at `from` up (-1) or down (+1); out of range leaves the list as it is. */
export function move<T>(list: T[], from: number, by: -1 | 1): T[] {
  const to = from + by;
  if (from < 0 || from >= list.length || to < 0 || to >= list.length) return list;
  const out = [...list];
  const [item] = out.splice(from, 1);
  if (item !== undefined) out.splice(to, 0, item);
  return out;
}

export interface Coverage {
  /** Codes for the band's grades that a programme lesson teaches, with those lessons. */
  covered: { code: IndexCode; lessons: string[] }[];
  /** Codes for the band's grades that no programme lesson teaches yet. */
  open: IndexCode[];
}

/** CAPS coverage for a programme's grade band from its lessons' codes (FO-8). */
export function capsCoverage(
  items: ProgrammeItem[],
  band: string,
  index: IndexLesson[],
  codes: IndexCode[]
): Coverage {
  const grades = bandGrades(band);
  const forBand = codes.filter((c) => c.grades.some((g) => grades.includes(g)));
  const lessons = items
    .map((i) => index.find((l) => l.id === i.lesson_id))
    .filter((l): l is IndexLesson => l !== undefined);
  const covered: Coverage['covered'] = [];
  const open: IndexCode[] = [];
  for (const code of forBand) {
    const by = lessons.filter((l) => l.caps.includes(code.code)).map((l) => l.id);
    if (by.length) covered.push({ code, lessons: by });
    else open.push(code);
  }
  return { covered, open };
}

/** Lessons a programme for this band can add: any lesson for one of its grades, not yet in it. */
export const addable = (items: ProgrammeItem[], band: string, index: IndexLesson[]) => {
  const grades = bandGrades(band);
  return index.filter(
    (l) => !items.some((i) => i.lesson_id === l.id) && l.grades.some((g) => grades.includes(g))
  );
};
