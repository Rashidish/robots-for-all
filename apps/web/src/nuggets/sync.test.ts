import { describe, expect, it } from 'vitest';
import { addRun } from './progress';
import { addQuizRun, QUIZ_MIXED, QUIZ_OWN } from './quiz';
import { doneNuggets, goalsOf, noteRun, pendingTries, sendTries, TRIES_KEY } from './sync';

function memory() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    raw: m
  };
}

const goals = { world: 'gate', maps: ['gate-wide'], short: 4 };
const sim =
  (world: string, works: boolean, size = 3) =>
  (prev: Parameters<typeof addRun>[0]) =>
    addRun(prev, { world, works, size }, goals);
const simGoals = (r: Parameters<typeof goalsOf>[0]) => goalsOf(r, goals.world, goals.maps);
const T1s = '2026-12-28T10:00:00.000Z';
const T2s = '2026-12-28T10:05:00.000Z';
const T1 = new Date(T1s);
const T2 = new Date(T2s);

describe('Nugget tries for a signed-in learner (NG-d1)', () => {
  it('counts each learner apart on a shared phone', () => {
    const s = memory();
    noteRun(s, 'amy', 'drive-to-gate', sim('gate', false), simGoals, T1);
    noteRun(s, 'amy', 'drive-to-gate', sim('gate', true), simGoals, T2);
    noteRun(s, 'ben', 'drive-to-gate', sim('gate', true, 9), simGoals, T1);
    expect(pendingTries(s, 'amy')).toEqual([
      { nugget: 'drive-to-gate', tries: 2, goals: [true, true, false], size: 3, starsAt: T2s }
    ]);
    expect(pendingTries(s, 'ben')).toEqual([
      { nugget: 'drive-to-gate', tries: 1, goals: [true, false, false], size: 9, starsAt: T1s }
    ]);
  });

  it('reads the goals of a quiz like a world and its map', () => {
    const s = memory();
    const quiz = (right: boolean, mixed: boolean) => (prev: Parameters<typeof addQuizRun>[0]) =>
      addQuizRun(prev, { right, mixed });
    const qGoals = (r: Parameters<typeof goalsOf>[0]) => goalsOf(r, QUIZ_OWN, [QUIZ_MIXED]);
    noteRun(s, 'amy', 'spot-the-fake', quiz(false, false), qGoals);
    noteRun(s, 'amy', 'spot-the-fake', quiz(true, false), qGoals);
    expect(noteRun(s, 'amy', 'spot-the-fake', quiz(true, true), qGoals)?.goals).toEqual([
      true,
      false,
      true
    ]);
  });

  it('sends the running total and the stars once, with the learner’s own session', async () => {
    const s = memory();
    noteRun(s, 'amy', 'drive-to-gate', sim('gate', true), simGoals, T1);
    const calls: { url: string; auth: string | null; body: unknown }[] = [];
    const ok = (async (url: string, init: RequestInit) => {
      calls.push({
        url,
        auth: new Headers(init.headers).get('authorization'),
        body: JSON.parse(String(init.body))
      });
      return new Response('1', { status: 200 });
    }) as unknown as typeof fetch;
    expect(await sendTries(s, 'amy', 'tok', ok)).toEqual({ sent: 1, left: 0, signedOut: false });
    expect(calls).toEqual([
      {
        url: '/db/rest/v1/rpc/record_nugget_tries',
        auth: 'Bearer tok',
        body: {
          p_nugget: 'drive-to-gate',
          p_tries: 1,
          p_goal_1: true,
          p_goal_2: true,
          p_goal_3: false
        }
      },
      {
        url: '/db/rest/v1/rpc/record_nugget_stars',
        auth: 'Bearer tok',
        body: { p_nugget: 'drive-to-gate', p_stars: 2, p_size: 3, p_solved_at: T1s }
      }
    ]);
    expect(pendingTries(s, 'amy')).toEqual([]);
    expect(await sendTries(s, 'amy', 'tok', ok)).toEqual({ sent: 0, left: 0, signedOut: false });
    // Another run waits again, with the new total.
    noteRun(s, 'amy', 'drive-to-gate', sim('gate-wide', true), simGoals, T2);
    expect(pendingTries(s, 'amy')).toEqual([
      { nugget: 'drive-to-gate', tries: 2, goals: [true, true, true], size: 3, starsAt: T2s }
    ]);
  });

  it('sends no stars before a goal is reached, and keeps when they last went up', async () => {
    const s = memory();
    noteRun(s, 'amy', 'drive-to-gate', sim('gate', false), simGoals, T1);
    const urls: string[] = [];
    const ok = (async (url: string) => {
      urls.push(url);
      return new Response('1', { status: 200 });
    }) as unknown as typeof fetch;
    await sendTries(s, 'amy', 'tok', ok);
    expect(urls).toEqual(['/db/rest/v1/rpc/record_nugget_tries']);
    noteRun(s, 'amy', 'drive-to-gate', sim('gate', true, 5), simGoals, T1);
    // A run that adds no star keeps the time the stars went up.
    noteRun(s, 'amy', 'drive-to-gate', sim('gate', true, 6), simGoals, T2);
    expect(pendingTries(s, 'amy')[0]).toMatchObject({ size: 5, starsAt: T1s });
  });

  it('keeps the tally waiting when the stars are refused', async () => {
    const s = memory();
    noteRun(s, 'amy', 'drive-to-gate', sim('gate', true), simGoals, T1);
    const starsRefused = (async (url: string) =>
      new Response('', {
        status: url.endsWith('record_nugget_stars') ? 403 : 200
      })) as unknown as typeof fetch;
    expect(await sendTries(s, 'amy', 'tok', starsRefused)).toEqual({
      sent: 0,
      left: 1,
      signedOut: false
    });
    expect(pendingTries(s, 'amy')).toHaveLength(1);
  });

  it('keeps tallies waiting offline, on a refusal, and asks to sign in again on 401', async () => {
    const s = memory();
    noteRun(s, 'amy', 'drive-to-gate', sim('gate', true), simGoals);
    const offline = (async () => {
      throw new TypeError('offline');
    }) as unknown as typeof fetch;
    expect(await sendTries(s, 'amy', 'tok', offline)).toEqual({
      sent: 0,
      left: 1,
      signedOut: false
    });
    const refused = (async () => new Response('', { status: 403 })) as unknown as typeof fetch;
    expect((await sendTries(s, 'amy', 'tok', refused)).signedOut).toBe(false);
    const expired = (async () => new Response('', { status: 401 })) as unknown as typeof fetch;
    expect((await sendTries(s, 'amy', 'tok', expired)).signedOut).toBe(true);
    expect(pendingTries(s, 'amy')).toHaveLength(1);
  });

  it('leaves out broken or odd entries and bad ids', () => {
    const s = memory();
    s.raw.set(
      TRIES_KEY,
      JSON.stringify({ amy: { 'drive-to-gate': { result: 3, goals: [], sent: false } } })
    );
    expect(pendingTries(s, 'amy')).toEqual([]);
    expect(noteRun(s, 'amy', 'Bad_Id', sim('gate', true), simGoals)).toBeNull();
    s.raw.set(TRIES_KEY, 'not json');
    expect(pendingTries(s, 'amy')).toEqual([]);
    // A tally kept before the wall (no starsAt) still sends; a bad time is left out.
    const result = { tries: 1, works: true, short: false, maps: [], best: 1200 };
    const old = { result, goals: [true, false, false], sent: false };
    s.raw.set(
      TRIES_KEY,
      JSON.stringify({ amy: { 'drive-to-gate': old, 'open-gate': { ...old, starsAt: 'soon' } } })
    );
    expect(pendingTries(s, 'amy')).toEqual([
      { nugget: 'drive-to-gate', tries: 1, goals: [true, false, false], size: null, starsAt: null }
    ]);
  });
});

describe('Nuggets done, for What I did lately (APR-18)', () => {
  it('lists only this learner’s working Nuggets, at when their stars last went up', () => {
    const s = memory();
    noteRun(s, 'amy', 'drive-to-gate', sim('gate', true), simGoals, T1);
    noteRun(s, 'amy', 'big-square', sim('gate', false), simGoals, T2);
    noteRun(s, 'ben', 'twisty-line', sim('gate', true), simGoals, T2);
    expect(doneNuggets(s, 'amy')).toEqual([{ id: 'drive-to-gate', at: T1s }]);
    expect(doneNuggets(null, 'amy')).toEqual([]);
  });
});
