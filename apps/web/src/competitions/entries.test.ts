// Competitions CPT-2: entries kept on the phone and sent when online, with the right session.
import { describe, expect, it } from 'vitest';
import {
  type Enterable,
  type Entry,
  enterableNow,
  keepEntry,
  keepList,
  keptList,
  MAX_WAITING,
  sendEntries,
  waitingEntries
} from './entries';

function memory(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
    removeItem: (k) => void m.delete(k),
    clear: () => m.clear(),
    key: () => null,
    get length() {
      return m.size;
    }
  };
}

const comp = (o: Partial<Enterable> = {}): Enterable => ({
  id: 'c1',
  name: 'Patrol Cup',
  format: 'sim_challenge',
  world_id: 'rhino-patrol',
  opens_at: '2027-03-01T00:00:00Z',
  closes_at: '2027-03-14T00:00:00Z',
  max_attempts: 3,
  attempts: 1,
  maze_number: 7,
  maze_size: 4,
  ...o
});
const entry = (o: Partial<Entry> = {}): Entry => ({
  id: 'e1',
  owner: 'learner:L1',
  competition: 'c1',
  name: 'Patrol Cup',
  world: 'rhino-patrol',
  saved_at: '2027-03-02T10:00:00Z',
  program: 'print(1)',
  calls: [{ step: 0, call: 'motor_left', value: 50 }],
  end_ms: 4000,
  seed: 3141592653,
  inputs: [
    [1200, 'buttonA', 1],
    [1300, 'buttonA', 0]
  ],
  ...o
});
const NOW = Date.parse('2027-03-02T12:00:00Z');

describe('which competitions a run can enter', () => {
  const none = () => [] as string[];
  it('open ones on this course, with tries left after the ones waiting', () => {
    expect(enterableNow([comp()], 'rhino-patrol', none, [], NOW)).toHaveLength(1);
    expect(enterableNow([comp()], 'open-floor', none, [], NOW)).toHaveLength(0);
    expect(
      enterableNow([comp({ opens_at: '2027-03-05T00:00:00Z' })], 'rhino-patrol', none, [], NOW)
    ).toHaveLength(0);
    expect(
      enterableNow([comp()], 'rhino-patrol', none, [entry(), entry({ id: 'e2' })], NOW)
    ).toHaveLength(0);
  });
  it('a season run takes any of its courses', () => {
    const s = comp({ format: 'season_run', world_id: 'rhino-patrol' });
    const courses = (id: string) =>
      id === 'rhino-patrol' ? ['rhino-patrol-junior', 'rhino-patrol'] : [];
    expect(enterableNow([s], 'rhino-patrol-junior', courses, [], NOW)).toHaveLength(1);
    expect(enterableNow([s], 'open-floor', courses, [], NOW)).toHaveLength(0);
  });
});

describe('the list and the outbox on the phone', () => {
  it('keeps each person’s list apart', () => {
    const store = memory();
    keepList(store, 'learner:L1', [comp()]);
    keepList(store, 'adult', []);
    expect(keptList(store, 'learner:L1')).toHaveLength(1);
    expect(keptList(store, 'learner:L2')).toEqual([]);
  });
  it('keeps at most a few entries waiting', () => {
    const store = memory();
    for (let i = 0; i < MAX_WAITING; i++)
      expect(keepEntry(store, entry({ id: `e${i}` }))).toBe(true);
    expect(keepEntry(store, entry({ id: 'more' }))).toBe(false);
  });
});

describe('sending', () => {
  it('sends only this person’s entries, with their session, and keeps the rest', async () => {
    const store = memory();
    keepEntry(store, entry({ id: 'e1' }));
    keepEntry(store, entry({ id: 'e2', owner: 'learner:L2' }));
    const sent: { auth: string; body: Record<string, unknown> }[] = [];
    const fake = (async (_url: string, init: RequestInit) => {
      sent.push({
        auth: new Headers(init.headers).get('authorization') ?? '',
        body: JSON.parse(String(init.body)) as Record<string, unknown>
      });
      return Response.json({
        entry: 'x',
        attempts: 2,
        best: true,
        report: { timeMs: 3000, score: 40 }
      });
    }) as typeof fetch;
    const out = await sendEntries(store, 'learner:L1', 'tok1', fake);
    expect(out.results).toMatchObject([{ id: 'e1', ok: true, best: true, attempts: 2 }]);
    expect(sent).toHaveLength(1);
    expect(sent[0]?.auth).toBe('Bearer tok1');
    expect(sent[0]?.body).toMatchObject({
      competition: 'c1',
      saved_at: '2027-03-02T10:00:00Z',
      end_ms: 4000,
      seed: 3141592653,
      inputs: [
        [1200, 'buttonA', 1],
        [1300, 'buttonA', 0]
      ]
    });
    expect(sent[0]?.body).not.toHaveProperty('owner');
    expect(waitingEntries(store).map((e) => e.id)).toEqual(['e2']);
  });

  it('offline or busy: the entry waits; refused: it leaves with the reason', async () => {
    const store = memory();
    keepEntry(store, entry());
    const offline = (async () => {
      throw new TypeError('offline');
    }) as typeof fetch;
    expect((await sendEntries(store, 'learner:L1', 't', offline)).left).toBe(1);
    const busy = (async () => new Response('', { status: 503 })) as typeof fetch;
    expect((await sendEntries(store, 'learner:L1', 't', busy)).left).toBe(1);
    const refused = (async () =>
      Response.json({ message: 'no attempts left' }, { status: 400 })) as typeof fetch;
    const out = await sendEntries(store, 'learner:L1', 't', refused);
    expect(out.results).toEqual([
      { id: 'e1', name: 'Patrol Cup', ok: false, message: 'no attempts left' }
    ]);
    expect(waitingEntries(store)).toEqual([]);
  });

  it('a refused session stops and keeps everything', async () => {
    const store = memory();
    keepEntry(store, entry());
    const out = await sendEntries(
      store,
      'learner:L1',
      't',
      (async () => new Response('', { status: 401 })) as typeof fetch
    );
    expect(out.signedOut).toBe(true);
    expect(waitingEntries(store)).toHaveLength(1);
  });
});
