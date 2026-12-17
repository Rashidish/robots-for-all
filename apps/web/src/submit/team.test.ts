import { describe, expect, it } from 'vitest';
import { type HandIn, type HandInStore, sendHandIns } from './outbox';

// Remote build challenges (SUB-4d2): a team's hand-in goes to hand_in_competition, then its
// photos to the files service, with the learner's own session; a refusal stays on the phone.
const TEAM = '00000000-0000-4000-8000-000000000001';

function memoryStore(list: HandIn[]): HandInStore & { list: HandIn[] } {
  return {
    list,
    async pending(learner) {
      return list.filter((h) => h.learner_id === learner);
    },
    async put(h) {
      const i = list.findIndex((x) => x.id === h.id);
      if (i >= 0) list[i] = h;
      else list.push(h);
    },
    async remove(id) {
      const i = list.findIndex((x) => x.id === id);
      if (i >= 0) list.splice(i, 1);
    }
  };
}

const handIn = (): HandIn => ({
  id: 'a'.repeat(32),
  learner_id: 'learner-1',
  team: TEAM,
  lesson: '',
  recorded_at: '2026-12-16T10:00:00.000Z',
  items: [{ type: 'notes', prompt: 'made', body: 'Two gears and a crank.' }],
  files: [
    {
      type: 'photo',
      position: 9,
      bytes: new Uint8Array([1, 2, 3]),
      meta: { source: 'camera', face_check: 'passed', description: 'Our robot' }
    }
  ],
  textSent: false,
  filesSent: []
});

describe("a team's remote build hand-in (SUB-4d2)", () => {
  it('goes to hand_in_competition with the team, then its photo', async () => {
    const store = memoryStore([handIn()]);
    const calls: { url: string; body: string }[] = [];
    const doFetch = (async (url: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(url), body: typeof init?.body === 'string' ? init.body : '' });
      return new Response('1', { status: String(url).includes('files') ? 201 : 200 });
    }) as typeof fetch;
    expect((await sendHandIns(store, 'learner-1', 'tok', doFetch)).sent).toBe(1);
    expect(calls.map((c) => c.url)).toEqual([
      '/db/rest/v1/rpc/hand_in_competition',
      '/files/upload'
    ]);
    expect(JSON.parse(calls[0]?.body ?? '{}')).toEqual({
      p_id: 'a'.repeat(32),
      p_team: TEAM,
      p_recorded_at: '2026-12-16T10:00:00.000Z',
      p_items: [{ type: 'notes', prompt: 'made', body: 'Two gears and a crank.' }],
      p_files: 1
    });
    expect(store.list).toEqual([]);
  });

  it('a refused hand-in (closed, not in the team) stays on the phone with the reason', async () => {
    const store = memoryStore([handIn()]);
    const doFetch = (async () =>
      new Response(JSON.stringify({ message: 'This challenge is not open for hand-ins' }), {
        status: 400
      })) as unknown as typeof fetch;
    const r = await sendHandIns(store, 'learner-1', 'tok', doFetch);
    expect(r.sent).toBe(0);
    expect(r.signedOut).toBe(false);
    expect(store.list[0]?.refused).toMatch(/not open/);
    expect(store.list[0]?.textSent).toBe(false);
  });
});
