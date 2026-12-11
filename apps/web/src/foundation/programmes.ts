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

/** A foundation's own lesson id (migration 0164): f- and ten letters or digits. */
export const isFoundationLesson = (id: string) => /^f-[a-z0-9]{10}$/.test(id);

/** Where a lesson opens: ours on its page, a foundation's on the members' lesson page (FO-c3). */
export const lessonHref = (id: string) =>
  isFoundationLesson(id) ? `/foundation/lesson/?id=${id}` : `/lessons/${id}/`;

/** The foundation's published lessons as index entries, so programmes can list them (FO-c3). */
export const foundationIndex = (
  lessons: {
    id: string;
    title: string;
    phase: number;
    grades: number[];
    front: { caps?: unknown };
  }[]
): IndexLesson[] =>
  lessons.map((l) => ({
    id: l.id,
    title: l.title,
    phase: l.phase,
    grades: l.grades,
    caps: Array.isArray(l.front.caps) ? l.front.caps.map(String) : []
  }));

/** A row of my_foundation_programme() (migration 0163): the learner's programme, one per lesson. */
export interface LearnerRow {
  foundation: string;
  logo: string | null;
  colour: string | null;
  programme: string;
  pacing: 'terms' | 'weeks';
  step: number;
  lesson_id: string;
  slot: number | null;
  done: boolean;
  /** A foundation lesson's title when it is published (migration 0165), else null. */
  title?: string | null;
}

export interface LearnerProgramme {
  foundation: string;
  logo: string | null;
  programme: string;
  /** Lessons still on the site; one no longer available is left out (FO-9). */
  total: number;
  done: number;
  /** The first lesson on the site the learner hasn't sent a sheet for, or null when all are done. */
  next: {
    id: string;
    title: string;
    href: string;
    slot: number | null;
    pacing: 'terms' | 'weeks';
  } | null;
}

/** What the learner's home page shows of their programme (FO-7), or null without one. */
export function learnerProgramme(
  rows: LearnerRow[],
  index: IndexLesson[]
): LearnerProgramme | null {
  const first = rows[0];
  if (!first) return null;
  const live = [...rows]
    .sort((a, b) => a.step - b.step)
    .map((r) => ({
      r,
      lesson:
        index.find((l) => l.id === r.lesson_id) ??
        (isFoundationLesson(r.lesson_id) && r.title
          ? { id: r.lesson_id, title: r.title }
          : undefined)
    }))
    .filter(
      (x): x is { r: LearnerRow; lesson: { id: string; title: string } } => x.lesson !== undefined
    );
  const next = live.find((x) => !x.r.done);
  return {
    foundation: first.foundation,
    logo: first.logo,
    programme: first.programme,
    total: live.length,
    done: live.filter((x) => x.r.done).length,
    next: next
      ? {
          id: next.lesson.id,
          title: next.lesson.title,
          href: lessonHref(next.lesson.id),
          slot: next.r.slot,
          pacing: next.r.pacing
        }
      : null
  };
}
