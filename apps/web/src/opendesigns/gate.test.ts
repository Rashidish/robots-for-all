// Open designs OD-4, OD-5: the page shows a design only when the database says so.
import { describe, expect, it } from 'vitest';
import { askGate, GATE_STORE } from './gate';

const store = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    m
  };
};
const answering = (body: unknown, ok = true) =>
  (async () => ({ ok, status: ok ? 200 : 500, json: async () => body })) as unknown as typeof fetch;

describe('the open designs gate', () => {
  it('opens only when nothing stops it, and keeps the answer', async () => {
    const s = store();
    expect(await askGate(answering(null), null, s)).toBe('open');
    expect(s.m.get(GATE_STORE)).toBe('open');
    expect(await askGate(answering('paying'), 'tok', s)).toBe('paying');
    expect(await askGate(answering('legal'), null, s)).toBe('off');
    expect(await askGate(answering('platform'), null, s)).toBe('off');
  });

  it('sends the person’s token and asks for their own account', async () => {
    let seen: RequestInit | undefined;
    const f = (async (_u: string, init: RequestInit) => {
      seen = init;
      return { ok: true, status: 200, json: async () => null };
    }) as unknown as typeof fetch;
    await askGate(f, 'tok', null);
    expect((seen?.headers as Record<string, string>)['authorization']).toBe('Bearer tok');
    expect(JSON.parse(String(seen?.body))).toEqual({ p_org: null });
  });

  it('uses the last answer offline, and says offline when there is none', async () => {
    const failing = (async () => {
      throw new Error('offline');
    }) as unknown as typeof fetch;
    const s = store();
    expect(await askGate(failing, null, s)).toBe('offline');
    s.m.set(GATE_STORE, 'paying');
    expect(await askGate(failing, null, s)).toBe('paying');
    expect(await askGate(answering(null, false), null, s)).toBe('paying');
  });
});
