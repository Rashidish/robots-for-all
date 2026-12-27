import { describe, expect, it } from 'vitest';
import { readTimes, recordTime, timeWords, weekNumber, weeklyNugget, TIMES_KEY } from './replay';

function memory(): Pick<Storage, 'getItem' | 'setItem'> & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v)
  };
}

describe('the weekly Nugget (NG-16)', () => {
  const ids = ['a-one', 'b-two', 'c-three', 'd-four', 'e-five'];

  it('turns over at midnight on Monday in South Africa, not in UTC', () => {
    // Sunday 11 January 2026, 23:30 in South Africa is 21:30 UTC: still week 0.
    expect(weekNumber(Date.UTC(2026, 0, 11, 21, 30))).toBe(0);
    // Monday 12 January 00:30 in South Africa is Sunday 22:30 UTC: week 1 already.
    expect(weekNumber(Date.UTC(2026, 0, 11, 22, 30))).toBe(1);
  });

  it('is the same all week and the same whatever order the list comes in', () => {
    const monday = Date.UTC(2026, 11, 28, 6);
    const sunday = Date.UTC(2027, 0, 3, 20);
    expect(weeklyNugget(ids, monday)).toBe(weeklyNugget([...ids].reverse(), sunday));
  });

  it('moves to another Nugget the next week and visits every one', () => {
    const start = Date.UTC(2026, 11, 28, 6);
    const week = 7 * 24 * 60 * 60 * 1000;
    const picks = [0, 1, 2, 3, 4].map((w) => weeklyNugget(ids, start + w * week));
    expect(picks[0]).not.toBe(picks[1]);
    expect(new Set(picks).size).toBe(ids.length);
  });

  it('works for dates before the first week and has nothing to pick from an empty list', () => {
    expect(weeklyNugget(ids, Date.UTC(2025, 5, 1))).not.toBeNull();
    expect(weeklyNugget([], Date.UTC(2026, 11, 28))).toBeNull();
  });
});

describe('timed mode (NG-16)', () => {
  it('keeps the best time on the phone', () => {
    const s = memory();
    expect(recordTime(s, 'to-the-tree', 12_000)).toBe(12_000);
    expect(recordTime(s, 'to-the-tree', 15_000)).toBe(12_000);
    expect(recordTime(s, 'to-the-tree', 9_500)).toBe(9_500);
    expect(readTimes(s)).toEqual({ 'to-the-tree': 9_500 });
  });

  it('leaves out anything broken', () => {
    const s = memory();
    s.data.set(TIMES_KEY, JSON.stringify({ a: 5, b: 'fast', c: -1 }));
    expect(readTimes(s)).toEqual({ a: 5 });
    s.data.set(TIMES_KEY, '{not json');
    expect(readTimes(s)).toEqual({});
    expect(readTimes(null)).toEqual({});
  });

  it('says a time in seconds, or minutes and seconds', () => {
    expect(timeWords(9_540)).toEqual({ minutes: 0, seconds: '9.5' });
    expect(timeWords(83_000)).toEqual({ minutes: 1, seconds: '23' });
  });
});
