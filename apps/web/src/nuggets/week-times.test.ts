import { describe, expect, it } from 'vitest';
import { noteTime, pendingTimes, sendTimes, WEEK_TIMES_KEY } from './week-times';

function memory() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    raw: m
  };
}

// Tuesday 29 December 2026; the week turns at Monday 00:00 South African time (22:00 UTC Sunday).
const TUE = new Date('2026-12-29T10:00:00.000Z');
const WED = new Date('2026-12-30T10:00:00.000Z');
const NEXT_MON = new Date('2027-01-03T22:30:00.000Z');
const LAST_SUN = new Date('2026-12-27T21:30:00.000Z');

describe("a signed-in learner's times this week (NG-e3b1)", () => {
  it('keeps the best this week for each learner apart on a shared phone', () => {
    const s = memory();
    expect(noteTime(s, 'amy', 'drive-to-gate', 42000, TUE)).toBe(42000);
    expect(noteTime(s, 'amy', 'drive-to-gate', 50000, WED)).toBe(42000);
    expect(noteTime(s, 'amy', 'drive-to-gate', 31449.6, WED)).toBe(31450);
    noteTime(s, 'ben', 'drive-to-gate', 60000, TUE);
    expect(pendingTimes(s, 'amy', WED.getTime())).toEqual([
      { nugget: 'drive-to-gate', ms: 31450, at: WED.toISOString() }
    ]);
    expect(pendingTimes(s, 'ben', WED.getTime())).toEqual([
      { nugget: 'drive-to-gate', ms: 60000, at: TUE.toISOString() }
    ]);
  });

  it("a new week's first time replaces last week's best, and old ones are never sent", () => {
    const s = memory();
    noteTime(s, 'amy', 'drive-to-gate', 20000, LAST_SUN);
    expect(pendingTimes(s, 'amy', TUE.getTime())).toEqual([]);
    expect(noteTime(s, 'amy', 'drive-to-gate', 45000, TUE)).toBe(45000);
    expect(pendingTimes(s, 'amy', NEXT_MON.getTime())).toEqual([]);
  });

  it('refuses odd times and ids, and reads past broken storage', () => {
    const s = memory();
    expect(noteTime(s, 'amy', 'drive-to-gate', 400, TUE)).toBeNull();
    expect(noteTime(s, 'amy', 'drive-to-gate', 3600001, TUE)).toBeNull();
    expect(noteTime(s, 'amy', 'Not An Id', 5000, TUE)).toBeNull();
    s.raw.set(WEEK_TIMES_KEY, '{"amy":{"x-y":{"ms":"fast"}},"ben":[1]}');
    expect(pendingTimes(s, 'amy', TUE.getTime())).toEqual([]);
    s.raw.set(WEEK_TIMES_KEY, 'not json');
    expect(noteTime(s, 'amy', 'drive-to-gate', 5000, TUE)).toBe(5000);
  });

  it('sends with the learner’s own session and marks the time sent', async () => {
    const s = memory();
    noteTime(s, 'amy', 'drive-to-gate', 42000, TUE);
    const calls: { url: string; body: unknown; auth: string }[] = [];
    const ok = (async (url: string, init: RequestInit) => {
      calls.push({
        url,
        body: JSON.parse(String(init.body)),
        auth: (init.headers as Record<string, string>)['authorization'] ?? ''
      });
      return new Response('42000', { status: 200 });
    }) as unknown as typeof fetch;
    expect(await sendTimes(s, 'amy', 'tok', ok, WED.getTime())).toEqual({
      sent: 1,
      left: 0,
      signedOut: false
    });
    expect(calls).toEqual([
      {
        url: '/db/rest/v1/rpc/record_nugget_time',
        body: { p_nugget: 'drive-to-gate', p_ms: 42000, p_timed_at: TUE.toISOString() },
        auth: 'Bearer tok'
      }
    ]);
    expect(pendingTimes(s, 'amy', WED.getTime())).toEqual([]);
  });

  it('keeps times waiting when refused or offline, and says when to sign in again', async () => {
    const s = memory();
    noteTime(s, 'amy', 'drive-to-gate', 42000, TUE);
    const status = (code: number) =>
      (async () => new Response('', { status: code })) as unknown as typeof fetch;
    expect(await sendTimes(s, 'amy', 'tok', status(403), WED.getTime())).toMatchObject({
      sent: 0,
      left: 1
    });
    expect(await sendTimes(s, 'amy', 'tok', status(401), WED.getTime())).toMatchObject({
      signedOut: true
    });
    const offline = (async () => {
      throw new TypeError('offline');
    }) as unknown as typeof fetch;
    expect(await sendTimes(s, 'amy', 'tok', offline, WED.getTime())).toMatchObject({ left: 1 });
    expect(pendingTimes(s, 'amy', WED.getTime())).toHaveLength(1);
  });
});
