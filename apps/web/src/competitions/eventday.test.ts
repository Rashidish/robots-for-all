import { describe, expect, it } from 'vitest';
import {
  arenas,
  counts,
  type EventTeam,
  keep,
  kept,
  mmss,
  type Slot,
  tableNow,
  teamFromQr,
  teamQr
} from './eventday';

const ID = '11111111-1111-4111-8111-111111111111';
const T0 = Date.parse('2026-12-05T08:00:00Z');
const slot = (arena: number, n: number, team: string | null, kind: Slot['kind'] = 'run'): Slot => ({
  arena,
  slot: n,
  starts_at: new Date(T0 + (n - 1) * 120_000).toISOString(),
  kind,
  run: kind === 'run' ? 1 : null,
  team
});
const slots = [
  slot(1, 1, 'Bolts'),
  slot(1, 2, null, 'break'),
  slot(1, 3, 'Nuts'),
  slot(1, 4, 'Gears'),
  slot(2, 1, 'Sparks')
];

describe('event day helpers (CPT-4b)', () => {
  it('reads a team card QR back, and nothing else', () => {
    expect(teamFromQr(teamQr(ID))).toBe(ID);
    expect(teamFromQr(ID)).toBe(ID);
    expect(teamFromQr('https://example.org')).toBeNull();
  });

  it('now, next and on deck per table, with the time left', () => {
    const before = tableNow(slots, 1, 120, T0 - 30_000);
    expect([before.now, before.next?.team, before.onDeck?.kind, before.secondsLeft]).toEqual([
      null,
      'Bolts',
      'break',
      30
    ]);
    const during = tableNow(slots, 1, 120, T0 + 150_000);
    expect([during.now?.kind, during.next?.team, during.onDeck?.team, during.secondsLeft]).toEqual([
      'break',
      'Nuts',
      'Gears',
      90
    ]);
    const after = tableNow(slots, 1, 120, T0 + 3_600_000);
    expect(after.now).toBeNull();
    expect(arenas(slots)).toEqual([1, 2]);
    expect(mmss(90)).toBe('1:30');
  });

  it('counts check-in and inspection', () => {
    const team = (
      checked_in: EventTeam['checked_in'],
      inspection: EventTeam['inspection']
    ): EventTeam => ({
      id: ID,
      name: 'x',
      class: null,
      walk_in: false,
      members: [],
      checked_in,
      inspection,
      checks: null,
      reason: null
    });
    expect(
      counts([team('here', 'passed'), team('late', null), team(null, null), team('absent', null)])
    ).toEqual({
      here: 1,
      late: 1,
      absent: 1,
      waiting: 1,
      passed: 1
    });
  });

  it('keeps the last state of three events on the phone', () => {
    const data = new Map<string, string>();
    const store = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v)
    };
    for (const id of ['a', 'b', 'c', 'd']) keep(store, 'k', id, { id });
    expect(kept(store, 'k', 'd')?.value).toEqual({ id: 'd' });
    expect(Object.keys(JSON.parse(data.get('k') ?? '{}') as object)).toHaveLength(3);
    expect(kept(undefined, 'k', 'a')).toBeNull();
  });
});
