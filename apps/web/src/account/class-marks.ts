// A class's term and year marks (assessment ASM-5c2, FR-C1, FR-C2): every mark saved for the
// class (class_marks, migration 0089) put through the same engine the server uses
// (packages/assess/src/calc), with the pack's year-mark tree and reporting scale from
// /assessment-packs.json. Marks to date leave out what isn't marked yet and say so; an excused
// task gives its weight to its siblings; a missing one counts 0 and can block the examination.
import {
  examEligible,
  type Mark,
  type SlotResult,
  termMark,
  yearMark
} from '../../../../packages/assess/src/calc';
import type { Pack, Scheme } from '../../../../packages/assess/src/pack';
import { packFor, type PackSummary } from './programme';

export interface MarkRow {
  learner_id: string;
  nickname: string;
  year: number | null;
  grade: number | null;
  slot_id: string | null;
  status: 'marked' | 'excused' | 'missing' | null;
  percent: number | null;
  released: boolean | null;
}

/** A pack from /assessment-packs.json with what the engine needs. */
export type PackMarks = PackSummary &
  Pick<Pack, 'reporting'> & {
    year_mark: Scheme['year_mark'];
    terms: { term: number; slots: { id: string; type: string }[] }[];
  };

export interface LearnerMarks {
  learner_id: string;
  nickname: string;
  terms: Mark[];
  year: Mark;
  eligible: boolean;
}

export interface ClassMarks {
  year: number;
  grade: number;
  pack: PackMarks;
  learners: LearnerMarks[];
}

/** One set per year and grade the class has tasks for, newest year first. */
export function classMarks(packs: readonly PackMarks[], rows: readonly MarkRow[]): ClassMarks[] {
  const learners = new Map<string, string>();
  const results = new Map<string, Map<string, Map<string, SlotResult>>>();
  for (const r of rows) {
    learners.set(r.learner_id, r.nickname);
    if (r.year === null || r.grade === null || r.slot_id === null) continue;
    const key = `${r.year}:${r.grade}`;
    const byLearner = results.get(key) ?? new Map<string, Map<string, SlotResult>>();
    results.set(key, byLearner);
    const mine = byLearner.get(r.learner_id) ?? new Map<string, SlotResult>();
    byLearner.set(r.learner_id, mine);
    if (r.status === 'marked' && r.percent !== null)
      mine.set(r.slot_id, { status: 'marked', percent: r.percent });
    else if (r.status === 'excused' || r.status === 'missing')
      mine.set(r.slot_id, { status: r.status });
  }
  const out: ClassMarks[] = [];
  for (const [key, byLearner] of results) {
    const [year, grade] = key.split(':').map(Number) as [number, number];
    const pack = packFor(packs, grade, year) as PackMarks | undefined;
    if (!pack || pack.kind !== 'marks' || !pack.reporting) continue;
    const scheme = pack as unknown as Pick<Scheme, 'year_mark' | 'terms'>;
    out.push({
      year,
      grade,
      pack,
      learners: [...learners].map(([id, nickname]) => {
        const res = byLearner.get(id) ?? new Map<string, SlotResult>();
        return {
          learner_id: id,
          nickname,
          terms: [1, 2, 3, 4].map((term) => termMark(pack, scheme, term, res)),
          year: yearMark(pack, scheme, res),
          eligible: examEligible(scheme, res)
        };
      })
    });
  }
  return out.sort((a, b) => b.year - a.year || a.grade - b.grade);
}
