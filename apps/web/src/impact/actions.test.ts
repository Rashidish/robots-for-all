import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { countAction, countTool, SEND_AFTER_MS } from './actions';
import { QUEUE_KEY } from './use';

const mem = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    m
  };
};
let marker = true;
let local: ReturnType<typeof mem>;
const posts: unknown[] = [];

beforeEach(() => {
  vi.useFakeTimers();
  local = mem();
  marker = true;
  posts.length = 0;
  vi.stubGlobal('document', { querySelector: () => (marker ? {} : null) });
  vi.stubGlobal('window', { localStorage: local, sessionStorage: mem() });
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('fetch', async (_u: unknown, init?: RequestInit) => {
    posts.push(JSON.parse(String(init?.body)));
    return new Response('1');
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('learning actions (IR-8b)', () => {
  it('queues nothing without the use counts marker', () => {
    marker = false;
    expect(countAction('program_run')).toBe(false);
    expect(countTool('simulator')).toBe(false);
    expect(local.m.get(QUEUE_KEY)).toBeUndefined();
  });

  it('queues each action and sends a burst together, later', async () => {
    expect(countAction('program_run')).toBe(true);
    expect(countAction('program_run')).toBe(true);
    expect(countAction('board_flash')).toBe(true);
    expect(posts).toEqual([]);
    await vi.advanceTimersByTimeAsync(SEND_AFTER_MS);
    expect(posts).toHaveLength(1);
    expect((posts[0] as { p_events: { item: string }[] }).p_events.map((e) => e.item)).toEqual([
      'program_run',
      'program_run',
      'board_flash'
    ]);
  });

  it('counts the simulator as a tool once a day', () => {
    expect(countTool('simulator')).toBe(true);
    expect(countTool('simulator')).toBe(false);
  });
});
