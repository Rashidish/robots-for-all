// Competitions CPT-1: the set-up form's checks and the arguments sent to the database.
import { describe, expect, it } from 'vitest';
import {
  challengeArgs,
  cleanInvite,
  emptyForm,
  formFrom,
  formProblems,
  type ListedCompetition,
  type MyCompetition,
  saveArgs,
  sortListed,
  spacedInvite
} from './forms';

const ORG = '11111111-1111-4111-8111-111111111111';
const CLASS = '22222222-2222-4222-8222-222222222222';
const good = () => ({
  ...emptyForm(`org:${ORG}`),
  name: 'Maze Cup',
  world: 'simple-maze',
  opens: '2027-03-01T08:00',
  closes: '2027-03-14T17:00'
});

describe('the set-up form (CP-1)', () => {
  it('a good form has no problems', () => {
    expect(formProblems(good(), false)).toEqual([]);
  });

  it('names each problem', () => {
    expect(formProblems({ ...good(), organiser: '' }, false)).toEqual(['comp_problem_organiser']);
    expect(formProblems({ ...good(), name: 'Hi' }, false)).toEqual(['comp_problem_name']);
    expect(formProblems({ ...good(), world: '' }, false)).toEqual(['comp_problem_world']);
    expect(formProblems({ ...good(), format: 'robot_timed', world: '' }, false)).toEqual([]);
    expect(formProblems({ ...good(), brackets: [] }, false)).toEqual(['comp_problem_brackets']);
    expect(
      formProblems({ ...good(), description: 'Pay 4111 1111 1111 1111 at the door' }, false)
    ).toEqual(['comp_problem_card_number']);
    expect(formProblems({ ...good(), closes: '2027-02-01T08:00' }, false)).toEqual([
      'comp_problem_dates'
    ]);
    expect(formProblems({ ...good(), closes: '2028-06-01T08:00' }, false)).toEqual([
      'comp_problem_long'
    ]);
    expect(formProblems({ ...good(), teamMin: 3, teamMax: 2 }, false)).toEqual([
      'comp_problem_team'
    ]);
  });

  it('a Try it round needs its challenge and target, not a world (TI-c2d2)', () => {
    const round = { ...good(), format: 'tryit_round' as const, world: '' };
    expect(formProblems(round, false)).toEqual(['comp_problem_challenge']);
    const chosen = { ...round, challenge: 'slow_and_strong', target: '3' };
    expect(formProblems(chosen, false)).toEqual([]);
    expect(formProblems({ ...chosen, attempts: 0 }, false)).toEqual(['comp_problem_attempts']);
    expect(saveArgs(chosen)).toMatchObject({ p_format: 'tryit_round', p_world: null });
    expect(challengeArgs('c1', chosen)).toEqual({
      p_id: 'c1',
      p_challenge: 'slow_and_strong',
      p_target: 3
    });
  });

  it('public and all-users need a verified school or club', () => {
    expect(formProblems({ ...good(), visibility: 'public' }, false)).toEqual([
      'comp_problem_verified'
    ]);
    expect(formProblems({ ...good(), visibility: 'public' }, true)).toEqual([]);
    expect(formProblems({ ...good(), entry: 'invited', visibility: 'organisation' }, true)).toEqual(
      ['comp_problem_invited']
    );
  });

  it('sends a school or a class as the organiser, and no world for real robots', () => {
    const a = saveArgs(good());
    expect(a).toMatchObject({
      p_org: ORG,
      p_class: null,
      p_world: 'simple-maze',
      p_name: 'Maze Cup'
    });
    expect(a['p_opens']).toBe(new Date('2027-03-01T08:00').toISOString());
    const b = saveArgs({ ...good(), organiser: `class:${CLASS}`, format: 'robot_showcase' });
    expect(b).toMatchObject({ p_org: null, p_class: CLASS, p_world: null });
  });

  it('a draft goes back into the form', () => {
    const mine: MyCompetition = {
      id: '33333333-3333-4333-8333-333333333333',
      organisation_id: ORG,
      class_id: CLASS,
      name: 'Class Cup',
      description: null,
      format: 'sim_challenge',
      world_id: 'simple-maze',
      brackets: ['4-6', 'bogus'],
      opens_at: new Date('2027-03-01T08:00').toISOString(),
      closes_at: new Date('2027-03-14T17:00').toISOString(),
      team_min: 1,
      team_max: 2,
      entry: 'own',
      visibility: 'entrants',
      invite_code: 'BCDFGHJK',
      status: 'draft',
      needs_check: false,
      hidden_reason: null
    };
    expect(formFrom(mine)).toMatchObject({
      organiser: `class:${CLASS}`,
      brackets: ['4-6'],
      opens: '2027-03-01T08:00',
      closes: '2027-03-14T17:00'
    });
  });
});

describe('invitation codes (CP-2)', () => {
  it('reads a typed code', () => {
    expect(cleanInvite(' bcdf ghjk ')).toBe('BCDFGHJK');
    expect(cleanInvite('BCDF')).toBeNull();
    expect(cleanInvite('AEIOU123')).toBeNull();
    expect(spacedInvite('BCDFGHJK')).toBe('BCDF GHJK');
  });
});

describe('the list', () => {
  const c = (name: string, state: ListedCompetition['state'], closes: string) =>
    ({ name, state, closes_at: closes }) as ListedCompetition;
  it('open and upcoming first, soonest closing first; then closed, newest first', () => {
    const out = sortListed([
      c('old', 'closed', '2026-01-01'),
      c('later', 'upcoming', '2027-05-01'),
      c('now', 'open', '2027-04-01'),
      c('newer closed', 'closed', '2026-06-01')
    ]).map((x) => x.name);
    expect(out).toEqual(['now', 'later', 'newer closed', 'old']);
  });
});
