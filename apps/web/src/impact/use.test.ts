import { describe, expect, it } from 'vitest';
import { NOTE_KEY, noteAction, noteVisit, pageUse, readQueue, sendUse } from './use';

const mem = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    m
  };
};
const D = new Date(2026, 11, 21, 9);
const NEXT_DAY = new Date(2026, 11, 22, 9);
const NEXT_MONTH = new Date(2027, 0, 3, 9);

describe('device and use counts (IR-8a)', () => {
  it('counts a device once a month and a lesson once a day', () => {
    const s = mem();
    expect(noteVisit(s, { lesson: null, tool: null }, false, D)).toEqual([
      { measure: 'devices_visited', day: '2026-12-21' }
    ]);
    expect(noteVisit(s, { lesson: null, tool: null }, false, D)).toEqual([]);
    expect(noteVisit(s, { lesson: 'p1-crank-01' }, false, D)).toEqual([
      { measure: 'devices_active', day: '2026-12-21' },
      { measure: 'lesson_opens', item: 'p1-crank-01', day: '2026-12-21' }
    ]);
    expect(noteVisit(s, { lesson: 'p1-crank-01' }, false, D)).toEqual([]);
    expect(noteVisit(s, { lesson: 'p1-crank-01' }, false, NEXT_DAY)).toEqual([
      { measure: 'lesson_opens', item: 'p1-crank-01', day: '2026-12-22' }
    ]);
    expect(noteVisit(s, { tool: 'code' }, false, NEXT_MONTH).map((e) => e.measure)).toEqual([
      'devices_visited',
      'devices_active',
      'tool_uses'
    ]);
    expect(readQueue(s)).toHaveLength(7);
  });

  it('counts a registration once, on a phone first seen signed out', () => {
    const s = mem();
    noteVisit(s, {}, true, D);
    expect(readQueue(s).map((e) => e.measure)).toEqual(['devices_visited']);
    const t = mem();
    noteVisit(t, {}, false, D);
    expect(noteVisit(t, {}, true, D)).toEqual([
      { measure: 'devices_registered', day: '2026-12-21' }
    ]);
    expect(noteVisit(t, {}, true, NEXT_MONTH).map((e) => e.measure)).toEqual(['devices_visited']);
  });

  it('keeps nothing about the person: only months, days, lessons and tools', () => {
    const s = mem();
    noteVisit(s, { lesson: 'p1-crank-01', tool: null }, true, D);
    noteAction(s, 'program_run', D);
    const note = JSON.parse(s.m.get(NOTE_KEY) ?? '{}') as Record<string, unknown>;
    expect(Object.keys(note).sort()).toEqual(
      ['active', 'day', 'items', 'month', 'registered', 'signedOut'].sort()
    );
    expect(readQueue(s).at(-1)).toEqual({
      measure: 'learning_actions',
      item: 'program_run',
      day: '2026-12-21'
    });
  });

  it('queues nothing when storage is blocked', () => {
    expect(noteVisit(null, { lesson: 'p1-crank-01' }, false, D)).toEqual([]);
  });

  it('knows the lesson or tool from the path', () => {
    expect(pageUse('/lessons/p1-crank-01/')).toEqual({ lesson: 'p1-crank-01', tool: null });
    expect(pageUse('/zu/lessons/p1-crank-01/')).toEqual({ lesson: 'p1-crank-01', tool: null });
    expect(pageUse('/lessons/')).toEqual({ lesson: null, tool: null });
    expect(pageUse('/code/')).toEqual({ lesson: null, tool: 'code' });
    expect(pageUse('/code/lab/')).toEqual({ lesson: null, tool: 'lab' });
    expect(pageUse('/code/junior/')).toEqual({ lesson: null, tool: 'junior' });
    expect(pageUse('/ai/camera/')).toEqual({ lesson: null, tool: 'ai_lab' });
    expect(pageUse('/machines/gears/')).toEqual({ lesson: null, tool: 'machines' });
    expect(pageUse('/machines/')).toEqual({ lesson: null, tool: null });
    expect(pageUse('/')).toEqual({ lesson: null, tool: null });
  });

  it('sends the queue signed out, and keeps it when offline', async () => {
    const s = mem();
    noteVisit(s, { lesson: 'p1-crank-01' }, true, D);
    const calls: RequestInit[] = [];
    const ok = (async (_u: unknown, init?: RequestInit) => {
      calls.push(init ?? {});
      return new Response('3');
    }) as typeof fetch;
    const down = (async () => {
      throw new Error('offline');
    }) as typeof fetch;
    expect(await sendUse(s, down, true)).toBe(0);
    expect(readQueue(s)).toHaveLength(3);
    expect(await sendUse(s, ok, true)).toBe(3);
    expect(readQueue(s)).toEqual([]);
    expect(calls[0]?.credentials).toBe('omit');
    expect(JSON.parse(String(calls[0]?.body))).toMatchObject({ p_signed_in: true });
    expect(new Headers(calls[0]?.headers).has('authorization')).toBe(false);
  });
});
