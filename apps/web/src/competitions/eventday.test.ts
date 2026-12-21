import { describe, expect, it } from 'vitest';
import { BADGE_ROLES } from '../../../../packages/events/src/blocks';
import {
  byCategory,
  arenas,
  badgesFor,
  counts,
  eventSeed,
  heatNeeds,
  type EventTeam,
  keep,
  kept,
  mmss,
  ROLES,
  type Slot,
  tableNow,
  teamFrom,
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

  it('keeps the last state of eight events on the device (All events view)', () => {
    const data = new Map<string, string>();
    const store = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v)
    };
    for (const id of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i']) keep(store, 'k', id, { id });
    expect(kept(store, 'k', 'i')?.value).toEqual({ id: 'i' });
    expect(Object.keys(JSON.parse(data.get('k') ?? '{}') as object)).toHaveLength(8);
    expect(kept(undefined, 'k', 'a')).toBeNull();
  });
});

describe('badges (EV-13)', () => {
  const team = (name: string, members: string[], checked_in: EventTeam['checked_in'] = 'here') =>
    ({
      id: name,
      name,
      class: null,
      walk_in: false,
      members,
      checked_in,
      inspection: null,
      checks: null,
      reason: null
    }) satisfies EventTeam;
  it('one per participant with their nickname, one per coach, blanks for the other roles', () => {
    const teams = [team('Bolts', ['Zee', 'Amo']), team('Nuts', ['Kai'], 'absent')];
    expect(badgesFor(teams, ['participant', 'coach', 'referee'], true, 2)).toEqual([
      { role: 'participant', team: 'Bolts', name: 'Zee' },
      { role: 'participant', team: 'Bolts', name: 'Amo' },
      { role: 'coach', team: 'Bolts', name: '' },
      { role: 'referee', team: null, name: '' },
      { role: 'referee', team: null, name: '' }
    ]);
    expect(badgesFor(teams, ['participant'], false)[0]).toEqual({
      role: 'participant',
      team: null,
      name: 'Zee'
    });
  });
  it('has the same roles as the block, and the same seed on every phone', () => {
    expect(ROLES).toEqual(BADGE_ROLES);
    expect(eventSeed('33333333-3333-4333-8333-333333333333')).toBe(
      eventSeed('33333333-3333-4333-8333-333333333333')
    );
    expect(eventSeed('33333333-3333-4333-8333-333333333333')).toBeGreaterThan(0);
  });
});

describe('knockout heats (EV-22)', () => {
  const heat = {
    stage: 4,
    slot: 1,
    a: 'x',
    b: 'y',
    a_name: 'Ants',
    b_name: 'Bees',
    score_a: null,
    score_b: null,
    replay_a: null,
    replay_b: null,
    winner: null,
    decided_by: null
  };
  it('says what a heat waits for', () => {
    expect(heatNeeds({ ...heat, b: null })).toBe('teams');
    expect(heatNeeds(heat)).toBe('scores');
    expect(heatNeeds({ ...heat, score_a: 3, score_b: 3, decided_by: 'replay' })).toBe('replay');
    expect(heatNeeds({ ...heat, score_a: 4, score_b: 3, winner: 'x', decided_by: 'score' })).toBe(
      null
    );
  });
});

describe('teamFrom (EV-f part 3b)', () => {
  const words = { walkIn: 'Walk-in team', guest: 'Guest team' };
  it('names where a team comes from', () => {
    expect(teamFrom({ class: null, walk_in: true }, words)).toBe('Walk-in team');
    expect(teamFrom({ class: null, walk_in: false, guest: true, school: 'Sunrise' }, words)).toBe(
      'Guest team, Sunrise'
    );
    expect(teamFrom({ class: null, walk_in: false, guest: true, school: null }, words)).toBe(
      'Guest team'
    );
    expect(teamFrom({ class: '5B', walk_in: false }, words)).toBe('5B');
  });
});

describe('results per category (EV-11, migration 0119)', () => {
  it('groups rows by category in the order given, one group without categories', () => {
    const rows = [
      { id: 1, category: 'junior' },
      { id: 2, category: 'junior' },
      { id: 3, category: 'senior' }
    ];
    expect(byCategory(rows).map((g) => [g.category, g.rows.map((r) => r.id)])).toEqual([
      ['junior', [1, 2]],
      ['senior', [3]]
    ]);
    const plain: { id: number; category?: string }[] = [{ id: 1 }, { id: 2 }];
    expect(byCategory(plain)).toEqual([{ category: '', rows: [{ id: 1 }, { id: 2 }] }]);
  });
});
