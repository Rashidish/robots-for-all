import { describe, expect, it } from 'vitest';
import {
  assignmentFrom,
  checklist,
  dayOf,
  dueAt,
  fillGroups,
  groupProblem,
  groupsFrom,
  openAt,
  photosInsteadOfNotes,
  type Evidence
} from './allocation';

const ids = ['a', 'b', 'c', 'd', 'e'];

describe('allocation groups', () => {
  it('fills pairs in order and puts an odd one out with the last pair', () => {
    const assign = fillGroups(ids, 2);
    expect(assign).toEqual({ a: 1, b: 1, c: 2, d: 2, e: 2 });
    const groups = groupsFrom(assign, ids);
    expect(groups).toEqual([
      ['a', 'b'],
      ['c', 'd', 'e']
    ]);
    expect(groupProblem('pairs', groups)).toBeNull();
    expect(assignmentFrom(groups)).toEqual(assign);
  });

  it('leaves out learners set to 0 and finds groups that are the wrong size', () => {
    const groups = groupsFrom({ a: 2, b: 0, c: 2, d: 1 }, ids);
    expect(groups).toEqual([['d'], ['a', 'c']]);
    expect(groupProblem('pairs', groups)).toBe('task_alloc_problem_pairs');
    expect(groupProblem('groups', [['a', 'b', 'c', 'd', 'e', 'f', 'g']])).toBe(
      'task_alloc_problem_groups'
    );
    expect(groupProblem('groups', [])).toBe('task_alloc_problem_empty');
    expect(groupProblem('individual', [])).toBeNull();
  });
});

describe('dates', () => {
  it('opens at the start of the day and is due at its end, on this phone', () => {
    expect(dayOf(openAt('2027-02-01'))).toBe('2027-02-01');
    expect(dayOf(dueAt('2027-02-08'))).toBe('2027-02-08');
    expect(new Date(dueAt('2027-02-08')) > new Date(openAt('2027-02-08'))).toBe(true);
    expect(dayOf(null)).toBe('');
  });
});

describe('evidence', () => {
  const task: Evidence = { code: 'required', photos: null, notes: 'required', answer_sheet: 'off' };
  it('offers photos instead of written notes', () => {
    expect(photosInsteadOfNotes(task)).toEqual({
      code: 'required',
      photos: { min: 1, max: 3 },
      notes: 'off',
      answer_sheet: 'off'
    });
  });
  it('lists only what is asked for', () => {
    expect(checklist(task)).toEqual([
      { key: 'code', required: true },
      { key: 'notes', required: true }
    ]);
    expect(
      checklist({ code: 'off', photos: { min: 0, max: 2 }, notes: 'off', answer_sheet: 'optional' })
    ).toEqual([
      { key: 'photos', required: false, min: 0, max: 2 },
      { key: 'answer_sheet', required: false }
    ]);
  });
});
