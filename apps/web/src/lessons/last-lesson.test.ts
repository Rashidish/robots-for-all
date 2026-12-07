import { describe, expect, it } from 'vitest';
import { readLastLesson, saveLastLesson } from './last-lesson';

const memory = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    m
  };
};

describe('the last lesson on this phone', () => {
  it('is empty at first and when storage is blocked', () => {
    expect(readLastLesson(memory())).toBeNull();
    expect(readLastLesson(null)).toBeNull();
    const broken = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      }
    };
    expect(() => saveLastLesson(broken, { id: 'p1-crank-01', title: 'Crank' })).not.toThrow();
    expect(readLastLesson(broken)).toBeNull();
  });

  it('keeps the slide reached when the handbook view of the same lesson opens again', () => {
    const s = memory();
    saveLastLesson(s, { id: 'p1-crank-01', title: 'Crank', step: 3, steps: 7 });
    saveLastLesson(s, { id: 'p1-crank-01', title: 'Crank' });
    expect(readLastLesson(s)).toEqual({ id: 'p1-crank-01', title: 'Crank', step: 3, steps: 7 });
    saveLastLesson(s, { id: 'p1-gear-01', title: 'Gears' });
    expect(readLastLesson(s)).toEqual({ id: 'p1-gear-01', title: 'Gears' });
  });

  it('ignores anything that is not a lesson it saved', () => {
    const s = memory();
    for (const bad of [
      'nope',
      '{"id":"../x","title":"t"}',
      '{"id":"a","title":"t","step":9,"steps":3}',
      '{"id":"a","title":""}'
    ]) {
      s.m.set('rfa-last-lesson', bad);
      expect(readLastLesson(s)).toBeNull();
    }
  });
});
