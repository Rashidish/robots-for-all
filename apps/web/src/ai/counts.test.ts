import { beforeEach, describe, expect, it, vi } from 'vitest';
import { COUNTS_KEY, countAiModel, readCounts, resetCounted, sendCounts } from './counts';

function memory() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k)
  };
}

beforeEach(() => resetCounted());

describe('AI models counted (AI-26)', () => {
  it('counts each kind once per page and sends only the kind of model, signed out', async () => {
    const store = memory();
    const post = vi.fn(() => Promise.resolve(new Response('1')));
    const opts = { store, session: null, post, language: 'en', day: '2026-12-19', on: true };
    expect(countAiModel('drawing', 'trained', opts)).toBe(true);
    expect(countAiModel('drawing', 'trained', opts)).toBe(false);
    expect(countAiModel('drawing', 'to_code', opts)).toBe(true);
    await vi.waitFor(() => expect(readCounts(store)).toEqual([]));
    const bodies = post.mock.calls.map((c) => {
      const [url, init] = c as unknown as [string, RequestInit];
      expect(url).toBe('/db/rest/v1/rpc/count_ai_models');
      expect(init.credentials).toBe('omit');
      return JSON.parse(String(init.body)) as { p_events: unknown[]; p_who: unknown };
    });
    const events = bodies.flatMap((b) => b.p_events);
    expect(events).toContainEqual({
      item: 'drawing',
      kind: 'trained',
      language: 'en',
      day: '2026-12-19'
    });
    expect(events).toHaveLength(2);
    expect(bodies[0]?.p_who).toBeNull();
  });

  it('counts nothing while the counting switch is off', () => {
    const store = memory();
    const post = vi.fn(() => Promise.resolve(new Response('1')));
    expect(countAiModel('words', 'trained', { store, post, on: false })).toBe(false);
    expect(countAiModel('words', 'trained', { store, post })).toBe(false);
    expect(readCounts(store)).toEqual([]);
    expect(post).not.toHaveBeenCalled();
  });

  it('keeps the queue when offline and sends it later', async () => {
    const store = memory();
    const offline = vi.fn(() => Promise.reject(new Error('offline')));
    countAiModel('maze', 'trained', {
      store,
      session: null,
      post: offline,
      language: 'zu',
      on: true
    });
    await vi.waitFor(() => expect(offline).toHaveBeenCalled());
    expect(readCounts(store)).toHaveLength(1);
    const online = vi.fn(() => Promise.resolve(new Response('1')));
    expect(await sendCounts(store, online)).toBe(1);
    expect(store.getItem(COUNTS_KEY)).toBeNull();
  });
});
