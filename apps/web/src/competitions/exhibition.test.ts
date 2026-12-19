import { describe, expect, it } from 'vitest';
import {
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
