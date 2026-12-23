import { describe, expect, it } from 'vitest';
import {
  bandForm,
  bandsPayload,
  byBand,
  maxMark,
  mayVoteFor,
  moderationPayload,
  peoplesChoice,
  projectRubric,
  ranked,
  scoreForm,
  scorePayload,
  type Stand,
  weightPayload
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
  band: null,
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

describe('medal bands on the exhibition (EV-87)', () => {
  it("starts the form from the defaults, or from the event's bands", () => {
    expect(bandForm([])).toEqual([
      { kind: 'gold', on: true, min: '80' },
      { kind: 'silver', on: true, min: '70' },
      { kind: 'bronze', on: true, min: '60' },
      { kind: 'commended', on: true, min: '50' }
    ]);
    expect(bandForm([{ kind: 'gold', min: 85 }]).map((r) => [r.kind, r.on, r.min])).toEqual([
      ['gold', true, '85'],
      ['silver', false, '70'],
      ['bronze', false, '60'],
      ['commended', false, '50']
    ]);
  });

  it('saves the bands switched on, each lower than the one before', () => {
    const form = bandForm([]);
    expect(bandsPayload(form)).toHaveLength(4);
    expect(bandsPayload(form.map((r) => ({ ...r, on: r.kind === 'gold' })))).toEqual([
      { kind: 'gold', min: 80 }
    ]);
    expect(bandsPayload(form.map((r) => (r.kind === 'silver' ? { ...r, min: '85' } : r)))).toBe(
      null
    );
    expect(bandsPayload(form.map((r) => (r.kind === 'gold' ? { ...r, min: '101' } : r)))).toBe(
      null
    );
    expect(bandsPayload(form.map((r) => ({ ...r, on: false })))).toEqual([]);
  });

  it('groups stands by band, highest first', () => {
    const bands = [
      { kind: 'gold' as const, min: 80 },
      { kind: 'silver' as const, min: 70 },
      { kind: 'bronze' as const, min: 60 }
    ];
    const groups = byBand(
      [
        stand({ id: 'a', name: 'Wind', band: 'silver' }),
        stand({ id: 'b', name: 'Solar', band: 'gold' }),
        stand({ id: 'c', name: 'Arm', band: 'silver' }),
        stand({ id: 'd', name: 'Late', band: null })
      ],
      bands
    );
    expect(groups.map((g) => [g.kind, g.stands.map((s) => s.name)])).toEqual([
      ['gold', ['Solar']],
      ['silver', ['Arm', 'Wind']]
    ]);
  });
});

describe('the project judging rubric (EV-88)', () => {
  it('ranks by the final mark once there is one', () => {
    const r = ranked([
      stand({ id: 'a', name: 'Kite', mark: 9, judges: 1, percent: 60 }),
      stand({ id: 'b', name: 'Filter', mark: 7, judges: 1, percent: 85 }),
      stand({ id: 'c', name: 'Moderated only', mark: 0, judges: 0, percent: 60 }),
      stand({ id: 'd', name: 'Not judged', mark: 0, judges: 0, percent: null })
    ]);
    expect(r.map((x) => [x.stand.name, x.place])).toEqual([
      ['Filter', 1],
      ['Kite', 2],
      ['Moderated only', 2]
    ]);
  });

  it('puts the reviewed rubric in the page’s language', () => {
    const rubric = projectRubric((k) => `[${k}]`);
    expect(rubric).toHaveLength(6);
    expect(rubric[0]).toEqual({
      name: '[comp_exh_rubric_c_introduction]',
      max_points: 10,
      weight: 10
    });
    expect(rubric.reduce((s, c) => s + c.weight, 0)).toBe(100);
  });

  it('checks weights and moderated marks as the database does', () => {
    expect(weightPayload('')).toBeNull();
    expect(weightPayload('20')).toBe(20);
    expect(weightPayload(0)).toBeUndefined();
    expect(weightPayload('101')).toBeUndefined();
    expect(weightPayload('2.5')).toBeUndefined();
    expect(moderationPayload('')).toBeNull();
    expect(moderationPayload('85')).toBe(85);
    expect(moderationPayload('72,5')).toBe(72.5);
    expect(moderationPayload('72.25')).toBeUndefined();
    expect(moderationPayload('101')).toBeUndefined();
    expect(moderationPayload('-1')).toBeUndefined();
  });
});
