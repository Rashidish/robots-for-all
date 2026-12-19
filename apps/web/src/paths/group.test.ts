import { describe, expect, it } from 'vitest';
import type { BadgeRecord } from '../../../../packages/badges/src/badge';
import { groupPaths, type IndexPath } from './group';

const record = (lesson: string): BadgeRecord => ({
  lesson_id: lesson,
  sheet_code: `${lesson}-abc123`,
  steps_done: 5,
  i_can: [true, true],
  built_working: true,
  recorded_at: '2026-12-19T10:00:00Z'
});
const path = (id: string, lessons: string[]): IndexPath => ({
  id,
  name: `Path ${id}`,
  level: 'explorer',
  lessons: lessons.map((l) => ({ id: l, title: `Lesson ${l}` }))
});
const index = [path('robot-pet', ['a-one', 'a-two']), path('first-code', ['b-one'])];
const boxes = Object.fromEntries(['a-one', 'a-two', 'b-one'].map((l) => [`${l}-abc123`, 5]));

describe("a group's path on the learner's page (LW-16)", () => {
  it('shows the next lesson and how many are done', () => {
    expect(groupPaths(['robot-pet'], index, [record('a-one')], boxes)).toEqual([
      {
        id: 'robot-pet',
        name: 'Path robot-pet',
        done: 1,
        total: 2,
        next: { id: 'a-two', title: 'Lesson a-two' }
      }
    ]);
  });

  it('leaves out paths this build does not have, and puts finished paths last', () => {
    const out = groupPaths(['first-code', 'gone', 'robot-pet'], index, [record('b-one')], boxes);
    expect(out.map((p) => [p.id, p.next?.id ?? null])).toEqual([
      ['robot-pet', 'a-one'],
      ['first-code', null]
    ]);
  });
});
