import { describe, expect, it } from 'vitest';
import type { Challenge } from '../../../../packages/sim/src/tryit';
import {
  classLink,
  fixedTarget,
  hintKey,
  hintsToShow,
  readStars,
  saveStars,
  STARS_KEY,
  targetText
} from './challenge';

const slow: Challenge = {
  id: 'slow_and_strong',
  machine: 'gear-train',
  measure: 'ratio',
  targets: [2, 3, 4],
  levels: ['middle'],
  hints: 2,
  changes: 3
};

function memory(): Storage {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v)
  } as Storage;
}

describe('stars on the device', () => {
  it('keeps the best stars; a worse go takes none away', () => {
    const store = memory();
    expect(saveStars(store, 'a', 2)).toEqual({ a: 2 });
    expect(saveStars(store, 'a', 1)).toEqual({ a: 2 });
    expect(saveStars(store, 'a', 3)).toEqual({ a: 3 });
    expect(readStars(store)).toEqual({ a: 3 });
  });

  it('ignores anything that is not stars, and works without storage', () => {
    const store = memory();
    store.setItem(STARS_KEY, JSON.stringify({ a: 9, b: 'x', c: 2 }));
    expect(readStars(store)).toEqual({ c: 2 });
    store.setItem(STARS_KEY, 'not json');
    expect(readStars(store)).toEqual({});
    expect(readStars(null)).toEqual({});
    expect(saveStars(null, 'a', 1)).toEqual({ a: 1 });
  });
});

describe('the goal and hints', () => {
  it('writes the target plainly', () => {
    expect(targetText(slow, 3)).toBe('3');
    expect(targetText(slow, 2.5)).toBe('2.5');
    expect(targetText({ ...slow, percent: true }, 0.625)).toBe('62.5');
  });

  it('hints come after two tries, one more each try', () => {
    expect([0, 1, 2, 3, 4].map((t) => hintsToShow(slow, t))).toEqual([0, 0, 1, 2, 2]);
    expect(hintKey(slow, 1)).toBe('tryit_ch_slow_and_strong_hint_two');
  });
});

describe('the same target for the class', () => {
  it('reads a teacher’s link, only with one of the challenge’s targets', () => {
    expect(fixedTarget('?tryit=slow_and_strong&target=4', [slow])).toEqual({
      id: 'slow_and_strong',
      target: 4
    });
    expect(fixedTarget('?tryit=slow_and_strong&target=7', [slow])).toBeNull();
    expect(fixedTarget('?tryit=other&target=4', [slow])).toBeNull();
    expect(fixedTarget('', [slow])).toBeNull();
  });

  it('makes the link from the page', () => {
    expect(classLink('https://robotsforall.org.za/machines/gear-train/?x=1', 'slow', 3)).toBe(
      'https://robotsforall.org.za/machines/gear-train/?x=1&tryit=slow&target=3#tryit-title'
    );
  });
});
