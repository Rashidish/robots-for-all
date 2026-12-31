import { describe, expect, it, vi } from 'vitest';
import { forgetRegisteredIfNobody } from './registered-clear';

describe('taking the registered cookie away (ADR-0032)', () => {
  it('when the last session on the phone has ended', async () => {
    const post = vi.fn(async () => new Response(null, { status: 204 }));
    const done = await forgetRegisteredIfNobody({
      nobody: async () => true,
      pass: () => false,
      post: post as unknown as typeof fetch
    });
    expect(done).toBe(true);
    expect(post).toHaveBeenCalledWith('/db/registered/clear', { method: 'POST' });
  });

  it('not while someone is still signed in here, or a pass is kept', async () => {
    const post = vi.fn();
    const p = post as unknown as typeof fetch;
    expect(
      await forgetRegisteredIfNobody({ nobody: async () => false, pass: () => false, post: p })
    ).toBe(false);
    expect(
      await forgetRegisteredIfNobody({ nobody: async () => true, pass: () => true, post: p })
    ).toBe(false);
    expect(post).not.toHaveBeenCalled();
  });

  it('offline, without a fuss', async () => {
    const post = vi.fn(async () => {
      throw new TypeError('offline');
    });
    expect(
      await forgetRegisteredIfNobody({
        nobody: async () => true,
        pass: () => false,
        post: post as unknown as typeof fetch
      })
    ).toBe(false);
  });
});
