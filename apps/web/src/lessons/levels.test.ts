import { describe, expect, it } from 'vitest';
import { LEVELS, lessonLevel, levelReport } from './levels';
import { BADGE_LEVELS } from '../../../../packages/badges/src/badge';

describe('lesson levels (learn your way LW-7, LW-8)', () => {
  it('has five levels in order', () => {
    expect(LEVELS).toEqual(['explorer', 'builder', 'maker', 'innovator', 'entrepreneur']);
    // Level badges (LW-9) check against the same list.
    expect([...BADGE_LEVELS]).toEqual([...LEVELS]);
  });

  it('works a level out from phase, grades, hardware, AI and prerequisites', () => {
    expect(lessonLevel({ phase: 0, grades: [0] })).toBe('explorer');
    expect(lessonLevel({ phase: 1, grades: [3, 4] })).toBe('explorer');
    expect(lessonLevel({ phase: 1, grades: [3, 4], prerequisites: ['p1-crank-01'] })).toBe(
      'builder'
    );
    expect(lessonLevel({ phase: 1, grades: [7, 8] })).toBe('builder');
    expect(lessonLevel({ phase: 2, grades: [5], hardware: 'microbit' })).toBe('builder');
    expect(lessonLevel({ phase: 2, grades: [5], hardware: 'microbit-motor' })).toBe('maker');
    expect(lessonLevel({ phase: 2, grades: [5], ai: ['movement'] })).toBe('innovator');
    expect(lessonLevel({ phase: 3, grades: [7] })).toBe('innovator');
  });

  it('lets front matter override the rule', () => {
    expect(lessonLevel({ phase: 3, grades: [9], level: 'entrepreneur' })).toBe('entrepreneur');
    expect(lessonLevel({ phase: 2, grades: [5], level: 'explorer' })).toBe('explorer');
  });

  it('lists each level with its lessons for the build log', () => {
    const report = levelReport([
      { id: 'a', phase: 0, grades: [1] },
      { id: 'b', phase: 3, grades: [8] }
    ]);
    expect(report).toEqual([
      'explorer (1): a',
      'builder (0): -',
      'maker (0): -',
      'innovator (1): b',
      'entrepreneur (0): -'
    ]);
  });
});
