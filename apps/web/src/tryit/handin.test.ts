import { describe, expect, it } from 'vitest';
import { type HandIn, type HandInStore, sendHandIns } from '../submit/outbox';
import {
  challengeFile,
  challengeHandIn,
  readChallengeFile,
  snapshotLink,
  type SolvedChallenge
} from './handin';

const solved: SolvedChallenge = {
  challenge: 'gentle_lift',
  kind: 'cam',
  values: { rpm: 20, radius: 30, offset: 6, extra: 99 },
  target: 12,
  stars: 3,
  changes: 2
};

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

describe('a solved challenge handed in (TI-c2c2)', () => {
  it('keeps only the machine’s own sliders and reads back; anything else is refused', () => {
    const file = JSON.parse(challengeFile(solved)) as Record<string, unknown>;
    expect(file['values']).toEqual({ rpm: 20, radius: 30, offset: 6 });
    expect(readChallengeFile(file)).toEqual({
      ...solved,
      values: { rpm: 20, radius: 30, offset: 6 }
    });
    expect(readChallengeFile({ ...file, format: 'robot-for-all-circuit' })).toBeNull();
    expect(readChallengeFile({ ...file, kind: 'rocket' })).toBeNull();
    expect(readChallengeFile({ ...file, values: { rpm: 20 } })).toBeNull();
    expect(readChallengeFile({ ...file, challenge: 'Bad id' })).toBeNull();
    expect(readChallengeFile('nope')).toBeNull();
  });

  it('opens as the machine drawn at those settings', () => {
    expect(snapshotLink(solved)).toBe('/machines/print/?kind=cam&rpm=20&radius=30&offset=6');
  });

  it('goes to hand_in_challenge, then its one file, with the learner’s session', async () => {
    const h = await challengeHandIn('learner-1', solved, 'Solved: gentle lift');
    expect(h).toMatchObject({ challenge: 'gentle_lift', lesson: '', items: [] });
    const store = memoryStore([h]);
    const calls: { url: string; body: string; upload?: string }[] = [];
    const doFetch = (async (url: RequestInfo | URL, init?: RequestInit) => {
      const hd = init?.headers as Record<string, string>;
      calls.push({
        url: String(url),
        body: typeof init?.body === 'string' ? init.body : '',
        ...(hd['x-rfa-upload'] ? { upload: hd['x-rfa-upload'] } : {})
      });
      return new Response('1', { status: String(url).includes('files') ? 201 : 200 });
    }) as typeof fetch;
    expect((await sendHandIns(store, 'learner-1', 'tok', doFetch)).sent).toBe(1);
    expect(calls.map((c) => c.url)).toEqual(['/db/rest/v1/rpc/hand_in_challenge', '/files/upload']);
    expect(JSON.parse(calls[0]?.body ?? '{}')).toMatchObject({ p_challenge: 'gentle_lift' });
    expect(JSON.parse(calls[1]?.upload ?? '{}')).toMatchObject({ type: 'file', position: 8 });
    expect(store.list).toEqual([]);
  });

  it('a refused challenge stays on the phone with the reason', async () => {
    const store = memoryStore([await challengeHandIn('learner-1', solved, 'x')]);
    const doFetch = (async () =>
      new Response(JSON.stringify({ message: 'This challenge isn’t set for you' }), {
        status: 400
      })) as typeof fetch;
    await sendHandIns(store, 'learner-1', 'tok', doFetch);
    expect(store.list[0]?.refused).toMatch(/isn’t set for you/);
  });
});
