import { describe, expect, it } from 'vitest';
import { bestOf, fetchStars, pendingStars, queueStars, sendStars, STARS_OUTBOX_KEY } from './sync';

const memory = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v)
  };
};
const AT = '2026-12-15T08:00:00.000Z';

describe('the stars outbox', () => {
  it('keeps only the best waiting stars, per learner', () => {
    const s = memory();
    queueStars(s, 'rocket', 'gentle_lift', 2, AT);
    queueStars(s, 'rocket', 'gentle_lift', 1, AT);
    queueStars(s, 'star', 'gentle_lift', 3, AT);
    expect(pendingStars(s, 'rocket')).toEqual([
      { challenge: 'gentle_lift', stars: 2, solvedAt: AT }
    ]);
    expect(pendingStars(s, 'star')).toEqual([{ challenge: 'gentle_lift', stars: 3, solvedAt: AT }]);
  });

  it('ignores bad ids, bad stars and broken storage', () => {
    const s = memory();
    queueStars(s, 'rocket', 'Not An Id', 2, AT);
    queueStars(s, 'rocket', 'gentle_lift', 5, AT);
    expect(pendingStars(s, 'rocket')).toEqual([]);
    s.setItem(STARS_OUTBOX_KEY, '{not json');
    expect(pendingStars(s, 'rocket')).toEqual([]);
    expect(pendingStars(null, 'rocket')).toEqual([]);
  });
});

describe('sending', () => {
  it('sends each with the learner own session and forgets what was kept', async () => {
    const s = memory();
    queueStars(s, 'rocket', 'gentle_lift', 2, AT);
    queueStars(s, 'rocket', 'fast_output', 3, AT);
    const calls: { url: string; init: RequestInit }[] = [];
    const doFetch = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response('2', { status: 200 });
    }) as unknown as typeof fetch;
    expect(await sendStars(s, 'rocket', 'tok', doFetch)).toEqual({
      sent: 2,
      left: 0,
      signedOut: false
    });
    expect(calls[0]?.url).toBe('/db/rest/v1/rpc/record_challenge_stars');
    expect((calls[0]?.init.headers as Record<string, string>).authorization).toBe('Bearer tok');
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({
      p_challenge: 'gentle_lift',
      p_stars: 2,
      p_solved_at: AT
    });
    expect(pendingStars(s, 'rocket')).toEqual([]);
  });

  it('keeps everything offline, and stops when the session is refused', async () => {
    const s = memory();
    queueStars(s, 'rocket', 'gentle_lift', 2, AT);
    const offline = (async () => {
      throw new TypeError('offline');
    }) as unknown as typeof fetch;
    expect(await sendStars(s, 'rocket', 'tok', offline)).toEqual({
      sent: 0,
      left: 1,
      signedOut: false
    });
    const refused = (async () => new Response('', { status: 401 })) as unknown as typeof fetch;
    expect((await sendStars(s, 'rocket', 'tok', refused)).signedOut).toBe(true);
    expect(pendingStars(s, 'rocket')).toHaveLength(1);
  });
});

describe('the account stars', () => {
  it('reads good rows only and merges the best', async () => {
    const doFetch = (async () =>
      Response.json([
        { challenge_id: 'gentle_lift', stars: 3 },
        { challenge_id: 'bad id', stars: 2 },
        { challenge_id: 'fast_output', stars: 9 }
      ])) as unknown as typeof fetch;
    const kept = await fetchStars('tok', doFetch);
    expect(kept).toEqual({ gentle_lift: 3 });
    expect(bestOf({ gentle_lift: 1, slow_crank: 2 }, kept ?? {})).toEqual({
      gentle_lift: 3,
      slow_crank: 2
    });
    const down = (async () => new Response('', { status: 500 })) as unknown as typeof fetch;
    expect(await fetchStars('tok', down)).toBeNull();
  });
});
