import { describe, expect, it, vi } from 'vitest';
import { countHomeView } from './home-views';

const memory = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v)
  };
};

describe('countHomeView (PE-20)', () => {
  it('sends one anonymous view per page per tab: the lesson and the language only', async () => {
    const post = vi.fn(async () => new Response('true'));
    const tab = memory();
    expect(await countHomeView('p1-crank-01', 'zu', post, tab)).toBe(true);
    expect(await countHomeView('p1-crank-01', 'zu', post, tab)).toBe(false);
    expect(post).toHaveBeenCalledTimes(1);
    const [url, init] = post.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/db/rest/v1/rpc/count_home_view');
    expect(init.credentials).toBe('omit');
    expect(init.headers).toEqual({ 'content-type': 'application/json' });
    expect(JSON.parse(String(init.body))).toEqual({ p_lesson: 'p1-crank-01', p_language: 'zu' });
  });

  it('tries again later when offline or refused', async () => {
    const tab = memory();
    const down = vi.fn(async () => {
      throw new Error('offline');
    });
    expect(await countHomeView('p1-crank-01', 'en', down, tab)).toBe(false);
    const refused = vi.fn(async () => new Response('', { status: 500 }));
    expect(await countHomeView('p1-crank-01', 'en', refused, tab)).toBe(false);
    expect(
      await countHomeView(
        'p1-crank-01',
        'en',
        vi.fn(async () => new Response('true')),
        tab
      )
    ).toBe(true);
  });
});
