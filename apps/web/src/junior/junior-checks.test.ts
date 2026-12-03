import { describe, expect, it } from 'vitest';
import { juniorCheckId, latestScores, localJuniorChecks } from './junior-checks';

const memory = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v)
  };
};
const check = {
  class_id: 'c',
  learner_id: 'l',
  lesson_id: 'j-tap-01',
  moment: 'before' as const,
  total: 3,
  score: 1,
  checked_on: '2026-12-03'
};

describe('Junior picture checks on the phone (IR-5b)', () => {
  it('ids differ by what was recorded and when; the queue keeps each once', async () => {
    const a = await juniorCheckId(check, '2026-12-03T08:00:00Z');
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(await juniorCheckId(check, '2026-12-03T08:00:00Z')).toBe(a);
    expect(await juniorCheckId({ ...check, score: 2 }, '2026-12-03T08:00:00Z')).not.toBe(a);
    const q = localJuniorChecks(memory());
    q.add({ ...check, id: a });
    q.add({ ...check, id: a });
    expect(q.pending()).toHaveLength(1);
    q.remove(a);
    expect(q.pending()).toEqual([]);
  });

  it('shows the latest before and after per learner, for this check only', () => {
    const rows = [
      { learner_id: 'a', moment: 'after', score: 3, total: 3 },
      { learner_id: 'a', moment: 'before', score: 2, total: 3 },
      { learner_id: 'a', moment: 'before', score: 0, total: 3 },
      { learner_id: 'b', moment: 'before', score: 4, total: 5 }
    ];
    expect([...latestScores(rows, 3)]).toEqual([['a', { after: 3, before: 2 }]]);
  });
});
