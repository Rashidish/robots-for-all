import { describe, expect, it } from 'vitest';
import {
  certificateNeeds,
  COURSES_KEY,
  courseOutbox,
  eventCall,
  finalPassed,
  followUpDue,
  giveFeedback,
  hoursDone,
  mergeRecord,
  nextModule,
  passedElsewhere,
  passModule,
  pickQuestions,
  readCourse,
  readRecord,
  recordFinal,
  saveFollowUp,
  savePractice,
  withShared,
  wordCount
} from './progress';

const memory = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init));
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v)
  };
};

describe('teacher course progress on the phone (TPD-1)', () => {
  it('records module passes, the next module and the hours done', () => {
    const s = memory();
    const mods = ['caps-subject-foundation', 'ct-unplugged', 'teaching-no-lab'];
    expect(nextModule(mods, readCourse(s, 'c'))).toBe('caps-subject-foundation');
    passModule(s, 'c', 'caps-subject-foundation', '2026-12-03');
    passModule(s, 'c', 'ct-unplugged', '2026-12-04');
    const c = readCourse(s, 'c');
    expect(nextModule(mods, c)).toBe('teaching-no-lab');
    expect(hoursDone({ 'caps-subject-foundation': 75, 'ct-unplugged': 90 }, c)).toBe(2.8);
    passModule(s, 'c', 'teaching-no-lab', '2026-12-05');
    expect(nextModule(mods, readCourse(s, 'c'))).toBeNull();
    expect(readCourse(s, 'other').modules).toEqual({});
  });

  it('keeps the best final check: 70% passes, a worse retry never undoes it', () => {
    const s = memory();
    recordFinal(s, 'c', 8, 12, '2026-12-03');
    expect(finalPassed(readCourse(s, 'c'))).toBe(false);
    recordFinal(s, 'c', 9, 12, '2026-12-04');
    expect(finalPassed(readCourse(s, 'c'))).toBe(true);
    recordFinal(s, 'c', 3, 12, '2026-12-05');
    expect(readCourse(s, 'c').final).toEqual({ score: 9, total: 12, on: '2026-12-04' });
  });

  it('remembers feedback once per module and course; survives bad storage', () => {
    const s = memory();
    giveFeedback(s, 'c', 'ct-unplugged');
    giveFeedback(s, 'c', 'ct-unplugged');
    giveFeedback(s, 'c', 'course');
    expect(readCourse(s, 'c').feedback).toEqual(['ct-unplugged', 'course']);
    expect(readCourse(memory({ [COURSES_KEY]: 'nonsense' }), 'c')).toEqual({
      modules: {},
      feedback: []
    });
    expect(readCourse(null, 'c').modules).toEqual({});
  });

  it('picks the asked number of different questions from the bank', () => {
    const bank = [1, 2, 3, 4, 5, 6];
    const picked = pickQuestions(bank, 4, () => 0.5);
    expect(picked).toHaveLength(4);
    expect(new Set(picked).size).toBe(4);
    expect(picked.every((q) => bank.includes(q))).toBe(true);
  });

  it('turns each queued step into its database call', () => {
    const q = courseOutbox(memory());
    q.add({ id: 'a', kind: 'module', course: 'c', module: 'm', on: '2026-12-03' });
    expect(q.pending()).toHaveLength(1);
    expect(
      eventCall({ id: 'a', kind: 'final', course: 'c', score: 9, total: 12, on: 'd' })
    ).toEqual({
      fn: 'record_final_check',
      args: { p_id: 'a', p_course: 'c', p_score: 9, p_total: 12, p_on: 'd' }
    });
    expect(
      eventCall({
        id: 'b',
        kind: 'feedback',
        course: 'c',
        module: null,
        ratings: { content: 5, method: 4, pace: 3, usefulness: 5 },
        comment: '  ',
        on: 'd'
      }).args
    ).toMatchObject({ p_module: null, p_content: 5, p_comment: null });
  });
});

describe('the end of a course (TPD-2)', () => {
  it('counts words as the database does', () => {
    expect(wordCount('')).toBe(0);
    expect(wordCount('  one   two\nthree ')).toBe(3);
  });

  it('lists what the certificate still needs, until everything is done', () => {
    const s = memory();
    const modules = ['a', 'b'];
    expect(certificateNeeds(modules, readCourse(s, 'c'))).toEqual([
      'modules',
      'final',
      'feedback',
      'practice'
    ]);
    passModule(s, 'c', 'a', '2026-12-01');
    passModule(s, 'c', 'b', '2026-12-01');
    recordFinal(s, 'c', 4, 5, '2026-12-02');
    giveFeedback(s, 'c', 'course');
    expect(certificateNeeds(modules, readCourse(s, 'c'))).toEqual(['practice']);
    savePractice(s, 'c', '2026-12-03');
    expect(readCourse(s, 'c').practice).toBe('2026-12-03');
    expect(certificateNeeds(modules, readCourse(s, 'c'))).toEqual([]);
  });

  it('sends a reflection as a practice task', () => {
    expect(
      eventCall({
        id: 'x',
        kind: 'reflection',
        course: 'c',
        text: 'We taught it.',
        on: '2026-12-03'
      })
    ).toEqual({
      fn: 'give_reflection',
      args: {
        p_id: 'x',
        p_course: 'c',
        p_kind: 'practice',
        p_body: 'We taught it.',
        p_on: '2026-12-03'
      }
    });
  });
});

describe('shared modules, the training record and the follow-up (TPD-3)', () => {
  it('every pass is a new row; a shared module passed elsewhere counts here', () => {
    const s = memory();
    passModule(s, 'crr-foundation', 'ct-unplugged', '2026-11-01', 'a');
    passModule(s, 'crr-foundation', 'ct-unplugged', '2026-11-20', 'b');
    expect(readRecord(s).map((r) => r.id)).toEqual(['a', 'b']);
    expect(passedElsewhere(readRecord(s), 'crr-intermediate', 'ct-unplugged')?.on).toBe(
      '2026-11-20'
    );
    expect(passedElsewhere(readRecord(s), 'crr-foundation', 'ct-unplugged')).toBeNull();
    const there = withShared(
      readCourse(s, 'crr-intermediate'),
      'crr-intermediate',
      ['ct-unplugged', 'mechanisms'],
      readRecord(s)
    );
    expect(there.modules).toEqual({ 'ct-unplugged': '2026-11-20' });
    expect(nextModule(['ct-unplugged', 'mechanisms'], there)).toBe('mechanisms');
  });

  it('joins the phone and the account by id, newest first', () => {
    const a = { id: 'a', course: 'c', module: 'm', on: '2026-11-01' };
    const b = { id: 'b', course: 'c', module: 'n', on: '2026-11-05' };
    expect(mergeRecord([a], [a, b])).toEqual([b, a]);
  });

  it('asks for the follow-up 30 days after the practice reflection, once', () => {
    const s = memory();
    savePractice(s, 'c', '2026-11-01');
    expect(followUpDue(readCourse(s, 'c'), '2026-11-30')).toBe(false);
    expect(followUpDue(readCourse(s, 'c'), '2026-12-01')).toBe(true);
    saveFollowUp(s, 'c', '2026-12-01');
    expect(followUpDue(readCourse(s, 'c'), '2026-12-31')).toBe(false);
    expect(
      eventCall({
        id: 'x',
        kind: 'reflection',
        reflection: 'follow_up',
        course: 'c',
        text: 'More',
        on: '2026-12-01'
      }).args['p_kind']
    ).toBe('follow_up');
  });
});
