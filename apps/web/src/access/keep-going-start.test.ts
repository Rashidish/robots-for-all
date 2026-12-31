import { describe, expect, it, vi } from 'vitest';
import { renewAndReload, type RenewDeps } from './keep-going-start';

function deps(over: Partial<RenewDeps> = {}) {
  const kept = new Map<string, string>();
  const reload = vi.fn();
  const post = vi.fn(async () => new Response('[]'));
  const d: RenewDeps = {
    token: async () => 'tok',
    post: post as unknown as typeof fetch,
    tab: { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v) },
    path: '/lessons/f/',
    reload,
    ...over
  };
  return { d, reload, post };
}

describe('getting the registered cookie back on Register free to keep going (ADR-0032)', () => {
  it('with one signed-in call, then opens the page again', async () => {
    const { d, reload, post } = deps();
    expect(await renewAndReload(d)).toBe(true);
    expect(post).toHaveBeenCalledWith(
      '/db/rest/v1/rpc/my_modules',
      expect.objectContaining({ headers: expect.objectContaining({ authorization: 'Bearer tok' }) })
    );
    expect(reload).toHaveBeenCalledOnce();
  });

  it('once per page in a tab, so it never loops', async () => {
    const { d, reload } = deps();
    await renewAndReload(d);
    expect(await renewAndReload(d)).toBe(false);
    expect(reload).toHaveBeenCalledOnce();
  });

  it('not when nobody is signed in here, or the database refuses', async () => {
    const none = deps({ token: async () => null });
    expect(await renewAndReload(none.d)).toBe(false);
    expect(none.post).not.toHaveBeenCalled();
    const refused = deps({
      post: (async () => new Response('', { status: 401 })) as unknown as typeof fetch
    });
    expect(await renewAndReload(refused.d)).toBe(false);
    expect(refused.reload).not.toHaveBeenCalled();
  });
});
