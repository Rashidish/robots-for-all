import { describe, expect, it } from 'vitest';
import { fetchSets, keptSets, readSets, setChoices, setTarget, type SetTopic } from './sets';

const topics: SetTopic[] = [
  {
    topic: 'cam',
    title: 'Cam',
    challenges: [
      { id: 'gentle_lift', targets: [10, 12], percent: false },
      { id: 'big_lift', targets: [30], percent: false }
    ]
  }
];

function memory(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v)
  } as Storage;
}

describe('class challenge sets (TI-c2c1)', () => {
  it('saves the picked challenges with a target only when it is one of theirs', () => {
    expect(
      setChoices(
        topics,
        { gentle_lift: true, big_lift: true },
        { gentle_lift: '12', big_lift: '7' }
      )
    ).toEqual([
      { challenge: 'gentle_lift', target: 12 },
      { challenge: 'big_lift', target: null }
    ]);
    expect(setChoices(topics, { gentle_lift: false }, {})).toEqual([]);
    expect(setChoices(topics, { gentle_lift: true }, { gentle_lift: '' })).toEqual([
      { challenge: 'gentle_lift', target: null }
    ]);
  });

  it('reads rows, dropping bad ids; a target counts only when it is the challenge’s', () => {
    const sets = readSets([
      { challenge_id: 'gentle_lift', target: '12' },
      { challenge_id: 'big_lift', target: null },
      { challenge_id: 'Bad!', target: 1 }
    ]);
    expect(sets).toEqual({ gentle_lift: 12, big_lift: null });
    expect(setTarget(sets, { id: 'gentle_lift', targets: [10, 12] })).toBe(12);
    expect(setTarget(sets, { id: 'gentle_lift', targets: [10] })).toBeNull();
    expect(setTarget(sets, { id: 'big_lift', targets: [30] })).toBeNull();
    expect(readSets('nope')).toEqual({});
  });

  it('keeps the last sets per learner for offline, and uses them when the fetch fails', async () => {
    const store = memory();
    const ok = (async () =>
      new Response(JSON.stringify([{ challenge_id: 'big_lift', target: 30 }]))) as typeof fetch;
    expect(await fetchSets(store, 'a', 'tok', ok)).toEqual({ big_lift: 30 });
    expect(keptSets(store, 'a')).toEqual({ big_lift: 30 });
    expect(keptSets(store, 'b')).toEqual({});
    const down = (async () => {
      throw new Error('offline');
    }) as typeof fetch;
    expect(await fetchSets(store, 'a', 'tok', down)).toEqual({ big_lift: 30 });
  });
});
