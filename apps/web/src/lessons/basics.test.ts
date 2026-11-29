import { describe, expect, it } from 'vitest';
import { basicsDone, BASICS_FLAG, markBasicsDone, needsBasics } from './basics';

const store = () => {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v)
  };
};

describe('Microcontroller basics note', () => {
  it('shows on lessons with hardware or a starter program, never on p2-mcu-01 itself', () => {
    expect(needsBasics({ id: 'p2-display-01', hardware: 'microbit', starter_program: 'x' })).toBe(
      true
    );
    expect(needsBasics({ id: 'p2-art-01', hardware: 'none', starter_program: 'x' })).toBe(true);
    expect(needsBasics({ id: 'p1-crank-01', hardware: 'none', starter_program: null })).toBe(false);
    expect(needsBasics({ id: 'p2-mcu-01', hardware: 'microbit', starter_program: 'x' })).toBe(
      false
    );
  });

  it('remembers on this device that it is done', () => {
    const s = store();
    expect(basicsDone(s)).toBe(false);
    expect(markBasicsDone(s)).toBe(true);
    expect(s.getItem(BASICS_FLAG)).toBe('1');
    expect(basicsDone(s)).toBe(true);
  });

  it('treats blocked storage as not done, and never throws', () => {
    const blocked = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      }
    };
    expect(basicsDone(blocked)).toBe(false);
    expect(markBasicsDone(blocked)).toBe(false);
    expect(basicsDone(null)).toBe(false);
    expect(markBasicsDone(null)).toBe(false);
  });
});
