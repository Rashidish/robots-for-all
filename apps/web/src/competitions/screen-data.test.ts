import { describe, expect, it } from 'vitest';
import type { BoardRow } from './board';
import type { Slot } from './eventday';
import {
  asker,
  boardValue,
  comingUp,
  judged,
  loadScreen,
  panelBand,
  panelColumns,
  podium,
  raceTime,
  rotateSeconds,
  screenAddress,
  screenEvents,
  secondsSince,
  todayEvents
} from './screen-data';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const t = (k: string) => k;
const row = (place: number, extra: Partial<BoardRow> = {}): BoardRow =>
  ({
    bracket: '',
    place,
    kind: 'team',
    name: `T${place}`,
    organisation: null,
    status: 'done',
    score: null,
    time_ms: 12470,
    ...extra
  }) as BoardRow;

function memory() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v)
  };
}

describe('the big screen news', () => {
  it('reads the events from the address, without repeats, at most 8', () => {
    expect(screenEvents(`?events=${A},${B},${A},bad`)).toEqual([A, B]);
    expect(screenEvents(`?c=${A}`)).toEqual([A]);
    expect(screenEvents('?events=')).toEqual([]);
  });
  it('rotates every 20 to 60 seconds, or not at all', () => {
    expect(rotateSeconds('?rotate=5')).toBe(20);
    expect(rotateSeconds('?rotate=90')).toBe(60);
    expect(rotateSeconds('?rotate=30')).toBe(30);
    expect(rotateSeconds('')).toBeNull();
  });
  it('keeps the choice in the address', () => {
    expect(screenAddress([A, B], 30)).toBe(`?events=${A},${B}&rotate=30`);
    expect(screenAddress([A, B], null)).toBe(`?events=${A},${B}`);
  });
  it('lays panels 2, 3 or 4 across and colours them in the CI order', () => {
    expect([1, 2, 3, 4, 5, 8].map(panelColumns)).toEqual([1, 2, 3, 4, 4, 4]);
    expect([0, 1, 2, 3, 4].map(panelBand)).toEqual([
      'petrol',
      'schools',
      'families',
      'clubs',
      'petrol'
    ]);
  });
  it('shows times, points and the podium', () => {
    expect(raceTime(12470)).toBe('0:12.47');
    expect(raceTime(75000)).toBe('1:15.00');
    expect(boardValue(row(1), t)).toBe('0:12.47');
    expect(boardValue(row(1, { time_ms: null, score: 40 }), t)).toBe('40 comp_screen_pts');
    expect(boardValue(row(1, { status: 'entered', time_ms: null }), t)).toBe(
      'comp_board_not_finished'
    );
    expect(podium([row(1), row(2), row(3), row(4)]).map((r) => r.place)).toEqual([2, 1, 3]);
    expect(secondsSince(1000, 3500)).toBe(2);
    expect(secondsSince(5000, 1000)).toBe(0);
    expect(judged([row(1), row(2, { status: 'entered' })])).toEqual({ done: 1, total: 2 });
  });
  it("lists today's events and the next runs across events", () => {
    const now = new Date(2026, 11, 20, 10).getTime();
    const day = (h: number) => new Date(2026, 11, 20, h).toISOString();
    const list = [
      { id: 'a', opens_at: day(8), closes_at: day(16), status: 'open' },
      { id: 'b', opens_at: day(8), closes_at: day(16), status: 'cancelled' },
      {
        id: 'c',
        opens_at: new Date(2026, 11, 22).toISOString(),
        closes_at: new Date(2026, 11, 23).toISOString(),
        status: 'open'
      }
    ];
    expect(todayEvents(list, now).map((c) => c.id)).toEqual(['a']);
    const slot = (h: number, team: string, kind = 'run'): Slot =>
      ({ arena: 1, slot: h, starts_at: day(h), kind, run: 1, team }) as Slot;
    const next = comingUp(
      [
        { name: 'X', slots: [slot(9, 'old'), slot(12, 'late'), slot(11, 'b', 'break')] },
        { name: 'Y', slots: [slot(11, 'soon')] }
      ],
      now
    );
    expect(next.map((c) => `${c.event}:${c.team}`)).toEqual(['Y:soon', 'X:late']);
  });
  it('keeps the last news and says how old it is when the connection drops', async () => {
    const store = memory();
    const display = {
      name: 'Day',
      format: 'robot_timed',
      tables: 1,
      cycle_seconds: 60,
      confirmed: false,
      slots: []
    };
    const ok = async <T>(fn: string) => (fn === 'competition_display' ? display : []) as T;
    const live = await loadScreen(A, ok, store, () => 1000);
    expect(live.kind).toBe('live');
    const down = async <T>(): Promise<T> => {
      throw new Error('Failed to fetch');
    };
    const stale = await loadScreen(A, down, store, () => 9000);
    expect(stale.kind).toBe('stale');
    expect(await loadScreen(B, down, store)).toEqual({ kind: 'offline' });
    const refused = async <T>(): Promise<T> => {
      throw new Error('refused');
    };
    expect(await loadScreen(A, refused, store)).toEqual({ kind: 'refused' });
  });
  it('asks with the token, and treats 401 as refused', async () => {
    const seen: RequestInit[] = [];
    const post = (async (_u: string, init: RequestInit) => {
      seen.push(init);
      return new Response('null', { status: 401 });
    }) as unknown as typeof fetch;
    await expect(asker(A, 'tok', post)('competition_display')).rejects.toThrow('refused');
    expect((seen[0]?.headers as Record<string, string>)['authorization']).toBe('Bearer tok');
  });
});
