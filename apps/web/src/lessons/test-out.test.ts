import { describe, expect, it } from 'vitest';
import { nextLevel, testOutPassed, testOutQuestions, type CheckQuestion } from './test-out';

const q = (name: string, answer = 0): CheckQuestion => ({ q: name, choices: ['a', 'b'], answer });

describe('Test out (LW-11)', () => {
  it('takes up to five questions, one from each lesson in turn', () => {
    const picked = testOutQuestions([
      [q('a1'), q('a2'), q('a3'), q('a4')],
      [q('b1'), q('b2'), q('b3')],
      [q('c1'), q('c2'), q('c3')]
    ]);
    expect(picked.map((x) => x.q)).toEqual(['a1', 'b1', 'c1', 'a2', 'b2']);
    expect(testOutQuestions([[q('a1'), q('a2')]])).toEqual([]);
    expect(testOutQuestions([])).toEqual([]);
  });

  it('passes with at least 80% right', () => {
    const five = [q('1'), q('2'), q('3'), q('4'), q('5', 1)];
    expect(testOutPassed(five, [0, 0, 0, 0, 1])).toBe(true);
    expect(testOutPassed(five, [0, 0, 0, 0, 0])).toBe(true);
    expect(testOutPassed(five, [0, 0, 0, 1, 0])).toBe(false);
    expect(testOutPassed(five.slice(0, 3), [0, 0, null])).toBe(false);
    expect(testOutPassed([], [])).toBe(false);
  });

  it('starts you at the next level', () => {
    expect(nextLevel('builder')).toBe('maker');
    expect(nextLevel('entrepreneur')).toBeNull();
  });
});
