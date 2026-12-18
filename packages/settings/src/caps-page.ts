// The teachers' CAPS reference page (/caps/, caps-reference spec CR-4), also shown in the back
// office for review (Lessons → CAPS page preview): every code in content/caps grouped by phase,
// grade and content area, with what it covers in that grade, the terms it is taught in, and the
// lessons that cover it in that grade. Pure, so it can be tested without a build.
import type { CapsPhase } from './caps';

export interface CapsLessonRef {
  id: string;
  title: string;
  grades: readonly number[];
  caps: readonly string[];
}

export interface CapsRow {
  code: string;
  /** What the code covers in this grade (the Senior Phase's per-grade wording when it has one). */
  summary: string;
  /** Terms (1–4) it is taught in this grade, when the reference says. */
  terms: number[];
  /** Lessons for this grade that list the code. */
  lessons: { id: string; title: string }[];
}

export interface CapsArea {
  area: string;
  rows: CapsRow[];
}

export interface CapsGrade {
  grade: number;
  areas: CapsArea[];
  /** Lessons in this grade that list a code from this phase. */
  covered: number;
  /** Codes taught in this grade. */
  codes: number;
}

export interface CapsPhaseView {
  phase: string;
  draft: boolean;
  source: string;
  version: string;
  updated: string;
  grades: CapsGrade[];
}

/** Every phase as the page shows it, areas in the reference's own order. */
export function capsPage(
  phases: readonly CapsPhase[],
  lessons: readonly CapsLessonRef[]
): CapsPhaseView[] {
  return phases.map((p) => ({
    phase: p.phase,
    draft: p.status === 'draft',
    source: p.source,
    version: p.version,
    updated: p.updated,
    grades: p.grades.map((grade) => {
      const inGrade = p.codes.filter((c) => c.grades.includes(grade));
      const areas: CapsArea[] = [];
      for (const c of inGrade) {
        let area = areas.find((a) => a.area === c.area);
        if (!area) {
          area = { area: c.area, rows: [] };
          areas.push(area);
        }
        area.rows.push({
          code: c.code,
          summary: c.by_grade?.[String(grade)] ?? c.summary,
          terms: c.terms?.[String(grade)] ?? [],
          lessons: lessons
            .filter((l) => l.grades.includes(grade) && l.caps.includes(c.code))
            .map((l) => ({ id: l.id, title: l.title }))
        });
      }
      const codes = new Set(inGrade.map((c) => c.code));
      return {
        grade,
        areas,
        codes: codes.size,
        covered: lessons.filter((l) => l.grades.includes(grade) && l.caps.some((c) => codes.has(c)))
          .length
      };
    })
  }));
}

/** The codes lessons use, in reference order (phase by phase), each once: the filter's choices. */
export function usedCodes(
  phases: readonly CapsPhase[],
  lessons: readonly Pick<CapsLessonRef, 'caps'>[]
): string[] {
  const used = new Set(lessons.flatMap((l) => l.caps));
  const out: string[] = [];
  for (const p of phases)
    for (const c of p.codes) if (used.has(c.code) && !out.includes(c.code)) out.push(c.code);
  return out;
}
