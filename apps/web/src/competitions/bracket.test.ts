import { describe, expect, it } from 'vitest';
import {
  type Bracket,
  champion,
  groupTables,
  keepResult,
  knockoutRounds,
  type Match,
  type MatchResult,
  readyMatches,
  resultProblem,
  roundKey,
  scoreLine,
  winnerOf,
  sendResults,
  waitingResults
} from './bracket';

const match = (o: Partial<Match>): Match => ({
  id: 'm',
  stage: 'knockout',
  group: null,
  round: 1,
  position: 1,
  a: 'Ant',
  b: 'Bee',
  has_a: true,
  has_b: true,
  score_a: null,
  score_b: null,
  penalties_a: 0,
  penalties_b: 0,
  result: null,
  dq: null,
  ...o
});
const bracket: Bracket = {
  groups: 0,
  third_place: true,
  tiebreak: ['points'],
  tables: [
    {
      group: 2,
      team: 'Cat',
      played: 1,
      won: 1,
      drawn: 0,
      lost: 0,
      scored: 1,
      conceded: 0,
      points: 3,
      place: 1
    },
    {
      group: 1,
      team: 'Bee',
      played: 1,
      won: 0,
      drawn: 0,
      lost: 1,
      scored: 0,
      conceded: 1,
      points: 0,
      place: 2
    },
    {
      group: 1,
      team: 'Ant',
      played: 1,
      won: 1,
      drawn: 0,
      lost: 0,
      scored: 1,
      conceded: 0,
      points: 3,
      place: 1
    }
  ],
  matches: [
    match({ id: 'f', round: 2 }),
    match({ id: 's2', position: 2, result: 'bye', b: null, has_b: false }),
    match({ id: 's1', score_a: 2, score_b: 1, result: 'a' }),
    match({ id: 't', stage: 'third', round: 2, has_a: false, a: null })
  ]
};
const result = (o: Partial<MatchResult> = {}): MatchResult => ({
  match: 'f',
  competition: 'c',
  score_a: 1,
  score_b: 0,
  penalties_a: 0,
  penalties_b: 0,
  result: 'a',
  dq: null,
  dq_reason: null,
  scored_at: '2026-12-05T08:00:00Z',
  ...o
});

describe('match play helpers (CPT-4c)', () => {
  it('orders group tables and knockout rounds, and names rounds from the end', () => {
    expect(groupTables(bracket).map((g) => [g.group, g.rows.map((r) => r.team)])).toEqual([
      [1, ['Ant', 'Bee']],
      [2, ['Cat']]
    ]);
    expect(knockoutRounds(bracket).map((r) => r.matches.map((m) => m.id))).toEqual([
      ['s1', 's2'],
      ['f']
    ]);
    expect(roundKey(3, 3).key).toBe('comp_match_final');
    expect(roundKey(2, 3).key).toBe('comp_match_semi');
    expect(roundKey(1, 4)).toEqual({ key: 'comp_match_round', n: 1 });
  });

  it('lists matches a referee can score and writes score lines', () => {
    expect(readyMatches(bracket).map((m) => m.id)).toEqual(['f', 's1']);
    expect(scoreLine(match({ score_a: 0, score_b: 0, result: 'b', dq: 'a' }))).toBe('0 DQ – 0');
    expect(scoreLine(match({}))).toBe('–');
  });

  it('checks a result: knockouts need a winner, a disqualified team loses with a reason', () => {
    expect(resultProblem(result({ result: 'draw' }), 'knockout')).toBe('comp_match_need_winner');
    expect(resultProblem(result({ result: 'draw' }), 'group')).toBeNull();
    expect(resultProblem(result({ dq: 'a' }), 'group')).toBe('comp_match_dq_loses');
    expect(resultProblem(result({ result: 'b', dq: 'a', dq_reason: '' }), 'group')).toBe(
      'comp_match_dq_reason'
    );
  });

  it('keeps results on the phone and sends them one by one; a refused one keeps its reason', async () => {
    const data = new Map<string, string>();
    const store = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v)
    };
    keepResult(store, result({ match: 'x' }));
    keepResult(store, result({ match: 'y' }));
    keepResult(store, result({ match: 'x', score_a: 5 }));
    expect(waitingResults(store).map((r) => [r.match, r.score_a])).toEqual([
      ['y', 1],
      ['x', 5]
    ]);
    const sent: string[] = [];
    const n = await sendResults(
      store,
      async (r) => {
        if (r.match === 'y') throw new Error('the next match already has a result');
        sent.push(r.match);
      },
      (err) => (err instanceof Error ? err.message : null)
    );
    expect(n).toBe(1);
    expect(sent).toEqual(['x']);
    expect(waitingResults(store)).toEqual([
      expect.objectContaining({ match: 'y', problem: 'the next match already has a result' })
    ]);
  });
});

describe('the champion on the big screen', () => {
  const m = (
    round: number,
    position: number,
    a: string,
    b: string,
    result: Match['result']
  ): Match => ({
    id: `${round}-${position}`,
    stage: 'knockout',
    group: null,
    round,
    position,
    a,
    b,
    has_a: true,
    has_b: true,
    score_a: null,
    score_b: null,
    penalties_a: 0,
    penalties_b: 0,
    result,
    dq: null
  });
  it('is the final winner once the final is played', () => {
    const semis = [m(1, 1, 'Bolts', 'Nuts', 'a'), m(1, 2, 'Gears', 'Cogs', 'b')];
    expect(champion({ matches: [...semis, m(2, 1, 'Bolts', 'Cogs', null)] } as Bracket)).toBeNull();
    expect(champion({ matches: [...semis, m(2, 1, 'Bolts', 'Cogs', 'b')] } as Bracket)).toBe(
      'Cogs'
    );
    expect(winnerOf(m(1, 1, 'Bolts', 'Nuts', 'a'))).toBe('Bolts');
    expect(winnerOf(m(1, 1, 'Bolts', 'Nuts', 'draw'))).toBeNull();
  });
});
