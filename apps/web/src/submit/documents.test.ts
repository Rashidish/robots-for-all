import { describe, expect, it } from 'vitest';
import { type HandIn, type HandInStore, sendHandIns } from './outbox';

// A project's documents for an event (EV-SF-c2): each goes to hand_in_stand_document with the
// learner's own session, then its pages to the files service; a refusal stays on the phone.
const STAND = '00000000-0000-4000-8000-000000000001';
const DOC = '00000000-0000-4000-8000-000000000002';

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

const page = (position: number) => ({
  type: 'photo' as const,
  position,
  bytes: new Uint8Array([1, 2, 3]),
  meta: { source: 'camera', face_check: 'passed', description: `Page ${position - 7}` }
});
const handIn = (over: Partial<HandIn> = {}): HandIn => ({
  id: 'a'.repeat(32),
  learner_id: 'learner-1',
  document: { p_stand: STAND, p_document: DOC, p_abstract: null, p_declared: null },
  lesson: '',
  recorded_at: '2026-12-24T10:00:00.000Z',
  items: [],
  files: [page(8), page(9)],
  textSent: false,
  filesSent: [],
  ...over
});

describe("a project's document hand-in (EV-SF-c2)", () => {
  it('goes to hand_in_stand_document, then each page', async () => {
    const store = memoryStore([handIn()]);
    const calls: { url: string; body: string }[] = [];
    const doFetch = (async (url: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(url), body: typeof init?.body === 'string' ? init.body : '' });
      return new Response('1', { status: String(url).includes('files') ? 201 : 200 });
    }) as typeof fetch;
    expect((await sendHandIns(store, 'learner-1', 'tok', doFetch)).sent).toBe(1);
    expect(calls.map((c) => c.url)).toEqual([
      '/db/rest/v1/rpc/hand_in_stand_document',
      '/files/upload',
      '/files/upload'
    ]);
    expect(JSON.parse(calls[0]?.body ?? '{}')).toEqual({
      p_id: 'a'.repeat(32),
      p_stand: STAND,
      p_document: DOC,
      p_recorded_at: '2026-12-24T10:00:00.000Z',
      p_abstract: null,
      p_declared: null,
      p_files: 2
    });
    expect(store.list).toEqual([]);
  });

  it('an abstract has no files; a refusal stays on the phone with the reason', async () => {
    const store = memoryStore([
      handIn({
        files: [],
        document: {
          p_stand: STAND,
          p_document: DOC,
          p_abstract: 'We built a car.',
          p_declared: null
        }
      })
    ]);
    const doFetch = (async () =>
      new Response(JSON.stringify({ message: 'This event is not taking documents now' }), {
        status: 400
      })) as unknown as typeof fetch;
    const r = await sendHandIns(store, 'learner-1', 'tok', doFetch);
    expect(r.sent).toBe(0);
    expect(r.signedOut).toBe(false);
    expect(store.list[0]?.refused).toMatch(/not taking documents/);
  });
});
