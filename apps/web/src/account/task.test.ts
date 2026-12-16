import { describe, expect, it } from 'vitest';
import {
  blankCriterion,
  emptyTask,
  formFrom,
  fromLibrary,
  parseCodes,
  problems,
  rubricProblems,
  toArgs,
  type TaskRow
} from './task';

describe('the task form (ASM-4b1)', () => {
  const ready = {
    ...emptyTask('Crank rhino build', 'en'),
    codes: 'r.5, C.2',
    topic: 'Mechanisms',
    marks: '20',
    brief: 'Build a rhino whose head nods when you turn the crank.',
    photosMin: 1,
    photosMax: 3
  };

  it('says what is missing', () => {
    expect(problems(emptyTask('', 'en'))).toEqual([
      'task_title',
      'task_topic',
      'task_marks_or_rubric',
      'task_brief'
    ]);
    expect(problems(ready)).toEqual([]);
    expect(problems({ ...ready, codes: 'X.1' })).toEqual(['task_codes']);
    expect(problems({ ...ready, marks: '0' })).toEqual(['task_marks']);
    expect(problems({ ...ready, marks: '', rubric: 'robotics-project' })).toEqual([]);
    expect(problems({ ...ready, photosMin: 4, photosMax: 2 })).toEqual(['task_photos']);
    expect(problems({ ...ready, lesson: 'crank' })).toEqual(['task_lesson']);
  });

  it('sends what the database checks, and reads it back', () => {
    expect(parseCodes(' c.2;R.5  d.10 ')).toEqual(['C.2', 'R.5', 'D.10']);
    const args = toArgs('p1', 't1-practical', ready);
    expect(args).toMatchObject({
      p_codes: ['R.5', 'C.2'],
      p_marks: 20,
      p_memo: null,
      p_rubric: null,
      p_evidence: { code: 'off', photos: { min: 1, max: 3 }, notes: 'off', answer_sheet: 'off' }
    });
    expect(toArgs('p1', 't1-test', { ...ready, photosMax: 0 }).p_evidence.photos).toBeNull();
    // A short video (SUB-6b2c): no key unless the task asks for one.
    expect('video' in toArgs('p1', 't1-test', ready).p_evidence).toBe(false);
    expect(toArgs('p1', 't1-test', { ...ready, video: 'silent' }).p_evidence).toMatchObject({
      video: { sound: 'off' }
    });
    expect(toArgs('p1', 't1-test', { ...ready, video: 'sound' }).p_evidence).toMatchObject({
      video: { sound: 'on' }
    });
    const row = {
      title: 'Crank rhino build',
      caps_codes: ['R.5', 'C.2'],
      topic: 'Mechanisms',
      marks: 20,
      duration_minutes: 60,
      brief: ready.brief,
      memo: null,
      rubric_id: null,
      lesson_id: null,
      language: 'en',
      resources: null,
      evidence: args.p_evidence
    } as unknown as TaskRow;
    expect(formFrom(row)).toEqual({ ...ready, codes: 'R.5, C.2' });
  });
});

describe('school rubrics (ASM-4b3)', () => {
  it('sends a school rubric apart from a library one', () => {
    const f = { ...emptyTask('Crank rhino', 'en'), rubric: 'school:abc' };
    expect(toArgs('p1', 't1-practical', f)).toMatchObject({
      p_rubric: null,
      p_school_rubric: 'abc'
    });
    expect(toArgs('p1', 't1-practical', { ...f, rubric: 'robotics-project' })).toMatchObject({
      p_rubric: 'robotics-project',
      p_school_rubric: null
    });
  });

  it('starts from the library in the page language, and checks the words', () => {
    const r = fromLibrary(
      {
        id: 'robotics-project',
        kind: 'rubric',
        grades: [5],
        titles: { en: 'Robotics project' },
        words: {
          en: {
            title: 'Robotics project',
            criteria: [
              { name: 'Design', levels: ['a1', 'b2', 'c3', 'd4'] },
              { name: 'Build', levels: ['a1', 'b2', 'c3', 'd4'] }
            ]
          }
        }
      },
      'zu'
    );
    expect(r).toMatchObject({ kind: 'rubric', based_on: 'robotics-project', language: 'zu' });
    expect(r.criteria).toHaveLength(2);
    expect(rubricProblems(r)).toEqual([]);
    expect(rubricProblems({ title: 'x', criteria: [blankCriterion('rubric')] })).toEqual([
      'task_rubric_problem_title',
      'task_rubric_problem_count',
      'task_rubric_problem_words'
    ]);
    expect(blankCriterion('checklist')).toEqual({ name: '', levels: [] });
  });
});
