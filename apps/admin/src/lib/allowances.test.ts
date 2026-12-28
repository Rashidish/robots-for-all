import { describe, expect, it } from 'vitest';
import { allowanceTotals, ALLOWANCE_LIMITS } from './allowances';

describe('allowances (AL-14)', () => {
  it('lists the six allowance limits', () => {
    expect(ALLOWANCE_LIMITS).toEqual([
      'accounts.teachers_per_organisation',
      'accounts.grades_per_organisation',
      'accounts.teachers_per_grade',
      'accounts.classes_per_teacher',
      'accounts.learners_per_class',
      'accounts.learners_per_organisation'
    ]);
  });

  it('adds each allowance over its groups', () => {
    const row = (limit_id: string, o: number, a: number, v: number) => ({
      limit_id,
      org_kind: 'school',
      quintile: null,
      province: null,
      organisations: o,
      at_allowance: a,
      over_allowance: v
    });
    const t = allowanceTotals([
      row('accounts.learners_per_class', 3, 1, 0),
      row('accounts.learners_per_class', 2, 1, 1),
      row('accounts.grades_per_organisation', 5, 0, 0)
    ]);
    expect(t.get('accounts.learners_per_class')).toEqual({ organisations: 5, at: 2, over: 1 });
    expect(t.get('accounts.grades_per_organisation')).toEqual({ organisations: 5, at: 0, over: 0 });
  });
});
