import { describe, expect, it } from 'vitest';
import { CHECKS_KEY, checkColumns, mark, readScores, saveScore } from './checks';

const memory = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init));
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    raw: () => m.get(CHECKS_KEY)
  };
};

describe('before-and-after checks on the phone (IR-5)', () => {
  it('marks answers; an unanswered question is wrong', () => {
    expect(mark([0, 1, 2, 1], [0, 1, 2, 1])).toBe(4);
    expect(mark([0, 1, 2, 1], [0, null, 1, 1])).toBe(2);
    expect(mark([0, 1, 2], [])).toBe(0);
  });

  it('keeps both scores per learner and lesson, and gives them to the record', () => {
    const s = memory();
    saveScore(s, 'kid-a', 'p2-mcu-01', 'before', 1, 4);
    saveScore(s, 'kid-b', 'p2-mcu-01', 'before', 3, 4);
    saveScore(s, 'kid-a', 'p2-mcu-01', 'after', 4, 4);
    expect(readScores(s, 'kid-a', 'p2-mcu-01')).toEqual({ total: 4, before: 1, after: 4 });
    expect(readScores(s, 'kid-b', 'p2-mcu-01')).toEqual({ total: 4, before: 3 });
    expect(readScores(s, 'kid-c', 'p2-mcu-01')).toBeNull();
    expect(checkColumns(readScores(s, 'kid-a', 'p2-mcu-01'))).toEqual({
      check_total: 4,
      check_before: 1,
      check_after: 4
    });
    expect(checkColumns(readScores(s, 'kid-b', 'p2-mcu-01'))).toEqual({
      check_total: 4,
      check_before: 3,
      check_after: null
    });
    expect(checkColumns(null)).toEqual({});
  });

  it('a changed check starts again; nonsense is refused or read as nothing', () => {
    const s = memory();
    saveScore(s, 'kid-a', 'p1-crank-01', 'before', 2, 4);
    saveScore(s, 'kid-a', 'p1-crank-01', 'after', 3, 5);
    expect(readScores(s, 'kid-a', 'p1-crank-01')).toEqual({ total: 5, after: 3 });
    saveScore(s, 'kid-a', 'p1-crank-01', 'before', 7, 5);
    saveScore(s, 'kid-a', 'p1-crank-01', 'before', 1, 9);
    expect(readScores(s, 'kid-a', 'p1-crank-01')).toEqual({ total: 5, after: 3 });
    const bad = memory({
      [CHECKS_KEY]: JSON.stringify({ k: { l: { total: 4, before: 9 }, m: { total: 2, after: 1 } } })
    });
    expect(readScores(bad, 'k', 'l')).toBeNull();
    expect(readScores(bad, 'k', 'm')).toBeNull();
    expect(readScores(memory({ [CHECKS_KEY]: 'not json' }), 'k', 'l')).toBeNull();
    expect(readScores(null, 'k', 'l')).toBeNull();
  });

  it('keeps the latest 50 lessons per learner', () => {
    const s = memory();
    for (let i = 0; i < 55; i++) saveScore(s, 'kid', `p1-x-${i}`, 'before', 1, 3);
    const kept = Object.keys((JSON.parse(s.raw() ?? '{}') as Record<string, object>).kid ?? {});
    expect(kept).toHaveLength(50);
    expect(kept[0]).toBe('p1-x-5');
  });
});
