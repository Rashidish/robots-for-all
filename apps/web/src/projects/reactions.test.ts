import { describe, expect, it } from 'vitest';
import { loadReactions, next, NONE, sendReaction, total, used } from './reactions';

describe('reactions, like WhatsApp (PL-6)', () => {
  it('adds up and orders the bubble by the most used', () => {
    const r = { ...NONE, counts: { like: 1, wow: 3, built: 2 } };
    expect(total(r)).toBe(6);
    expect(used(r).map((k) => k.emoji)).toEqual(['🤩', '🛠️', '👍']);
    expect(used(NONE)).toEqual([]);
  });

  it('tapping the same emoji again removes it; another one changes it', () => {
    expect(next(null, 'love')).toBe('love');
    expect(next('love', 'love')).toBeNull();
    expect(next('love', 'idea')).toBe('idea');
  });

  it('sends the token only when signed in, and says when there are too many taps', async () => {
    const sent: { url: string; init: RequestInit }[] = [];
    const ok = (async (url: string, init: RequestInit) => {
      sent.push({ url, init });
      return new Response(
        JSON.stringify({ counts: { like: 1 }, mine: 'like', can_react: true, own: false })
      );
    }) as unknown as typeof fetch;
    expect((await loadReactions(ok, null, 'a'.repeat(32))).counts).toEqual({ like: 1 });
    expect(sent[0]?.url).toBe('/db/rest/v1/rpc/library_reactions_of');
    expect((sent[0]?.init.headers as Record<string, string>)['authorization']).toBeUndefined();
    await sendReaction(ok, 'tok', 'a'.repeat(32), 'like');
    expect((sent[1]?.init.headers as Record<string, string>)['authorization']).toBe('Bearer tok');
    expect(JSON.parse(String(sent[1]?.init.body))).toEqual({
      p_project: 'a'.repeat(32),
      p_kind: 'like'
    });
    const busy = (async () =>
      new Response('{"message":"too many reactions: try again later"}', {
        status: 400
      })) as unknown as typeof fetch;
    await expect(sendReaction(busy, 'tok', 'a'.repeat(32), 'wow')).rejects.toThrow('busy');
    const nothing = (async () => new Response('null')) as unknown as typeof fetch;
    expect(await loadReactions(nothing, null, 'a'.repeat(32))).toEqual(NONE);
  });
});
