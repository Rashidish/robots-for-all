import { describe, expect, it } from 'vitest';
import { CAPS_PHASES } from '../../../../packages/settings/src/caps-data';
import type { CapsPhase } from '../../../../packages/settings/src/caps';
import { capsPage, usedCodes } from './page';

const phase: CapsPhase = {
  phase: 'senior',
  grades: [7, 8],
  status: 'gazetted',
  grade_rule: 'every',
  source: 'test',
  version: '2024',
  updated: '2026-12-10',
  codes: [
    {
      code: 'C.1',
      area: 'coding',
      summary: 'Algorithms',
      grades: [7, 8],
      by_grade: { '8': 'Algorithms with loops' },
      terms: { '7': [1, 2] }
    },
    { code: 'R.5', area: 'robotics', summary: 'Build a robot', grades: [8] }
  ]
};

const lessons = [
  { id: 'a', title: 'A', grades: [7, 8], caps: ['C.1'] },
  { id: 'b', title: 'B', grades: [8], caps: ['R.5'] },
  { id: 'c', title: 'C', grades: [3], caps: ['C.1'] }
];

describe('CAPS reference page (CR-4)', () => {
  it('groups codes by grade and area, with the per-grade wording, terms and lessons', () => {
    const [view] = capsPage([phase], lessons);
    expect(view?.grades.map((g) => g.grade)).toEqual([7, 8]);
    const seven = view?.grades[0];
    expect(seven?.areas).toEqual([
      {
        area: 'coding',
        rows: [
          { code: 'C.1', summary: 'Algorithms', terms: [1, 2], lessons: [{ id: 'a', title: 'A' }] }
        ]
      }
    ]);
    expect(seven?.codes).toBe(1);
    expect(seven?.covered).toBe(1);
    const eight = view?.grades[1];
    expect(eight?.areas.map((a) => a.area)).toEqual(['coding', 'robotics']);
    expect(eight?.areas[0]?.rows[0]?.summary).toBe('Algorithms with loops');
    expect(eight?.areas[0]?.rows[0]?.terms).toEqual([]);
    expect(eight?.areas[1]?.rows[0]?.lessons).toEqual([{ id: 'b', title: 'B' }]);
    // A Grade 3 lesson's C.1 is the Foundation Phase's C.1, not this one.
    expect(eight?.covered).toBe(2);
  });

  it('lists the codes lessons use once, in reference order', () => {
    expect(usedCodes([phase], lessons)).toEqual(['C.1', 'R.5']);
    expect(usedCodes([phase], [])).toEqual([]);
  });

  it('covers every grade from R to 9 in the real reference', () => {
    const grades = capsPage(CAPS_PHASES, []).flatMap((p) => p.grades.map((g) => g.grade));
    expect(grades).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });
});
