import { describe, expect, it } from 'vitest';
import { NUGGET_OUTBOX_KEY, pendingNuggetStars, queueNuggetStars, sendNuggetStars } from './sync';
import { RPC } from '../account/proxy';

const memory = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v)
  };
};
const AT = '2026-12-28T08:00:00.000Z';
const LATER = '2026-12-28T09:00:00.000Z';

const answer = (status: number, body: unknown = 2) =>
  (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe('the Nugget stars outbox', () => {
  it('keeps the best stars and the smallest size, per learner', () => {
    const s = memory();
    queueNuggetStars(s, 'rocket', 'first-steps', 2, 9, AT);
    queueNuggetStars(s, 'rocket', 'first-steps', 1, 12, LATER);
    queueNuggetStars(s, 'rocket', 'first-steps', 2, 7, LATER);
    queueNuggetStars(s, 'star', 'first-steps', 3, null, AT);
    expect(pendingNuggetStars(s, 'rocket')).toEqual([
      { nugget: 'first-steps', stars: 2, size: 7, solvedAt: AT }
    ]);
    expect(pendingNuggetStars(s, 'star')).toEqual([
      { nugget: 'first-steps', stars: 3, size: null, solvedAt: AT }
    ]);
  });

  it('takes the time of the go that raised the stars', () => {
    const s = memory();
    queueNuggetStars(s, 'rocket', 'first-steps', 1, null, AT);
    queueNuggetStars(s, 'rocket', 'first-steps', 3, 5, LATER);
    expect(pendingNuggetStars(s, 'rocket')).toEqual([
      { nugget: 'first-steps', stars: 3, size: 5, solvedAt: LATER }
    ]);
  });

  it('ignores bad ids, stars, sizes and broken storage', () => {
    const s = memory();
    queueNuggetStars(s, 'rocket', 'Not An Id', 2, 3, AT);
    queueNuggetStars(s, 'rocket', 'first-steps', 0, 3, AT);
    queueNuggetStars(s, 'rocket', 'first-steps', 4, 3, AT);
    expect(pendingNuggetStars(s, 'rocket')).toEqual([]);
    queueNuggetStars(s, 'rocket', 'first-steps', 1, 5000, AT);
    expect(pendingNuggetStars(s, 'rocket')[0]?.size).toBeNull();
    s.setItem(NUGGET_OUTBOX_KEY, '{not json');
    expect(pendingNuggetStars(s, 'rocket')).toEqual([]);
    expect(pendingNuggetStars(null, 'rocket')).toEqual([]);
  });
});

describe('sending Nugget stars', () => {
  it('sends each with the learner own session and forgets what was kept', async () => {
    const s = memory();
    queueNuggetStars(s, 'rocket', 'first-steps', 2, 9, AT);
    queueNuggetStars(s, 'rocket', 'round-the-rock', 3, null, AT);
    queueNuggetStars(s, 'star', 'first-steps', 1, 4, AT);
    const calls: { url: string; init: RequestInit }[] = [];
    const doFetch = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response('2', { status: 200 });
    }) as unknown as typeof fetch;
    expect(await sendNuggetStars(s, 'rocket', 'tok', doFetch)).toEqual({
      sent: 2,
      left: 0,
      signedOut: false
    });
    expect(calls[0]?.url).toBe('/db/rest/v1/rpc/record_nugget_stars');
    expect((calls[0]?.init.headers as Record<string, string>).authorization).toBe('Bearer tok');
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({
      p_nugget: 'first-steps',
      p_stars: 2,
      p_size: 9,
      p_solved_at: AT
    });
    expect(pendingNuggetStars(s, 'rocket')).toEqual([]);
    // Another learner's stars on the same phone wait for their own session.
    expect(pendingNuggetStars(s, 'star')).toHaveLength(1);
  });

  it('keeps everything when offline or the server fails', async () => {
    const s = memory();
    queueNuggetStars(s, 'rocket', 'first-steps', 2, 9, AT);
    const offline = (async () => {
      throw new TypeError('offline');
    }) as unknown as typeof fetch;
    expect((await sendNuggetStars(s, 'rocket', 'tok', offline)).left).toBe(1);
    expect((await sendNuggetStars(s, 'rocket', 'tok', answer(500))).left).toBe(1);
    expect(pendingNuggetStars(s, 'rocket')).toHaveLength(1);
  });

  it('asks for a new sign-in when the session is refused', async () => {
    const s = memory();
    queueNuggetStars(s, 'rocket', 'first-steps', 2, 9, AT);
    expect(await sendNuggetStars(s, 'rocket', 'old', answer(401))).toEqual({
      sent: 0,
      left: 1,
      signedOut: true
    });
    expect(
      (await sendNuggetStars(s, 'rocket', 'old', answer(403, { message: 'JWT expired' }))).signedOut
    ).toBe(true);
    expect(pendingNuggetStars(s, 'rocket')).toHaveLength(1);
  });

  it('drops stars the server will never keep (no consent, Nuggets off)', async () => {
    const s = memory();
    queueNuggetStars(s, 'rocket', 'first-steps', 2, 9, AT);
    queueNuggetStars(s, 'rocket', 'round-the-rock', 1, 9, AT);
    const noConsent = answer(403, { message: 'no consent to keep records for this learner' });
    expect(await sendNuggetStars(s, 'rocket', 'tok', noConsent)).toEqual({
      sent: 0,
      left: 0,
      signedOut: false
    });
    queueNuggetStars(s, 'rocket', 'first-steps', 2, 9, AT);
    const off = answer(403, { message: 'Nuggets are switched off here' });
    expect((await sendNuggetStars(s, 'rocket', 'tok', off)).left).toBe(0);
  });

  it('goes through the /db/ allow-list', () => {
    expect(RPC.has('record_nugget_stars')).toBe(true);
  });
});
