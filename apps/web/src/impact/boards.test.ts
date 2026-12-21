import { describe, expect, it } from 'vitest';
import {
  BOARD_QUEUE_KEY,
  microbitType,
  noteBoard,
  readBoardQueue,
  scramble,
  sendBoards
} from './boards';

function memory() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    m
  };
}

const CODE = '0123456789abcdef0123456789abcdef';
const DEC = new Date('2026-12-21T10:00:00Z');

describe('board counts on the phone (IR-8c)', () => {
  it('scrambles the ID with the month code, never sending the ID', async () => {
    const a = await scramble(CODE, 'microbit-v2', '9904abcd');
    expect(a).toMatch(/^[0-9a-f]{32}$/);
    expect(a).toBe(await scramble(CODE, 'microbit-v2', '9904ABCD'));
    expect(a).not.toBe(await scramble('f'.repeat(32), 'microbit-v2', '9904ABCD'));
    const store = memory();
    await noteBoard(
      store,
      { kind: 'connect', controller: 'microbit-v2', id: '9904ABCD' },
      async () => CODE,
      DEC
    );
    expect(store.m.get(BOARD_QUEUE_KEY)).not.toContain('9904');
  });

  it('keeps a profile on a connection only when its chip was found (IR-8c2)', async () => {
    const store = memory();
    const code = async () => CODE;
    const base = { kind: 'connect' as const, controller: 'microbit-v2' as const, id: '1234ABCD' };
    await noteBoard(store, { ...base, profile: 'pca-board' }, code, DEC);
    await noteBoard(store, { ...base, profile: 'pca-board', confirmed: true }, code, DEC);
    const q = readBoardQueue(store);
    expect(q.map((e) => [e.profile ?? null, e.confirmed ?? null, Boolean(e.scrambled)])).toEqual([
      [null, null, true],
      // The pair is new this month, so its scrambled value goes too.
      ['pca-board', true, true]
    ]);
  });

  it('adds the scrambled value once a month, and the driver only on a micro:bit flash', async () => {
    const store = memory();
    let asked = 0;
    const code = async () => {
      asked += 1;
      return CODE;
    };
    const one = {
      kind: 'flash' as const,
      controller: 'microbit-v2' as const,
      profile: 'l9110s-basic',
      id: '1234ABCD'
    };
    await noteBoard(store, one, code, DEC);
    await noteBoard(store, one, code, DEC);
    await noteBoard(
      store,
      { kind: 'flash', controller: 'pico', profile: 'l9110s-basic', id: 'E6614103' },
      code,
      DEC
    );
    const q = readBoardQueue(store);
    expect(q.map((e) => [e.controller, e.profile ?? null, Boolean(e.scrambled)])).toEqual([
      ['microbit-v2', 'l9110s-basic', true],
      ['microbit-v2', 'l9110s-basic', false],
      ['pico', null, true]
    ]);
    expect(q[0]?.confirmed).toBe(false);
    // The code is asked for once a month.
    expect(asked).toBe(1);
    // Next month the code and the sent list start again.
    await noteBoard(store, one, code, new Date('2027-01-02T10:00:00Z'));
    expect(asked).toBe(2);
    expect(readBoardQueue(store).at(-1)?.scrambled).toMatch(/^[0-9a-f]{32}$/);
  });

  it('sends in batches signed out, dropping scrambled values from an earlier month', async () => {
    const store = memory();
    for (let i = 0; i < 22; i += 1)
      await noteBoard(
        store,
        { kind: 'connect', controller: 'esp32', id: `AB${i}` },
        async () => CODE,
        DEC
      );
    const bodies: Array<Array<Record<string, unknown>>> = [];
    const post = (async (_url: string, init: RequestInit) => {
      expect(init.credentials).toBe('omit');
      bodies.push(
        (JSON.parse(String(init.body)) as { p_events: Array<Record<string, unknown>> }).p_events
      );
      return new Response('1');
    }) as unknown as typeof fetch;
    expect(await sendBoards(store, post, new Date('2027-01-01T08:00:00Z'))).toBe(22);
    expect(bodies.map((b) => b.length)).toEqual([20, 2]);
    expect(bodies[0]?.[0]).toEqual({ kind: 'connect', controller: 'esp32' });
    expect(readBoardQueue(store)).toEqual([]);
  });

  it('tells a micro:bit V1 from a V2', () => {
    expect(microbitType({ getBoardVersion: () => 'V1' })).toBe('microbit-v1');
    expect(microbitType({ getBoardVersion: () => 'V2' })).toBe('microbit-v2');
    expect(microbitType({})).toBe('microbit-v2');
  });
});
