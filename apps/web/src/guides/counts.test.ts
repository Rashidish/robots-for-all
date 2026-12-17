import { describe, expect, it } from 'vitest';
import { COUNTS_KEY, COUNTS_MAX, queueCount, readCounts, sendCounts, thisMonth } from './counts';

const memory = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k)
  };
};
const at = new Date(2026, 11, 17);

describe('guide counts (GD-12)', () => {
  it('queues events with the month only, keeping the newest', () => {
    const s = memory();
    for (let i = 0; i < COUNTS_MAX + 3; i++)
      queueCount(s, { tool: 'lab', guide: `g-${String(i)}`, step: 1, event: 'opened' }, at);
    const q = readCounts(s);
    expect(q).toHaveLength(COUNTS_MAX);
    expect(q[0]).toEqual({ tool: 'lab', guide: 'g-3', step: 1, event: 'opened', month: '2026-12' });
    expect(Object.keys(q[0] ?? {}).sort()).toEqual(['event', 'guide', 'month', 'step', 'tool']);
  });

  it('formats the month', () => {
    expect(thisMonth(new Date(2027, 0, 3))).toBe('2027-01');
  });

  it('sends in batches of 20, signed out, and keeps the rest on a failure', async () => {
    const s = memory();
    for (let i = 0; i < 45; i++)
      queueCount(s, { tool: 'lab', guide: 'wire', step: 2, event: 'skipped' }, at);
    const calls: RequestInit[] = [];
    let n = 0;
    const post = ((url: string, init: RequestInit) => {
      expect(url).toBe('/db/rest/v1/rpc/count_guide_events');
      calls.push(init);
      n += 1;
      return Promise.resolve({ ok: n < 3 } as Response);
    }) as unknown as typeof fetch;
    expect(await sendCounts(s, post)).toBe(40);
    expect(readCounts(s)).toHaveLength(5);
    expect(calls[0]?.credentials).toBe('omit');
    expect(calls[0]?.headers).toEqual({ 'content-type': 'application/json' });
    const body = JSON.parse(String(calls[0]?.body)) as { p_events: unknown[] };
    expect(Object.keys(body)).toEqual(['p_events']);
    expect(body.p_events).toHaveLength(20);
  });

  it('empties the queue once everything is sent, and survives a network error', async () => {
    const s = memory();
    queueCount(s, { tool: 'lab', guide: 'wire', step: 1, event: 'opened' }, at);
    const down = (() => Promise.reject(new Error('offline'))) as unknown as typeof fetch;
    expect(await sendCounts(s, down)).toBe(0);
    expect(readCounts(s)).toHaveLength(1);
    const up = (() => Promise.resolve({ ok: true } as Response)) as unknown as typeof fetch;
    expect(await sendCounts(s, up)).toBe(1);
    expect(s.getItem(COUNTS_KEY)).toBeNull();
  });

  it('reads nothing from blocked or broken storage', () => {
    expect(readCounts(null)).toEqual([]);
    const s = memory();
    s.setItem(COUNTS_KEY, '{nope');
    expect(readCounts(s)).toEqual([]);
  });
});
