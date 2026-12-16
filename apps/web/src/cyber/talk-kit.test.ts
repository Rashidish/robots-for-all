import { describe, expect, it } from 'vitest';
import { BOOK3_LESSONS, TALK_STEPS, talkSessions } from './talk-kit';

describe('the Lookout talk kit', () => {
  it('lasts 15 minutes: ask, read, talk, do', () => {
    expect(TALK_STEPS.map((s) => s.step)).toEqual(['ask', 'read', 'talk', 'do']);
    expect(TALK_STEPS.reduce((n, s) => n + s.minutes, 0)).toBe(15);
  });

  it('makes one session per Book 3 lesson on the site, in chapter order', () => {
    const sessions = talkSessions([
      { id: 'p2-heartbeat-01', cyber: ['sim-swap'], home_question: 'Q2?' },
      { id: 'p2-readend-01', cyber: ['one-time-codes', 'x'], home_question: 'Q1?' },
      { id: 'p1-crank-01', cyber: [], home_question: 'Not Book 3?' }
    ]);
    expect(sessions).toEqual([
      { chapter: 1, lesson: 'p2-readend-01', topic: 'one-time-codes', question: 'Q1?' },
      { chapter: 2, lesson: 'p2-heartbeat-01', topic: 'sim-swap', question: 'Q2?' }
    ]);
  });

  it('leaves out a lesson without a Cyber topic or a home question', () => {
    expect(
      talkSessions([
        { id: 'p2-callback-01', cyber: [], home_question: 'Q?' },
        { id: 'p2-cheap-01', cyber: ['fake-rentals'] }
      ])
    ).toEqual([]);
    expect(BOOK3_LESSONS).toHaveLength(7);
  });
});
