import { describe, expect, it } from 'vitest';
import { keptModules, voiceOffForMe } from './module';

const store = (data: Record<string, string>) => ({
  getItem: (k: string) => data[k] ?? null,
  setItem: (k: string, v: string) => {
    data[k] = v;
  }
});
const off = JSON.stringify([
  { organisation_id: 'o1', organisation: 'A school', module: 'voice', stopped_by: 'organisation' }
]);
const offline = (() => Promise.reject(new Error('offline'))) as unknown as typeof fetch;
const answers = (list: unknown) =>
  (() => Promise.resolve(new Response(JSON.stringify(list)))) as unknown as typeof fetch;

describe('voice module for the person on the phone (VO-11)', () => {
  it('hears the voice when signed out or with no list', () => {
    const seen: boolean[] = [];
    voiceOffForMe(store({}), store({}), offline, (o) => seen.push(o));
    expect(seen).toEqual([false]);
    expect(keptModules(store({ 'rfa-modules:x': 'oops' }), 'x')).toBeNull();
  });

  it('follows a learner’s kept list, without asking the server', () => {
    const seen: boolean[] = [];
    let asked = false;
    const spy = (() => {
      asked = true;
      return Promise.reject(new Error('no'));
    }) as unknown as typeof fetch;
    voiceOffForMe(
      store({ 'rfa-modules:L1': off }),
      store({ 'rfa-learner-now': JSON.stringify({ id: 'L1', at: 1 }) }),
      spy,
      (o) => seen.push(o)
    );
    expect(seen).toEqual([true]);
    expect(asked).toBe(false);
  });

  it('follows an adult’s kept list, then the fresh one', async () => {
    const seen: boolean[] = [];
    const data = {
      'rfa-session': JSON.stringify({ userId: 'U1', accessToken: 'h.e30.s' }),
      'rfa-modules:U1': off
    };
    voiceOffForMe(store(data), store({}), answers([]), (o) => seen.push(o));
    await new Promise((r) => setTimeout(r, 0));
    expect(seen).toEqual([true, false]);
  });

  it('keeps the kept answer when no fresh list comes', async () => {
    const seen: boolean[] = [];
    const data = {
      'rfa-session': JSON.stringify({ userId: 'U1', accessToken: 'h.e30.s' }),
      'rfa-modules:U1': off
    };
    voiceOffForMe(store(data), store({}), offline, (o) => seen.push(o));
    await new Promise((r) => setTimeout(r, 0));
    expect(seen).toEqual([true]);
  });
});
