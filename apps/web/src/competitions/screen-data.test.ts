import { describe, expect, it } from 'vitest';
import type { BoardRow } from './board';
import type { Display, ScreenRun, Slot } from './eventday';
import {
  asker,
  boardValue,
  comingUp,
  judged,
  loadScreen,
  panelBand,
  panelColumns,
  podium,
  progressDots,
  raceTime,
  roundNow,
  runValue,
  sharedDayName,
  tableProgress,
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

describe('the big screen extras (EV-BS3)', () => {
  const at = (min: number) => new Date(Date.UTC(2026, 11, 20, 9, min)).toISOString();
  const slot = (
    arena: number,
    n: number,
    min: number,
    run: number | null,
    team = 'Ants'
  ): Slot => ({
    arena,
    slot: n,
    starts_at: at(min),
    kind: run === null ? 'break' : 'run',
    run,
    team: run === null ? null : team
  });
  const scored = (extra: Partial<ScreenRun> = {}): ScreenRun => ({
    team: 'Ants',
    run: 1,
    arena: 1,
    slot: 1,
    time_ms: 12000,
    penalties: 0,
    did_not_finish: false,
    points: null,
    items: [{ label: 'Rhinos found', count: 2, max: 3 }],
    at: at(2),
    ...extra
  });
  const display = (extra: Partial<Display> = {}): Display => ({
    name: 'Rhino Patrol',
    format: 'robot_missions',
    tables: 2,
    cycle_seconds: 120,
    confirmed: false,
    slots: [slot(1, 1, 0, 1), slot(1, 2, 2, null), slot(1, 3, 4, 1, 'Bees'), slot(2, 1, 0, 2)],
    ...extra
  });

  it('draws progress as filled and empty dots', () => {
    expect(progressDots(2, 3)).toBe('●●○');
    expect(progressDots(0, 2)).toBe('○○');
    expect(progressDots(5, 3)).toBe('●●●');
  });

  it("shows a table's scored run while it is on the table or has just finished, never later", () => {
    const d = display({ tables_last: [scored()] });
    expect(tableProgress(d, 1, d.slots[0] ?? null)?.team).toBe('Ants');
    // Past a break, the next run's card still shows the run that just ended, with its team.
    expect(tableProgress(d, 1, d.slots[2] ?? null)?.team).toBe('Ants');
    expect(tableProgress(d, 2, d.slots[3] ?? null)).toBeNull();
    expect(
      tableProgress(display({ tables_last: [scored({ items: null })] }), 1, d.slots[0] ?? null)
    ).toBeNull();
    const later = display({
      tables_last: [scored()],
      slots: [...d.slots, slot(1, 4, 6, 2, 'Cats')]
    });
    expect(tableProgress(later, 1, later.slots[4] ?? null)).toBeNull();
    expect(tableProgress(d, 1, null)).toBeNull();
  });

  it('shows points, else the time with penalties, else not finished', () => {
    expect(runValue(scored({ points: 45 }), t)).toBe('45 comp_screen_pts');
    expect(runValue(scored({ penalties: 2 }), t)).toBe('0:22.00');
    expect(runValue(scored({ did_not_finish: true, time_ms: null }), t)).toBe(
      'comp_board_not_finished'
    );
  });

  it('gives the round running now, and null between rounds', () => {
    const d = display();
    expect(roundNow(d, [1, 2], Date.parse(at(1)))).toBe(2);
    expect(roundNow(d, [1], Date.parse(at(3)))).toBeNull();
    expect(roundNow(d, [1], Date.parse(at(5)))).toBe(1);
  });

  it('names the day only when every event shown gives the same name', () => {
    const day = (n: string | null) => display({ day_name: n });
    expect(sharedDayName([day('Robotics Day'), day('Robotics Day')])).toBe('Robotics Day');
    expect(sharedDayName([day('Robotics Day'), day(null)])).toBeNull();
    expect(sharedDayName([day('A day'), day('B day')])).toBeNull();
    expect(sharedDayName([null])).toBeNull();
  });
});
