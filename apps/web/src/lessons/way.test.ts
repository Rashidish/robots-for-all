import { describe, expect, it } from 'vitest';
import { byLevel, loadWay, saveWay, WAY_KEY } from './way';

const store = () => {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v)
  };
};

describe('learn your way (LW-1, LW-2, LW-4)', () => {
  it('remembers the chosen way on the phone, and nothing before the first choice', () => {
    const s = store();
    expect(loadWay(s)).toBeNull();
    saveWay(s, 'you');
    expect(loadWay(s)).toBe('you');
    s.setItem(WAY_KEY, 'grade-5');
    expect(loadWay(s)).toBeNull();
    expect(loadWay(null)).toBeNull();
  });

  it('arranges For You by level, in level order, without empty levels', () => {
    const groups = byLevel([
      { id: 'b', phase: 3, grades: [8] },
      { id: 'a', phase: 1, grades: [3] },
      { id: 'c', phase: 1, grades: [4] }
    ]);
    expect(groups.map((g) => [g.level, g.lessons.map((l) => l.id)])).toEqual([
      ['explorer', ['a', 'c']],
      ['innovator', ['b']]
    ]);
  });
});
