import { describe, expect, it } from 'vitest';
import type { BadgeRecord } from '../../../../packages/badges/src/badge';
import { pathProgress } from './progress';

const record = (lesson: string, over: Partial<BadgeRecord> = {}): BadgeRecord => ({
  lesson_id: lesson,
  sheet_code: `${lesson}-abc123`,
  steps_done: 5,
  i_can: [true, true],
  built_working: true,
  recorded_at: '2026-12-19T10:00:00Z',
  ...over
});
const lessons = ['p1-wheel-01', 'p1-lever-01', 'p1-cam-01'];
const boxes = Object.fromEntries(lessons.map((l) => [`${l}-abc123`, 5]));

describe('path progress (LW-15)', () => {
  it('nothing done: the first lesson is next', () => {
    expect(pathProgress(lessons, [], boxes)).toEqual({ done: [], next: 'p1-wheel-01' });
  });

  it('counts only done lessons, in path order; the next is the first not done', () => {
    const records = [
      record('p1-lever-01'),
      // Not yet: an "I can" answered No does not count.
      record('p1-wheel-01', { i_can: [true, false] }),
      record('p2-motor-01')
    ];
    expect(pathProgress(lessons, records, boxes)).toEqual({
      done: ['p1-lever-01'],
      next: 'p1-wheel-01'
    });
  });

  it('a finished path has no next lesson', () => {
    expect(
      pathProgress(
        lessons,
        lessons.map((l) => record(l)),
        boxes
      )
    ).toEqual({
      done: lessons,
      next: null
    });
  });
});
