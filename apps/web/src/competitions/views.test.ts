import { describe, expect, it, vi } from 'vitest';
import { countView } from './views';

const memory = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init));
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k)
  };
};
const ID = '11111111-1111-4111-8111-111111111111';

describe('countView', () => {
  it('sends one anonymous view per page per tab', async () => {
    const post = vi.fn(async () => new Response('true'));
    const session = memory();
    expect(await countView(ID, 'leaderboard', post, session, memory())).toBe(true);
    expect(await countView(ID, 'leaderboard', post, session, memory())).toBe(false);
    expect(await countView(ID, 'results', post, session, memory())).toBe(true);
    expect(post).toHaveBeenCalledTimes(2);
    const [url, init] = post.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/db/rest/v1/rpc/count_competition_view');
    expect(init.credentials).toBe('omit');
    expect(init.headers).toEqual({ 'content-type': 'application/json' });
    expect(JSON.parse(String(init.body))).toEqual({
      p_id: ID,
      p_page: 'leaderboard',
      p_signed_in: false
    });
  });

  it('sends nothing while view counts are switched off (MOD-g4k)', async () => {
    const post = vi.fn(async () => new Response('true'));
    expect(await countView(ID, 'leaderboard', post, memory(), memory(), false)).toBe(false);
    expect(post).not.toHaveBeenCalled();
  });

  it('says only whether someone is signed in on the device', async () => {
    const post = vi.fn(async () => new Response('true'));
    await countView(ID, 'competition', post, memory(), memory({ 'rfa-session': '{"token":"x"}' }));
    const [, init] = post.mock.calls[0] as unknown as [string, RequestInit];
    expect(String(init.body)).not.toContain('token');
    expect(JSON.parse(String(init.body)).p_signed_in).toBe(true);
  });

  it('tries again later when offline or refused', async () => {
    const session = memory();
    const down = vi.fn(async () => {
      throw new Error('offline');
    });
    expect(await countView(ID, 'results', down, session, memory())).toBe(false);
    const refused = vi.fn(async () => new Response('', { status: 500 }));
    expect(await countView(ID, 'results', refused, session, memory())).toBe(false);
    const ok = vi.fn(async () => new Response('true'));
    expect(await countView(ID, 'results', ok, session, memory())).toBe(true);
  });
});
