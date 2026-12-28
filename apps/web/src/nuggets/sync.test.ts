import { describe, expect, it } from 'vitest';
import { addRun } from './progress';
import { addQuizRun, QUIZ_MIXED, QUIZ_OWN } from './quiz';
import { goalsOf, noteRun, pendingTries, sendTries, starsOfGoals, TRIES_KEY } from './sync';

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

describe('Nugget tries for a signed-in learner (NG-d1)', () => {
  it('counts each learner apart on a shared phone', () => {
    const s = memory();
    noteRun(s, 'amy', 'drive-to-gate', sim('gate', false), simGoals);
    noteRun(s, 'amy', 'drive-to-gate', sim('gate', true), simGoals);
    noteRun(s, 'ben', 'drive-to-gate', sim('gate', true, 9), simGoals);
    expect(pendingTries(s, 'amy')).toEqual([
      { nugget: 'drive-to-gate', tries: 2, goals: [true, true, false], size: 3 }
    ]);
    expect(pendingTries(s, 'ben')).toEqual([
      { nugget: 'drive-to-gate', tries: 1, goals: [true, false, false], size: 9 }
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

  it('sends the running total once, then the stars, with the learner’s own session', async () => {
    const s = memory();
    noteRun(s, 'amy', 'drive-to-gate', sim('gate', true), simGoals);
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
        body: {
          p_nugget: 'drive-to-gate',
          p_stars: 2,
          p_size: 3,
          p_solved_at: (calls[1]?.body as { p_solved_at: string }).p_solved_at
        }
      }
    ]);
    expect(Number.isNaN(Date.parse((calls[1]?.body as { p_solved_at: string }).p_solved_at))).toBe(
      false
    );
    expect(pendingTries(s, 'amy')).toEqual([]);
    expect(await sendTries(s, 'amy', 'tok', ok)).toEqual({ sent: 0, left: 0, signedOut: false });
    // Another run waits again, with the new total.
    noteRun(s, 'amy', 'drive-to-gate', sim('gate-wide', true), simGoals);
    expect(pendingTries(s, 'amy')).toEqual([
      { nugget: 'drive-to-gate', tries: 2, goals: [true, true, true], size: 3 }
    ]);
  });

  it('sends no stars before a goal is reached, and keeps the tally when stars are refused', async () => {
    const s = memory();
    noteRun(s, 'amy', 'drive-to-gate', sim('gate', false), simGoals);
    const urls: string[] = [];
    const ok = (async (url: string) => {
      urls.push(url);
      return new Response('1', { status: 200 });
    }) as unknown as typeof fetch;
    expect((await sendTries(s, 'amy', 'tok', ok)).sent).toBe(1);
    expect(urls).toEqual(['/db/rest/v1/rpc/record_nugget_tries']);

    noteRun(s, 'amy', 'drive-to-gate', sim('gate', true), simGoals);
    const noStars = (async (url: string) =>
      new Response('', {
        status: url.endsWith('record_nugget_stars') ? 403 : 200
      })) as unknown as typeof fetch;
    expect(await sendTries(s, 'amy', 'tok', noStars)).toEqual({
      sent: 0,
      left: 1,
      signedOut: false
    });
    expect(pendingTries(s, 'amy')).toHaveLength(1);
    const expired = (async (url: string) =>
      new Response('', {
        status: url.endsWith('record_nugget_stars') ? 401 : 200
      })) as unknown as typeof fetch;
    expect((await sendTries(s, 'amy', 'tok', expired)).signedOut).toBe(true);
  });

  it('gives starsOfGoals one star per goal and sends no odd size', () => {
    expect(starsOfGoals([false, false, false])).toBe(0);
    expect(starsOfGoals([true, false, true])).toBe(2);
    const s = memory();
    noteRun(s, 'amy', 'drive-to-gate', sim('gate', true, 1200), simGoals);
    expect(pendingTries(s, 'amy')[0]?.size).toBeNull();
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
  });
});
