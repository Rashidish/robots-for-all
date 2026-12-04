import { describe, expect, it } from 'vitest';
import { planned, type HomeLessons, type WeekPlan } from './home-week';

const lessons: HomeLessons = {
  'p1-crank-01': {
    title: 'Crank',
    grades: [3],
    next: 'p1-cam-01',
    q: { en: 'Crank?', zu: 'Isondo?' }
  },
  'p1-cam-01': { title: 'Cam', grades: [3], next: null, q: { en: 'Cam?' } }
};
const plan = (extra: Partial<WeekPlan> = {}): WeekPlan => ({
  week: '2027-W02',
  lesson: null,
  off: false,
  school_off: false,
  recent_lesson: null,
  last_lesson: null,
  sent: 0,
  replies: null,
  help: [],
  ...extra
});

describe('the week’s question as the teacher sees it (PE-6)', () => {
  it('follows the same order as the daily job', () => {
    expect(planned(plan({ lesson: 'p1-cam-01', recent_lesson: 'p1-crank-01' }), lessons)).toEqual({
      lesson: 'p1-cam-01',
      question: 'Cam?'
    });
    expect(planned(plan({ recent_lesson: 'p1-crank-01' }), lessons, 'zu').question).toBe('Isondo?');
    expect(planned(plan({ last_lesson: 'p1-crank-01' }), lessons).lesson).toBe('p1-cam-01');
    expect(planned(plan({ last_lesson: 'p1-cam-01' }), lessons).lesson).toBeNull();
    expect(planned(plan({ recent_lesson: 'p1-gone-01' }), lessons).lesson).toBeNull();
  });
});
