// The weekly Nugget's time for a signed-in learner (NG-e3b): kept on the phone, sent with the
// learner's own session after their tries and stars, dropped when its week is over.
import { describe, expect, it } from 'vitest';
import { addRun } from './progress';
import { goalsOf, noteRun, noteWeekTime, pendingWeekTime, sendTries, sendWeekTime } from './sync';

function memory() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v)
  };
}

// Tuesday 29 December 2026, and the Monday after it (a new week in South Africa).
const TUE = new Date('2026-12-29T10:00:00.000Z');
const WED = new Date('2026-12-30T10:00:00.000Z');
const NEXT_MON = new Date('2027-01-03T22:30:00.000Z');

const answer = (status: number, calls: { url: string; body: unknown }[] = []) =>
  (async (url: string, init: RequestInit) => {
    calls.push({ url, body: JSON.parse(String(init.body)) });
    return new Response('1', { status });
  }) as unknown as typeof fetch;

describe('the weekly Nugget’s time (NG-e3b)', () => {
  it('keeps the best time this week, one per learner on a shared phone', () => {
    const s = memory();
    noteWeekTime(s, 'amy', 'find-the-way', 42000.4, TUE);
    noteWeekTime(s, 'amy', 'find-the-way', 50000, WED);
    noteWeekTime(s, 'ben', 'find-the-way', 61000, TUE);
    expect(pendingWeekTime(s, 'amy', WED)).toMatchObject({ ms: 42000, at: TUE.toISOString() });
    expect(noteWeekTime(s, 'amy', 'find-the-way', 31000, WED)?.ms).toBe(31000);
    expect(pendingWeekTime(s, 'ben', WED)?.ms).toBe(61000);
  });

  it('keeps no odd time, and drops a time once its week is over', () => {
    const s = memory();
    expect(noteWeekTime(s, 'amy', 'find-the-way', 400, TUE)).toBeNull();
    expect(noteWeekTime(s, 'amy', 'find-the-way', 4_000_000, TUE)).toBeNull();
    expect(noteWeekTime(s, 'amy', 'Not An Id', 4000, TUE)).toBeNull();
    noteWeekTime(s, 'amy', 'find-the-way', 42000, TUE);
    expect(pendingWeekTime(s, 'amy', NEXT_MON)).toBeNull();
    expect(pendingWeekTime(s, 'amy', TUE)).toBeNull();
  });

  it('sends it once with the learner’s session; a refused time is dropped, a switch keeps it', async () => {
    const s = memory();
    noteWeekTime(s, 'amy', 'find-the-way', 42000, TUE);
    const calls: { url: string; body: unknown }[] = [];
    expect(await sendWeekTime(s, 'amy', 'tok', answer(403, calls), WED)).toEqual({
      done: false,
      signedOut: false
    });
    expect(pendingWeekTime(s, 'amy', WED)).not.toBeNull();
    expect(await sendWeekTime(s, 'amy', 'tok', answer(401), WED)).toEqual({
      done: false,
      signedOut: true
    });
    expect(await sendWeekTime(s, 'amy', 'tok', answer(200, calls), WED)).toEqual({
      done: true,
      signedOut: false
    });
    expect(calls.at(-1)).toEqual({
      url: '/db/rest/v1/rpc/record_nugget_week_time',
      body: { p_nugget: 'find-the-way', p_ms: 42000, p_timed_at: TUE.toISOString() }
    });
    expect(pendingWeekTime(s, 'amy', WED)).toBeNull();
    // A better time later in the week goes again; one the server refuses is not tried again.
    noteWeekTime(s, 'amy', 'find-the-way', 30000, WED);
    expect(await sendWeekTime(s, 'amy', 'tok', answer(400), WED)).toEqual({
      done: true,
      signedOut: false
    });
    expect(pendingWeekTime(s, 'amy', WED)).toBeNull();
  });

  it('goes after the tries and stars, when they are all sent', async () => {
    const s = memory();
    const goals = { world: 'gate', maps: ['gate-wide'], short: 4 };
    noteRun(
      s,
      'amy',
      'drive-to-gate',
      (prev) => addRun(prev, { world: 'gate', works: true, size: 3 }, goals),
      (r) => goalsOf(r, goals.world, goals.maps)
    );
    noteWeekTime(s, 'amy', 'drive-to-gate', 42000);
    const calls: { url: string; body: unknown }[] = [];
    await sendTries(s, 'amy', 'tok', answer(200, calls));
    expect(calls.map((c) => c.url.split('/').at(-1))).toEqual([
      'record_nugget_tries',
      'record_nugget_stars',
      'record_nugget_week_time'
    ]);
  });
});
