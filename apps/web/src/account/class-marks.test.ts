import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { packSchema } from '../../../../packages/assess/src/pack';
import { classMarks, type MarkRow, type PackMarks } from './class-marks';

// The intermediate pack, shaped as /assessment-packs.json gives it.
const raw = packSchema.parse(
  JSON.parse(readFileSync('content/assessment-packs/intermediate/2027.json', 'utf8'))
);
const scheme = raw.schemes.find((s) => s.default);
if (!scheme) throw new Error('no default scheme');
const PACK = {
  phase: raw.phase,
  year: raw.year,
  version: raw.version,
  grades: raw.grades,
  kind: raw.kind,
  scheme: scheme.id,
  label: scheme.label,
  pending: false,
  slots: [],
  reporting: raw.reporting,
  year_mark: scheme.year_mark,
  terms: scheme.terms.map((t) => ({
    term: t.term,
    slots: t.slots.map((s) => ({ id: s.id, type: s.type }))
  }))
} as PackMarks;

const row = (
  learner: string,
  slot: string | null,
  status: MarkRow['status'] = null,
  percent: number | null = null
): MarkRow => ({
  learner_id: learner,
  nickname: learner.toUpperCase(),
  year: slot ? 2027 : null,
  grade: slot ? 5 : null,
  slot_id: slot,
  status,
  percent,
  released: false
});

describe('term and year marks for a class (ASM-5c2)', () => {
  const [set] = classMarks(
    [PACK],
    [
      row('a', 't1-test', 'marked', 70),
      row('a', 't1-practical', 'marked', 80),
      row('b', 't1-test', 'missing'),
      row('b', 't1-practical', 'excused'),
      row('c', 't1-test'),
      row('c', 't1-practical'),
      row('d', null)
    ]
  );
  const of = (id: string) => set?.learners.find((l) => l.learner_id === id);

  it('works out term 1 and the year mark to date with the code', () => {
    expect(set).toMatchObject({ year: 2027, grade: 5 });
    expect(of('a')?.terms[0]).toMatchObject({ rounded: 75, pending: [], complete: true });
    expect(of('a')?.year.rounded).toBe(75);
    expect(of('a')?.year.level).toBe(6);
    expect(of('a')?.year.pending).toContain('t4-exam');
    expect(of('a')?.eligible).toBe(true);
  });

  it('re-weights an excused task, counts a missing one as 0 and flags the exam', () => {
    expect(of('b')?.terms[0]).toMatchObject({
      rounded: 0,
      excused: ['t1-practical'],
      missing: ['t1-test']
    });
    expect(of('b')?.eligible).toBe(false);
  });

  it('shows nothing yet for a learner not marked, and lists every learner', () => {
    expect(of('c')?.terms[0]).toMatchObject({ percent: null, level: null });
    expect(of('c')?.terms[0]?.pending).toEqual(['t1-test', 't1-practical']);
    expect(of('d')?.year.percent).toBeNull();
    expect(set?.learners).toHaveLength(4);
  });

  it('leaves out a year and grade with no marks pack', () => {
    expect(classMarks([], [row('a', 't1-test', 'marked', 50)])).toEqual([]);
  });
});
