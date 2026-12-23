import { describe, expect, it } from 'vitest';
import {
  bandIndex,
  bandLabel,
  bandRows,
  bandsPayload,
  byBand,
  DEFAULT_MEDAL_BANDS,
  maxMark,
  mayVoteFor,
  peoplesChoice,
  ranked,
  scoreForm,
  scorePayload,
  type Stand
} from './exhibition';

const criteria = [
  { id: 'c1', name: 'The idea', max_points: 10 },
  { id: 'c2', name: 'How well it is built', max_points: 5 }
];
const stand = (over: Partial<Stand>): Stand => ({
  id: 's',
  name: 'Stand',
  place: null,
  about: null,
  team_id: null,
  team: null,
  mark: null,
  judges: null,
  votes: null,
  my_scores: null,
  ...over
});

describe('the exhibition (EV-k3a)', () => {
  it('checks a judge’s scores against each criterion', () => {
    expect(maxMark(criteria)).toBe(15);
    expect(scoreForm(stand({ my_scores: { c1: 8 } }), criteria)).toEqual({ c1: '8', c2: '' });
    expect(scorePayload({ c1: '8', c2: '' }, criteria)).toEqual({ c1: 8 });
    expect(scorePayload({ c1: '8', c2: '6' }, criteria)).toBeNull();
    expect(scorePayload({ c1: '2.5' }, criteria)).toBeNull();
    expect(scorePayload({ c1: '-1' }, criteria)).toBeNull();
    expect(scorePayload({ c1: 8, c2: null }, criteria)).toEqual({ c1: 8 });
  });

  it('ranks stands by mark, sharing places on a tie, and finds the people’s choice', () => {
    const list = [
      stand({ id: 'a', name: 'Arm', mark: 9, judges: 2, votes: 3 }),
      stand({ id: 'b', name: 'Buggy', mark: 11.5, judges: 2, votes: 5 }),
      stand({ id: 'c', name: 'Car', mark: 9, judges: 1, votes: 5 }),
      stand({ id: 'd', name: 'Drone', mark: 0, judges: 0, votes: 0 })
    ];
    expect(ranked(list).map((r) => [r.stand.id, r.place])).toEqual([
      ['b', 1],
      ['a', 2],
      ['c', 2]
    ]);
    expect(peoplesChoice(list).map((s) => s.id)).toEqual(['b', 'c']);
    expect(peoplesChoice([stand({ votes: 0 })])).toEqual([]);
  });

  it('never lets a team vote for its own stand', () => {
    const teamPass = { pass: 'p', label: 'Rhino Rangers', team_id: 't1', stand: null };
    expect(mayVoteFor(teamPass, stand({ team_id: 't1' }))).toBe(false);
    expect(mayVoteFor(teamPass, stand({ team_id: 't2' }))).toBe(true);
    expect(mayVoteFor({ ...teamPass, team_id: null }, stand({ team_id: 't1' }))).toBe(true);
  });
});

describe('medal bands (EV-SF-a)', () => {
  const gold = { kind: 'gold' as const, name: null, min: 80 };
  const merit = { kind: 'own' as const, name: 'Merit', min: 40 };
  const bands = [gold, merit];
  const t = (k: string) => ({ comp_medal_gold: 'Gold' })[k] ?? k;

  it('names bands and finds the band a percentage falls in', () => {
    expect(bandLabel(t, gold)).toBe('Gold');
    expect(bandLabel(t, merit)).toBe('Merit');
    expect(bandIndex(bands, 85)).toBe(0);
    expect(bandIndex(bands, 80)).toBe(0);
    expect(bandIndex(bands, 79.9)).toBe(1);
    expect(bandIndex(bands, 39)).toBeNull();
    expect(bandIndex(bands, null)).toBeNull();
    expect(bandIndex(DEFAULT_MEDAL_BANDS, 65)).toBe(2);
  });

  it('checks the organiser’s bands as the database does', () => {
    expect(bandsPayload(bandRows(DEFAULT_MEDAL_BANDS))).toEqual(DEFAULT_MEDAL_BANDS);
    expect(bandsPayload([])).toEqual({ error: 'comp_medal_bad_count' });
    expect(
      bandsPayload([
        { kind: 'gold', name: '', min: '60' },
        { kind: 'silver', name: '', min: '70' }
      ])
    ).toEqual({ error: 'comp_medal_bad_order' });
    expect(
      bandsPayload([
        { kind: 'gold', name: '', min: 80 },
        { kind: 'gold', name: '', min: 70 }
      ])
    ).toEqual({ error: 'comp_medal_bad_kind' });
    expect(bandsPayload([{ kind: 'own', name: ' A ', min: 50 }])).toEqual({
      error: 'comp_medal_bad_name'
    });
    expect(bandsPayload([{ kind: 'gold', name: '', min: '80.5' }])).toEqual({
      error: 'comp_medal_bad_min'
    });
    expect(bandsPayload([{ kind: 'gold', name: '', min: '' }])).toEqual({
      error: 'comp_medal_bad_min'
    });
    expect(
      bandsPayload([
        { kind: 'gold', name: 'ignored', min: 85 },
        { kind: 'own', name: ' Merit ', min: '40' }
      ])
    ).toEqual([
      { kind: 'gold', name: null, min: 85 },
      { kind: 'own', name: 'Merit', min: 40 }
    ]);
  });

  it('groups judged stands by band, the unbanded last', () => {
    const list = [
      stand({ id: 'a', name: 'Arm', judges: 1, band: 1 }),
      stand({ id: 'b', name: 'Buggy', judges: 2, band: 0 }),
      stand({ id: 'c', name: 'Car', judges: 1, band: null }),
      stand({ id: 'd', name: 'Drone', judges: 0, band: null })
    ];
    expect(
      byBand(list, bands).map((g) => [g.band?.min ?? null, g.stands.map((s) => s.id)])
    ).toEqual([
      [80, ['b']],
      [40, ['a']],
      [null, ['c']]
    ]);
  });
});
