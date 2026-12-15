import { describe, expect, it } from 'vitest';
import {
  keepRound,
  MAX_ROUNDS_WAITING,
  readEnterLink,
  roundEnterLink,
  roundMachineLink,
  roundsOpenNow,
  sendRounds,
  waitingRounds,
  type RoundEntry,
  type RoundToEnter
} from './rounds';

const COMP = '11111111-2222-4333-8444-555555555555';

function memory(): Storage {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
    clear: () => data.clear(),
    key: () => null,
    get length() {
      return data.size;
    }
  };
}

const entry = (over: Partial<RoundEntry> = {}): RoundEntry => ({
  id: 'e1',
  owner: 'learner:a',
  competition: COMP,
  values: { driver: 12, driven: 36 },
  solve_ms: 4200,
  saved_at: '2026-12-15T10:00:00.000Z',
  ...over
});

describe('Try it round links', () => {
  it('opens the machine on the round’s challenge and target', () => {
    expect(
      roundMachineLink(
        '/machines/',
        { id: 'slow_and_strong', topic: 'gear-train' },
        { id: COMP, target: '3' }
      )
    ).toBe(`/machines/gear-train/?tryit=slow_and_strong&target=3&round=${COMP}#try-it`);
  });

  it('comes back with the settings, and reads them only when they make sense', () => {
    const link = roundEnterLink(
      '/machines/round/',
      COMP,
      { driver: 12, driven: 36 },
      4200.4,
      '2026-12-15T10:00:00.000Z'
    );
    expect(link.startsWith('/machines/round/?c=')).toBe(true);
    expect(readEnterLink(link.slice(link.indexOf('?')))).toEqual({
      competition: COMP,
      values: { driver: 12, driven: 36 },
      solve_ms: 4200,
      saved_at: '2026-12-15T10:00:00.000Z'
    });
    expect(readEnterLink(`?c=nope&v={"a":1}&ms=1&at=2026-12-15T10:00:00Z`)).toBeNull();
    expect(readEnterLink(`?c=${COMP}&v=[1]&ms=1&at=2026-12-15T10:00:00Z`)).toBeNull();
    expect(readEnterLink(`?c=${COMP}&v={"A b":1}&ms=1&at=2026-12-15T10:00:00Z`)).toBeNull();
    expect(readEnterLink(`?c=${COMP}&v={"a":"1"}&ms=1&at=2026-12-15T10:00:00Z`)).toBeNull();
    expect(readEnterLink(`?c=${COMP}&v={"a":1}&ms=-1&at=2026-12-15T10:00:00Z`)).toBeNull();
    expect(readEnterLink(`?c=${COMP}&v={"a":1}&ms=1&at=soon`)).toBeNull();
    expect(readEnterLink('')).toBeNull();
  });
});

describe('rounds open now', () => {
  const round: RoundToEnter = {
    id: COMP,
    name: 'Gear Cup',
    challenge_id: 'slow_and_strong',
    target: 3,
    opens_at: '2026-12-14T00:00:00Z',
    closes_at: '2026-12-20T00:00:00Z',
    max_attempts: 2,
    attempts: 1
  };
  const now = Date.parse('2026-12-15T00:00:00Z');
  it('counts the attempts waiting on the phone', () => {
    expect(roundsOpenNow([round], [], now)).toHaveLength(1);
    expect(roundsOpenNow([round], [entry()], now)).toHaveLength(0);
    expect(roundsOpenNow([round], [], Date.parse('2026-12-21T00:00:00Z'))).toHaveLength(0);
  });
});

describe('the round outbox', () => {
  it('keeps one solve once and no more than the limit', () => {
    const store = memory();
    expect(keepRound(store, entry())).toBe(true);
    expect(keepRound(store, entry({ id: 'e2' }))).toBe(true);
    expect(waitingRounds(store)).toHaveLength(1);
    for (let i = 1; i < MAX_ROUNDS_WAITING; i += 1)
      keepRound(store, entry({ id: `x${i}`, saved_at: new Date(i * 1000).toISOString() }));
    expect(waitingRounds(store)).toHaveLength(MAX_ROUNDS_WAITING);
    expect(keepRound(store, entry({ id: 'over', saved_at: '2026-12-16T00:00:00Z' }))).toBe(false);
  });

  it('sends with the owner’s session; answered entries leave, offline ones wait', async () => {
    const store = memory();
    keepRound(store, entry());
    keepRound(store, entry({ id: 'e2', owner: 'adult', saved_at: '2026-12-15T11:00:00Z' }));
    const sent: { url: string; init: RequestInit }[] = [];
    const ok = (async (url: string, init: RequestInit) => {
      sent.push({ url, init });
      return new Response(JSON.stringify({ best: true, report: { score: 92 } }), { status: 200 });
    }) as unknown as typeof fetch;
    const out = await sendRounds(store, 'learner:a', 'tok', ok);
    expect(out.results).toEqual([
      { competition: COMP, ok: true, score: 92, onTarget: true, best: true }
    ]);
    expect(sent).toHaveLength(1);
    expect(JSON.parse(String(sent[0]?.init.body))).toEqual({
      competition: COMP,
      saved_at: '2026-12-15T10:00:00.000Z',
      values: { driver: 12, driven: 36 },
      solve_ms: 4200
    });
    expect(waitingRounds(store).map((e) => e.owner)).toEqual(['adult']);

    const offline = (async () => {
      throw new TypeError('offline');
    }) as unknown as typeof fetch;
    expect((await sendRounds(store, 'adult', 'tok', offline)).results).toEqual([]);
    expect(waitingRounds(store)).toHaveLength(1);

    const refused = (async () =>
      new Response(JSON.stringify({ message: 'no attempts left' }), {
        status: 400
      })) as unknown as typeof fetch;
    expect((await sendRounds(store, 'adult', 'tok', refused)).results).toEqual([
      { competition: COMP, ok: false, message: 'no attempts left' }
    ]);
    expect(waitingRounds(store)).toEqual([]);
  });

  it('stops when the session is refused', async () => {
    const store = memory();
    keepRound(store, entry());
    const out = await sendRounds(
      store,
      'learner:a',
      'tok',
      (async () => new Response('{}', { status: 401 })) as unknown as typeof fetch
    );
    expect(out.signedOut).toBe(true);
    expect(waitingRounds(store)).toHaveLength(1);
  });
});
