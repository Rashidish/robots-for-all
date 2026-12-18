import { describe, expect, it } from 'vitest';
import {
  CARE_FLAG,
  careDone,
  carePasses,
  learnerCareDone,
  markCareDone,
  needsBoardCare,
  recordCare
} from './board-care';

const store = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => m.set(k, v)
  };
};

describe('Board care first (BC-3)', () => {
  it('gates phase 2+ lessons with hardware, a program or a lab, never Board care itself', () => {
    const base = { id: 'x', phase: 2, hardware: 'none', starter_program: null, lab: null };
    expect(needsBoardCare(base)).toBe(false);
    expect(needsBoardCare({ ...base, hardware: 'microbit' })).toBe(true);
    expect(needsBoardCare({ ...base, starter_program: 'blink' })).toBe(true);
    expect(needsBoardCare({ ...base, lab: 'lab-first-light' })).toBe(true);
    expect(needsBoardCare({ ...base, id: 'p2-care-01', hardware: 'microbit' })).toBe(false);
    expect(needsBoardCare({ ...base, phase: 1, hardware: 'microbit' })).toBe(false);
    expect(needsBoardCare({ ...base, id: 'p2-mcu-01', starter_program: 'button-heart' })).toBe(
      true
    );
  });

  it('remembers on this device; blocked storage is not done', () => {
    const s = store();
    expect(careDone(s)).toBe(false);
    expect(markCareDone(s)).toBe(true);
    expect(careDone(s)).toBe(true);
    expect(s.getItem(CARE_FLAG)).toBe('1');
    expect(careDone(null)).toBe(false);
    expect(markCareDone(null)).toBe(false);
    const broken = {
      getItem: () => {
        throw new Error('blocked');
      }
    };
    expect(careDone(broken)).toBe(false);
  });

  it('the adults check passes only with every answer right', () => {
    expect(carePasses([1, 0, 2], [1, 0, 2])).toBe(true);
    expect(carePasses([1, 0, 1], [1, 0, 2])).toBe(false);
    expect(carePasses([1, null, 2], [1, 0, 2])).toBe(false);
    expect(carePasses([], [])).toBe(false);
  });

  it('asks and records on the profile only for a signed-in learner', async () => {
    const calls: string[] = [];
    const fetchOk = (async (url: string) => {
      calls.push(url);
      return new Response('true', { status: 200 });
    }) as unknown as typeof fetch;
    const deps = { learnerId: 'kid', token: async () => 'tok', fetch: fetchOk };
    expect(await learnerCareDone(deps)).toBe(true);
    expect(await recordCare(deps)).toBe(true);
    expect(calls).toEqual([
      '/db/rest/v1/rpc/my_board_care_done',
      '/db/rest/v1/rpc/record_my_board_care'
    ]);
    expect(await learnerCareDone({ ...deps, learnerId: null })).toBe(false);
    expect(await learnerCareDone({ ...deps, token: async () => null })).toBe(false);
    const offline = (async () => {
      throw new TypeError('offline');
    }) as unknown as typeof fetch;
    expect(await learnerCareDone({ ...deps, fetch: offline })).toBe(false);
    expect(await recordCare({ ...deps, fetch: offline })).toBe(false);
  });
});
