import { describe, expect, it } from 'vitest';
import { moduleNotice, myModules, tokenSubject, type ModuleOff } from './modules';

const b64 = (o: unknown) => btoa(JSON.stringify(o)).replace(/=+$/, '');
const learnerToken = `h.${b64({ kind: 'learner', learner_id: 'L1', sub: 'x' })}.s`;
const adultToken = `h.${b64({ sub: 'A1' })}.s`;

function memory() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    m
  };
}
const row = (over: Partial<ModuleOff>): ModuleOff => ({
  organisation_id: 'o1',
  organisation: 'Sizwe Primary',
  module: 'build_together',
  stopped_by: 'organisation',
  ...over
});

describe('my modules (MOD-16, MOD-17)', () => {
  it('reads who a session belongs to', () => {
    expect(tokenSubject(learnerToken)).toBe('L1');
    expect(tokenSubject(adultToken)).toBe('A1');
    expect(tokenSubject('nonsense')).toBeNull();
  });

  it('keeps the fresh list with the person and uses it offline', async () => {
    const store = memory();
    const list = [row({})];
    const online = (async () => new Response(JSON.stringify(list))) as unknown as typeof fetch;
    expect(await myModules(online, learnerToken, store)).toEqual(list);
    expect(store.m.has('rfa-modules:L1')).toBe(true);
    const offline = (async () => {
      throw new TypeError('offline');
    }) as unknown as typeof fetch;
    expect(await myModules(offline, learnerToken, store)).toEqual(list);
    // Someone else on the same phone doesn't get it.
    expect(await myModules(offline, adultToken, store)).toBeNull();
  });

  it('words the notice from the level', () => {
    expect(moduleNotice([], 'build_together')).toBeNull();
    expect(moduleNotice([row({})], 'build_together')).toEqual({
      kind: 'organisation',
      organisation: 'Sizwe Primary'
    });
    expect(moduleNotice([row({ stopped_by: 'licence' })], 'build_together')?.kind).toBe(
      'not_included'
    );
    expect(
      moduleNotice(
        [row({}), row({ organisation_id: null, organisation: null, stopped_by: 'platform' })],
        'build_together'
      )?.kind
    ).toBe('platform');
    expect(moduleNotice([row({ module: 'seasons' })], 'build_together')).toBeNull();
  });
});
