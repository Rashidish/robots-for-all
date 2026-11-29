// Junior teacher observations saved on the phone and sent later (junior spec FR-15).
import { describe, expect, it } from 'vitest';
import {
  latestByLearner,
  localObservations,
  type Observation,
  observationId,
  sendObservations
} from './observations';

const memoryStorage = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v)
  };
};
const base = {
  class_id: 'c1',
  learner_id: 'l1',
  code: 'C.3',
  seen: true,
  level: 5,
  observed_on: '2026-11-29'
};

describe('Junior observations outbox', () => {
  it('ids are stable for the same observation and save time, and differ otherwise', async () => {
    const a = await observationId(base, '2026-11-29T08:00:00Z');
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(await observationId(base, '2026-11-29T08:00:00Z')).toBe(a);
    expect(
      await observationId({ ...base, seen: false, level: null }, '2026-11-29T08:00:00Z')
    ).not.toBe(a);
  });

  it('keeps observations until they are sent; stops when offline; drops refused ones', async () => {
    const store = localObservations(memoryStorage());
    const one: Observation = { ...base, id: '1'.repeat(64) };
    const two: Observation = { ...base, id: '2'.repeat(64), learner_id: 'l2' };
    store.add(one);
    store.add(two);
    store.add(one); // the same id again: still one
    expect(store.pending()).toHaveLength(2);
    expect(await sendObservations(store, async () => 'offline')).toEqual({
      sent: 0,
      refused: 0,
      left: 2,
      signedOut: false
    });
    expect(
      await sendObservations(store, async (o) => (o.learner_id === 'l2' ? 'refused' : 'sent'))
    ).toEqual({ sent: 1, refused: 1, left: 0, signedOut: false });
  });

  it('stops when signed out, keeping everything', async () => {
    const store = localObservations(memoryStorage());
    store.add({ ...base, id: '3'.repeat(64) });
    expect(await sendObservations(store, async () => 'signed-out')).toMatchObject({
      left: 1,
      signedOut: true
    });
  });

  it('shows the latest observation per learner', () => {
    const rows = [
      { learner_id: 'l1', seen: true, observed_on: '2026-11-29' },
      { learner_id: 'l1', seen: false, observed_on: '2026-11-20' },
      { learner_id: 'l2', seen: false, observed_on: '2026-11-21' }
    ];
    expect([...latestByLearner(rows).values()].map((r) => r.observed_on)).toEqual([
      '2026-11-29',
      '2026-11-21'
    ]);
  });
});
