import { describe, expect, it } from 'vitest';
import {
  afterSend,
  dropSent,
  learnerResults,
  LEARNER_RESULTS_KEY,
  queueStars,
  readQueue,
  SEND_KEY,
  writeQueue,
  type SendQueue
} from './send';

const mem = () => {
  const data: Record<string, string> = {};
  return {
    getItem: (k: string) => data[k] ?? null,
    setItem: (k: string, v: string) => {
      data[k] = v;
    },
    data
  };
};
const p = (stars: number, size: number | null = null, solvedAt = 1) => ({
  nugget: 'drive-to-the-gate',
  stars,
  size,
  solvedAt
});

describe('the send queue (NG-2, NG-e2a)', () => {
  it('keeps the best stars and smallest size per learner, apart from other learners', () => {
    let q: SendQueue = {};
    q = queueStars(q, 'a', p(1, 9, 1));
    q = queueStars(q, 'a', p(2, 12, 2));
    q = queueStars(q, 'a', p(1, 6, 3));
    q = queueStars(q, 'b', p(3, null, 4));
    expect(q).toEqual({
      a: { 'drive-to-the-gate': { nugget: 'drive-to-the-gate', stars: 2, size: 6, solvedAt: 2 } },
      b: { 'drive-to-the-gate': p(3, null, 4) }
    });
  });

  it('refuses bad stars and ids', () => {
    expect(queueStars({}, 'a', p(4))).toEqual({});
    expect(queueStars({}, 'a', { ...p(2), nugget: 'Not An Id' })).toEqual({});
  });

  it('drops what was sent, unless something better came while it was on its way', () => {
    const q = queueStars({}, 'a', p(2, 9));
    expect(dropSent(q, 'a', p(2, 9))).toEqual({});
    const better = queueStars(q, 'a', p(3, 9));
    expect(dropSent(better, 'a', p(2, 9))).toEqual(better);
  });

  it('survives storage: reads back what it wrote and leaves out broken entries', () => {
    const s = mem();
    writeQueue(s, queueStars({}, 'a', p(2, 9)));
    expect(readQueue(s)).toEqual({ a: { 'drive-to-the-gate': p(2, 9) } });
    s.setItem(SEND_KEY, JSON.stringify({ a: { x: { nugget: 'x', stars: 9 } }, b: 3 }));
    expect(readQueue(s)).toEqual({});
    s.setItem(SEND_KEY, 'not json');
    expect(readQueue(s)).toEqual({});
    s.setItem(LEARNER_RESULTS_KEY, JSON.stringify({ a: { n: { tries: 'x' } } }));
    expect(learnerResults(s)).toEqual({ a: {} });
  });

  it('tries again offline, signed out, rate limited or on a server error; drops a refusal', () => {
    expect(afterSend('offline')).toBe('retry');
    expect(afterSend(401)).toBe('retry');
    expect(afterSend(429)).toBe('retry');
    expect(afterSend(503)).toBe('retry');
    expect(afterSend(200)).toBe('sent');
    expect(afterSend(204)).toBe('sent');
    expect(afterSend(403)).toBe('drop');
    expect(afterSend(400)).toBe('drop');
  });
});
