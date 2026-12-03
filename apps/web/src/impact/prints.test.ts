import { describe, expect, it } from 'vitest';
import {
  type PrintEvent,
  QUEUE_MAX,
  queuePrint,
  readQueue,
  sendQueue,
  today,
  whoHint
} from './prints';
import { taughtArgs, taughtProblems, type Taught } from './taught';

const memory = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k)
  };
};
const ev = (item = 'p1-crank-01'): PrintEvent => ({
  item,
  kind: 'handbook',
  language: 'en',
  grades: [3, 4],
  day: '2026-12-02'
});

describe('print counter', () => {
  it('queues on the device, keeping the newest', () => {
    const s = memory();
    for (let i = 0; i < QUEUE_MAX + 5; i++) queuePrint(s, ev(`l-${i}`));
    const q = readQueue(s);
    expect(q).toHaveLength(QUEUE_MAX);
    expect(q[0]?.item).toBe('l-5');
  });

  it('sends in batches of 20, signed out, and keeps what failed', async () => {
    const s = memory();
    for (let i = 0; i < 25; i++) queuePrint(s, ev());
    s.setItem('rfa-session', '{"accessToken":"secret"}');
    const calls: RequestInit[] = [];
    let fail = false;
    const post = (async (_url: string, init: RequestInit) => {
      calls.push(init);
      return { ok: !fail } as Response;
    }) as typeof fetch;
    fail = true;
    expect(await sendQueue(s, post)).toBe(0);
    expect(readQueue(s)).toHaveLength(25);
    fail = false;
    expect(await sendQueue(s, post)).toBe(25);
    expect(readQueue(s)).toEqual([]);
    const body = JSON.parse(String(calls[1]?.body)) as { p_events: unknown[]; p_who: string };
    expect(body.p_events).toHaveLength(20);
    expect(body.p_who).toBe('adult');
    // Never the session: no Authorization header, no cookies.
    expect(JSON.stringify(calls)).not.toMatch(/secret|authorization/i);
    expect(calls.every((c) => c.credentials === 'omit')).toBe(true);
  });

  it('hints only learner or adult', () => {
    const s = memory();
    expect(whoHint(s)).toBeNull();
    s.setItem('rfa-session', 'x');
    expect(whoHint(s)).toBe('adult');
    // The learner on the phone now lives in the tab's session storage.
    const tab = memory();
    tab.setItem('rfa-learner-now', '{"id":"l1"}');
    expect(whoHint(s, tab)).toBe('learner');
    expect(today(new Date(2026, 0, 5))).toBe('2026-01-05');
  });
});

describe('I taught this', () => {
  const t: Taught = {
    lesson: 'p1-crank-01',
    learners: 26,
    on: '2026-12-02',
    grade: 4,
    province: 'Limpopo',
    girls: 14,
    boys: 12,
    signedIn: false
  };
  it('checks the numbers', () => {
    expect(taughtProblems(t)).toEqual([]);
    expect(taughtProblems({ ...t, girls: 20 })).toEqual(['taught_too_many']);
    expect(taughtProblems({ ...t, learners: 0 })).toEqual(['taught_error']);
    expect(taughtProblems({ ...t, learners: 2.5 })).toEqual(['taught_error']);
  });
  it('a signed-in teacher never sends girls and boys', () => {
    expect(taughtArgs(t)).toMatchObject({ p_girls: 14, p_boys: 12, p_grade: 4 });
    expect(taughtArgs({ ...t, signedIn: true })).toMatchObject({ p_girls: null, p_boys: null });
  });
});
