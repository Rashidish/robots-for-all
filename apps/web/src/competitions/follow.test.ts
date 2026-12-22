import { describe, expect, it } from 'vitest';
import type { Display, Slot } from './eventday';
import { followId, followParts, followTables, streamShown } from './follow';

const A = '11111111-1111-4111-8111-111111111111';
const T0 = Date.parse('2027-03-06T08:00:00Z');
const slot = (arena: number, n: number, team: string): Slot => ({
  arena,
  slot: n,
  starts_at: new Date(T0 + n * 180_000).toISOString(),
  kind: 'run',
  run: 1,
  team
});
const display = (slots: Slot[], confirmed = false): Display =>
  ({
    name: 'Robot Day',
    format: 'robot_timed',
    tables: 2,
    cycle_seconds: 180,
    confirmed,
    slots
  }) as Display;

describe('follow this event (EV-71)', () => {
  it('reads the event from ?c= and nothing else', () => {
    expect(followId(`?c=${A}`)).toBe(A);
    expect(followId(`?c=${A.toUpperCase()}`)).toBe(A);
    expect(followId('?c=nope')).toBeNull();
    expect(followId('')).toBeNull();
  });

  it('shows each table now and next, and drops a table once it has finished', () => {
    const d = display([slot(1, 0, 'Rangers'), slot(1, 1, 'Hooves'), slot(2, 0, 'Patrol')]);
    const at = T0 + 200_000; // table 1 on its second run; table 2 finished
    const tables = followTables(d, at);
    expect(tables).toHaveLength(1);
    expect(tables[0]).toMatchObject({ arena: 1, now: { team: 'Hooves' }, next: null });
    expect(tables[0]?.secondsLeft).toBe(160);
    expect(followTables(null, at)).toEqual([]);
    // Before the start, the first run is next.
    expect(followTables(d, T0 - 60_000)[0]).toMatchObject({ now: null, next: { team: 'Rangers' } });
  });

  it('says what to show: the board, bracket and results only when there are some', () => {
    const empty = followParts({ display: null, rows: [], bracket: null, programme: null }, T0);
    expect(empty).toMatchObject({ board: false, bracket: false, results: false, empty: true });
    const d = display([slot(1, 0, 'Rangers')], true);
    const live = followParts(
      { display: d, rows: [{}], bracket: { rounds: [] }, programme: [] },
      T0
    );
    expect(live).toMatchObject({ board: true, bracket: true, results: true, empty: false });
    // Confirmed but nothing on the board the caller may see: no results part.
    expect(followParts({ display: d, rows: [], bracket: null, programme: [] }, T0).results).toBe(
      false
    );
  });

  it('shows only an https stream link', () => {
    expect(streamShown('https://stream.example.org/live')).toBe(true);
    expect(streamShown('http://stream.example.org/live')).toBe(false);
    expect(streamShown('javascript:alert(1)')).toBe(false);
    expect(streamShown(null)).toBe(false);
  });
});
