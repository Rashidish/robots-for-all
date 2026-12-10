import { describe, expect, it } from 'vitest';
import {
  capsCodeProblems,
  capsReport,
  capsReferenceProblems,
  draftPhases,
  goLiveProblem,
  type CapsPhase
} from './caps';
import { CAPS_FILES, CAPS_PHASES, capsProblems } from './caps-data';

describe('the CAPS reference files (caps-reference CR-1)', () => {
  it('pass their own checks', () => {
    expect(capsReferenceProblems(CAPS_FILES)).toEqual([]);
  });

  it('cover Grade R to 9 once each', () => {
    const grades = CAPS_PHASES.flatMap((p) => p.grades).sort((a, b) => a - b);
    expect(grades).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it('match the seed lists', () => {
    const codes = (name: string) =>
      CAPS_PHASES.find((p) => p.phase === name)?.codes.map((c) => c.code) ?? [];
    const crd = [
      ...[1, 2, 3, 4, 5, 6, 7].map((n) => `C.${String(n)}`),
      ...[1, 2, 3, 4, 5, 6, 7].map((n) => `R.${String(n)}`),
      ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => `D.${String(n)}`)
    ];
    expect(codes('foundation')).toEqual(crd);
    expect(codes('senior')).toEqual(crd);
    // 4 strands × 3 grades × 4 terms, plus the 12 practical assessment tasks.
    expect(codes('intermediate')).toHaveLength(60);
    expect(codes('intermediate')).toContain('RS.6.3');
    expect(codes('intermediate')).toContain('PAT.4.1');
  });

  it('keep the Foundation N/A cells', () => {
    const f = CAPS_PHASES.find((p) => p.phase === 'foundation');
    const grades = (code: string) => f?.codes.find((c) => c.code === code)?.grades;
    expect(grades('C.7')).toEqual([1, 2, 3]);
    expect(grades('R.3')).toEqual([1, 2, 3]);
    expect(grades('D.4')).toEqual([1, 2, 3]);
    expect(grades('D.5')).toEqual([2, 3]);
    expect(grades('D.6')).toEqual([2, 3]);
    expect(grades('D.10')).toEqual([]);
  });

  it('give Senior codes terms per grade', () => {
    const s = CAPS_PHASES.find((p) => p.phase === 'senior');
    const r4 = s?.codes.find((c) => c.code === 'R.4');
    expect(r4?.terms).toEqual({ 7: [2, 3], 8: [2], 9: [4] });
    expect(r4?.by_grade?.['9']).toContain('space');
  });

  it('report broken files', () => {
    const phase: CapsPhase = {
      phase: 'foundation',
      grades: [0, 1],
      status: 'gazetted',
      grade_rule: 'every',
      source: 'x',
      version: '1',
      updated: '2026-12-10',
      codes: [
        { code: 'C.1', area: 'coding', summary: 'Plan a route', grades: [0, 1] },
        { code: 'C.1', area: 'coding', summary: 'Again', grades: [2] },
        { code: 'Q.1', area: 'maths', summary: 'one two '.repeat(16), grades: [0] },
        {
          code: 'R.1',
          area: 'robotics',
          summary: 'A robot',
          grades: [1],
          terms: { 0: [1], 1: [5] }
        }
      ]
    };
    expect(
      capsReferenceProblems({
        foundation: phase,
        senior: { ...phase, phase: 'senior', status: 'final', updated: 'soon', codes: [] }
      })
    ).toEqual([
      'content/caps/foundation.json: C.1: listed twice',
      'content/caps/foundation.json: C.1: "grades" must be grades of the phase (R, 1)',
      'content/caps/foundation.json: Q.1: not a CAPS code form we know',
      'content/caps/foundation.json: Q.1: "area" must be coding, robotics, digital',
      'content/caps/foundation.json: Q.1: the summary is over 30 words',
      "content/caps/foundation.json: R.1: terms for Grade 0, which the code isn't taught in",
      'content/caps/foundation.json: R.1: the Grade 1 terms must be 1 to 4',
      'content/caps/senior.json: Grade R is in foundation too',
      'content/caps/senior.json: Grade 1 is in foundation too',
      'content/caps/senior.json: "status" must be gazetted or draft',
      'content/caps/senior.json: "updated" must be a date like 2026-12-10',
      'content/caps/senior.json: "codes" must list the phase\'s codes'
    ]);
  });
});

describe('checking an item’s codes with its grades (CR-2, CR-3)', () => {
  it('reads a code in the phase of each grade', () => {
    expect(capsProblems(['C.1', 'R.6', 'D.7'], [0])).toEqual([]);
    expect(capsProblems(['R.3'], [0, 1])).toEqual(["R.3 isn't taught in Grade R (CAPS: N/A)"]);
    expect(capsProblems(['D.10'], [7, 8])).toEqual([]);
    expect(capsProblems(['D.10'], [3])).toEqual(["D.10 isn't taught in Grade 3 (CAPS: N/A)"]);
  });

  it('lets an item across two phases use codes from either', () => {
    // Grades 3–4: C.1 is a Foundation code (Grade 3), RS.4.1 the Grade 4 draft code.
    expect(capsProblems(['C.1', 'RS.4.1'], [3, 4])).toEqual([]);
    // Grades 6–7: R.3 is Senior's, RS.6.3 Grade 6's.
    expect(capsProblems(['R.3', 'RS.6.3'], [6, 7])).toEqual([]);
  });

  it('needs the draft codes’ own grade', () => {
    expect(capsProblems(['RS.6.3'], [4, 5])).toEqual([
      'RS.6.3 is a Grade 6 code: add Grade 6 or remove it'
    ]);
    expect(capsProblems(['RS.4.1'], [7])).toEqual(["RS.4.1 isn't a CAPS code for Grade 7"]);
    expect(capsProblems(['R.3'], [5])).toEqual(["R.3 isn't a CAPS code for Grade 5"]);
  });

  it('names codes of an unknown form', () => {
    expect(capsCodeProblems(CAPS_PHASES, ['X.1'], [1])).toEqual([
      '"X.1" is not a CAPS code (C.1–7, R.1–7, D.1–10; Grades 4–6: AC, RS, IE, AS or PAT.<grade>.<term>)'
    ]);
  });
});

describe('go-live check (spec §2)', () => {
  it('names the phases still built from a draft', () => {
    expect(draftPhases(CAPS_PHASES).map((p) => p.phase)).toEqual(['intermediate']);
    expect(goLiveProblem(CAPS_PHASES)).toContain('intermediate (Grades 4, 5, 6, 2021-draft)');
    expect(goLiveProblem(CAPS_PHASES.filter((p) => p.status !== 'draft'))).toBeNull();
  });
});

describe('the CAPS report (CR-6)', () => {
  it('lists every item whose codes no longer fit, under the reference versions', () => {
    const items = [
      { where: 'content/lessons/j-robot-01', codes: ['R.1', 'R.3'], grades: [0] },
      { where: 'content/machines/gear', codes: ['RS.6.3'], grades: [6] },
      { where: 'content/recipes/rhino', codes: ['D.10', 'RS.6.3'], grades: [3, 4] }
    ];
    expect(capsReport(CAPS_PHASES, items)).toEqual([
      "CAPS codes that don't fit the reference (foundation 2024 (2026-12-10), intermediate 2021-draft (2026-12-10), senior 2024 (2026-12-10)); fix each item or the reference:",
      "content/lessons/j-robot-01: caps: R.3 isn't taught in Grade R (CAPS: N/A)",
      "content/recipes/rhino: caps: D.10 isn't taught in Grade 3 (CAPS: N/A)",
      'content/recipes/rhino: caps: RS.6.3 is a Grade 6 code: add Grade 6 or remove it'
    ]);
    expect(capsReport(CAPS_PHASES, items.slice(1, 2))).toEqual([]);
  });
});
