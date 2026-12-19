import { describe, expect, it } from 'vitest';
import { firstLesson, loadStart, saveStart, suggestLevel, type StartLesson } from './start-quiz';

describe('Where should I start? (LW-10)', () => {
  it('suggests a level from the age band, what you built before and what you have', () => {
    // Acceptance 4: age 9–12, never built, cardboard only: Explorer.
    expect(suggestLevel('nine', 'never', 'cardboard')).toBe('explorer');
    expect(suggestLevel('five', 'yes', 'motor')).toBe('explorer');
    expect(suggestLevel('adult', 'little', 'microbit')).toBe('builder');
    expect(suggestLevel('thirteen', 'yes', 'phone')).toBe('builder');
    expect(suggestLevel('nine', 'yes', 'microbit')).toBe('maker');
    expect(suggestLevel('nine', 'yes', 'motor')).toBe('maker');
    expect(suggestLevel('adult', 'yes', 'motor')).toBe('innovator');
  });

  it('finds a first lesson that fits what you have, at the level or below', () => {
    const lessons: (StartLesson & { title: string })[] = [
      { id: 'a', level: 'explorer', kit: 'cardboard', title: 'Rhino' },
      { id: 'b', level: 'builder', kit: 'phone', title: 'Blink' },
      { id: 'c', level: 'maker', kit: 'motor', title: 'Go' },
      { id: 'd', level: 'maker', kit: 'microbit', title: 'Night light' }
    ];
    expect(firstLesson(lessons, 'explorer', 'cardboard')?.id).toBe('a');
    expect(firstLesson(lessons, 'maker', 'microbit')?.id).toBe('d');
    expect(firstLesson(lessons, 'maker', 'cardboard')?.id).toBe('a');
    expect(firstLesson(lessons, 'innovator', 'motor')?.id).toBe('c');
    expect(firstLesson([], 'maker', 'motor')).toBeNull();
  });

  it('keeps only the level on the phone', () => {
    const map = new Map<string, string>();
    const store = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => void map.set(k, v)
    };
    expect(loadStart(store)).toBeNull();
    saveStart(store, 'maker');
    expect(loadStart(store)).toBe('maker');
    expect([...map.keys()]).toEqual(['rfa-you-start-v1']);
  });
});
