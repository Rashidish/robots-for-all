import { describe, expect, it } from 'vitest';
import { emptyTask, formFrom, parseCodes, problems, toArgs, type TaskRow } from './task';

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
