import { describe, expect, it } from 'vitest';
import {
  accreditation,
  boards,
  DEFAULT_INSPECTION,
  inspectionV2,
  knockoutScore,
  qualifying
} from './blocks';
import {
  crossedPairs,
  emptyHistory,
  heatWinner,
  inspect,
  pairRound,
  playKnockout,
  practiceSlots,
  rankQualifying,
  rankValue
} from './eventday';
import { fieldsOf, parseSettings } from './forms';

describe('inspection checklist (EV-14)', () => {
  const items = [
    ...DEFAULT_INSPECTION.slice(0, 2),
    {
      id: 'width',
      label: 'Fits the 480 mm start zone',
      kind: 'measure' as const,
      unit: 'mm' as const,
      max: 480,
      fails: true
    },
    { id: 'decorated', label: 'Theme decoration', kind: 'yes_no' as const, fails: false }
  ];
  const all = { size: true, battery: true, width: 470, decorated: true };
  it('passes, notes, asks to fix, then fails on the last attempt', () => {
    expect(inspect(items, all, 1, 2)).toEqual({
      result: 'passed',
      failing: [],
      notes: [],
      missing: []
    });
    expect(inspect(items, { ...all, decorated: false }, 1, 2).result).toBe('passed');
    expect(inspect(items, { ...all, decorated: false }, 1, 2).notes).toEqual(['decorated']);
    expect(inspect(items, { ...all, width: 500 }, 1, 2)).toMatchObject({
      result: 'fix',
      failing: ['width']
    });
    expect(inspect(items, { ...all, width: 500 }, 2, 2).result).toBe('failed');
    expect(inspect(items, { size: true }, 1, 2)).toMatchObject({
      result: 'incomplete',
      missing: ['battery', 'width', 'decorated']
    });
  });
  it('is checked in the template and edited as JSON, starting from today’s six items', () => {
    expect(parseSettings(inspectionV2, { items, attempts: 2 }).ok).toBe(true);
    const bad = parseSettings(inspectionV2, {
      items: [{ id: 'w', label: 'Width', kind: 'measure', fails: true }],
      attempts: 1
    });
    expect(bad.ok).toBe(false);
    expect(fieldsOf(inspectionV2)[0]).toEqual({
      key: 'items',
      kind: 'json',
      example: DEFAULT_INSPECTION
    });
    expect(DEFAULT_INSPECTION.map((i) => i.id)).toEqual([
      'size',
      'battery',
      'no_mains',
      'no_coin_cells',
      'safe_edges',
      'own_work'
    ]);
  });
});

describe('practice slots (EV-15)', () => {
  it('spreads each team’s slots over the boards; an absent team’s slot passes on', () => {
    const s = { boards: 2, slot_minutes: 5, slots_per_team: 2 };
    const slots = practiceSlots(['A', 'B', 'C'], new Set(), s);
    expect(slots.map((x) => `${x.team}${x.board}@${x.start}`)).toEqual([
      'A1@0',
      'B2@0',
      'C1@5',
      'A2@5',
      'B1@10',
      'C2@10'
    ]);
    const without = practiceSlots(['A', 'B', 'C'], new Set(['B']), s);
    expect(without.map((x) => `${x.team}@${x.start}`)).toEqual(['A@0', 'C@0', 'A@5', 'C@5']);
  });
});

describe('pairs on boards (EV-16)', () => {
  const teams = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];
  const s = { boards: 2, per_board: 2, pairing: 'random_balanced' as const, rotate: true };
  it('pairs everyone, shares out playing alone and avoids repeat pairs', () => {
    const h = emptyHistory();
    const rounds = [1, 2, 3, 4, 5].map((r) => pairRound(teams, s, 3, r, h));
    for (const heats of rounds) {
      const seen = heats.flatMap((x) => [x.a, x.b]).filter((x) => x !== null);
      expect([...seen].sort()).toEqual(teams);
      expect(heats.filter((x) => x.b === null)).toHaveLength(1);
    }
    // Five rounds of seven teams: five different teams alone, and no pair twice (15 pairs).
    expect([...h.alone.values()]).toEqual([1, 1, 1, 1, 1]);
    expect(h.met.size).toBe(15);
  });
  it('is the same for the same seed, waves when there are more pairs than boards, and rotates', () => {
    expect(pairRound(teams, s, 3, 1, emptyHistory())).toEqual(
      pairRound(teams, s, 3, 1, emptyHistory())
    );
    const one = pairRound(
      ['A', 'B', 'C'],
      { ...s, per_board: 1, pairing: 'in_order' },
      1,
      2,
      emptyHistory()
    );
    expect(one).toEqual([
      { wave: 1, board: 2, a: 'A', b: null },
      { wave: 1, board: 1, a: 'B', b: null },
      { wave: 2, board: 2, a: 'C', b: null }
    ]);
    expect(
      parseSettings(boards, { boards: 4, per_board: 3, pairing: 'in_order', rotate: false }).ok
    ).toBe(false);
  });
});

describe('qualifying ranking (EV-21)', () => {
  const s = {
    rounds: 3,
    rank_by: 'best' as const,
    best_n: 2,
    tiebreak: ['highest_round' as const]
  };
  const row = (team: string, rounds: (number | null)[], penalties = 0) => ({
    team,
    rounds,
    penalties
  });
  it('ranks by best, sum, average or best n; absent rounds count as nothing', () => {
    const r = row('A', [10, null, 30]);
    expect(rankValue(r, s)).toBe(30);
    expect(rankValue(r, { ...s, rank_by: 'sum' })).toBe(40);
    expect(rankValue(r, { ...s, rank_by: 'average' })).toBe(13.33);
    expect(rankValue(row('A', [10, 20, 30]), { ...s, rank_by: 'best_n' })).toBe(50);
  });
  it('breaks ties in order, says which decided, and shares a place when nothing does', () => {
    const rows = [
      row('A', [30, 10, 0], 2),
      row('B', [30, 20, 0], 2),
      row('C', [30, 20, 0], 0),
      row('D', [30, 20, 0], 0),
      row('E', [40, null, null])
    ];
    const ranked = rankQualifying(rows, { ...s, tiebreak: ['total', 'fewest_penalties'] }, 1);
    expect(ranked.map((r) => [r.team, r.place, r.decidedBy])).toEqual([
      ['E', 1, null],
      ['C', 2, null],
      ['D', 2, null],
      ['B', 4, 'fewest_penalties'],
      ['A', 5, 'total']
    ]);
    const lot = rankQualifying(rows, { ...s, tiebreak: ['total', 'fewest_penalties', 'lot'] }, 1);
    expect(new Set(lot.map((r) => r.place)).size).toBe(5);
    expect(lot.find((r) => r.place === 3)?.decidedBy).toBe('lot');
  });
  it('checks its settings', () => {
    expect(
      parseSettings(qualifying, { rounds: 2, rank_by: 'best_n', best_n: 3, tiebreak: ['lot'] }).ok
    ).toBe(false);
    expect(qualifying.requires).toContain('mission_sheet');
  });
});

describe('knockout by score (EV-22)', () => {
  it('crosses the ranking: 1 v last, top seeds apart', () => {
    expect(crossedPairs(['1', '2', '3', '4', '5', '6', '7', '8'], 8)).toEqual([
      ['1', '8'],
      ['4', '5'],
      ['2', '7'],
      ['3', '6']
    ]);
  });
  it('replays a tie, then the better qualifying rank wins', () => {
    const a = { team: 'A', rank: 2 };
    const b = { team: 'B', rank: 5 };
    expect(heatWinner(a, b, [10, 20], null)).toEqual({ winner: 'B', by: 'score' });
    expect(heatWinner(a, b, [10, 10], null)).toBe('replay');
    expect(heatWinner(a, b, [10, 10], [5, 9])).toEqual({ winner: 'B', by: 'replay' });
    expect(heatWinner(a, b, [10, 10], [5, 5])).toEqual({ winner: 'A', by: 'rank' });
  });
  it('plays to a final and a third-place match', () => {
    const ranked = ['1', '2', '3', '4', '5', '6', '7', '8'];
    // The better-ranked team always scores more, except a tie replayed in one quarter-final.
    const k = playKnockout(ranked, { advance: 8, third_place: true }, (a, b, stage) =>
      stage === 'Quarter-final' && a === '4' ? [7, 7] : [100 - Number(a), 100 - Number(b)]
    );
    expect(k.heats.map((h) => h.stage)).toEqual([
      'Quarter-final',
      'Quarter-final',
      'Quarter-final',
      'Quarter-final',
      'Semi-final',
      'Semi-final',
      'Final',
      'Third place'
    ]);
    expect(k.heats[1]).toMatchObject({
      a: '4',
      b: '5',
      replay: [96, 95],
      winner: '4',
      by: 'replay'
    });
    expect(k.places).toEqual([
      { team: '1', place: 1 },
      { team: '2', place: 2 },
      { team: '3', place: 3 },
      { team: '4', place: 4 }
    ]);
    const shared = playKnockout(ranked.slice(0, 4), { advance: 4, third_place: false }, (a, b) => [
      -Number(a),
      -Number(b)
    ]);
    expect(shared.places.map((p) => p.place)).toEqual([1, 2, 3, 3]);
    expect(parseSettings(knockoutScore, { advance: 6, third_place: true }).ok).toBe(false);
  });
});

describe('badges (EV-13)', () => {
  it('has a plain form and no personal fields', () => {
    expect(fieldsOf(accreditation).map((f) => f.key)).toEqual(['roles', 'per_page', 'show_team']);
  });
});
