import { describe, expect, it } from 'vitest';
import { PLAYS_KEY, queuePlay, readPlays, sendPlays } from './plays';

const store = () => {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      data.set(k, v);
    },
    removeItem: (k: string) => {
      data.delete(k);
    }
  };
};
const play = {
  item: 'cyber.one-time-codes',
  voice: 'phone' as const,
  language: 'en',
  day: '2026-12-16'
};

describe('voice plays (VO-12)', () => {
  it('sends the queue signed out, in batches of 20, and empties it', async () => {
    const s = store();
    for (let i = 0; i < 25; i++) queuePlay(s, play);
    const calls: RequestInit[] = [];
    const post = ((_: string, init: RequestInit) => {
      calls.push(init);
      return Promise.resolve(new Response('1'));
    }) as unknown as typeof fetch;
    expect(await sendPlays(s, post)).toBe(25);
    expect(calls).toHaveLength(2);
    expect(calls[0]?.credentials).toBe('omit');
    expect(JSON.stringify(calls[0]?.headers)).not.toMatch(/authorization/i);
    expect(s.data.has(PLAYS_KEY)).toBe(false);
  });

  it('keeps the queue when offline, at most 100', async () => {
    const s = store();
    for (let i = 0; i < 120; i++) queuePlay(s, play);
    const offline = (() => Promise.reject(new Error('offline'))) as unknown as typeof fetch;
    expect(await sendPlays(s, offline)).toBe(0);
    expect(readPlays(s)).toHaveLength(100);
  });
});
