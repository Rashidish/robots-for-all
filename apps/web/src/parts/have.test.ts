import { describe, expect, it } from 'vitest';
import { HAVE_KEY, loadHave, saveHave } from './have';

function memory() {
  const kept = new Map<string, string>();
  return {
    kept,
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
    removeItem: (k: string) => void kept.delete(k)
  };
}

describe('parts I have, kept on this phone (project library PL-5)', () => {
  it('keeps the ticked parts and forgets them when none are ticked', () => {
    const store = memory();
    expect(loadHave(store)).toBeNull();
    saveHave(store, ['hobby-motor', 'skewer']);
    expect(store.kept.get(HAVE_KEY)).toBe('hobby-motor,skewer');
    expect(loadHave(store)).toEqual(['hobby-motor', 'skewer']);
    saveHave(store, []);
    expect(store.kept.has(HAVE_KEY)).toBe(false);
  });

  it('ignores anything that is not a part id, and storage that refuses', () => {
    const store = memory();
    store.setItem(HAVE_KEY, 'hobby-motor,<b>,skewer');
    expect(loadHave(store)).toEqual(['hobby-motor', 'skewer']);
    const refuses = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
      removeItem: () => undefined
    };
    expect(loadHave(refuses)).toBeNull();
    expect(() => saveHave(refuses, ['skewer'])).not.toThrow();
    expect(loadHave(null)).toBeNull();
  });
});
