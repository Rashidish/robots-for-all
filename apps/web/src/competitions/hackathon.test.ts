import { describe, expect, it } from 'vitest';
import {
  emptySlotForm,
  type HackLearner,
  hackPayload,
  hackProblems,
  slotPayload,
  slotProblems,
  slotsByDay,
  slotTimes,
  strengthCounts,
  suggestTeams
} from './hackathon';

const kid = (nickname: string, strength: HackLearner['strength'], team: string | null = null) => ({
  id: nickname,
  nickname,
  strength,
  team
});

describe('the hackathon block (EV-k3e)', () => {
  it('suggests teams that mix strengths, leaving out learners already in a team', () => {
    const teams = suggestTeams(
      [
        kid('Ann', 'code'),
        kid('Ben', 'code'),
        kid('Cas', 'build'),
        kid('Dee', 'build'),
        kid('Eli', 'present'),
        kid('Fai', null),
        kid('Gus', 'design', 'Bolts')
      ],
      2,
      3
    );
    expect(teams.map((t) => t.map((l) => l.nickname))).toEqual([
      ['Cas', 'Ann', 'Eli'],
      ['Dee', 'Ben', 'Fai']
    ]);
    expect(teams[0] ? strengthCounts(teams[0]) : []).toEqual([1, 1, 0, 1]);
  });

  it('makes fewer teams rather than one below the minimum, and none with too few learners', () => {
    const five = ['A', 'B', 'C', 'D', 'E'].map((n) => kid(n, null));
    expect(suggestTeams(five, 3, 4).map((t) => t.length)).toEqual([4]);
    expect(suggestTeams(five.slice(0, 2), 3, 4)).toEqual([]);
    expect(suggestTeams(five, 1, 2).map((t) => t.length)).toEqual([2, 2, 1]);
  });

  it('checks the brief form and sends the window in South African time', () => {
    const event = {
      event_opens_at: '2027-03-01T00:00:00+02:00',
      event_closes_at: '2027-03-10T00:00:00+02:00'
    };
    const blank = { brief: 'Help a clinic.', day_from: '', from: '', day_until: '', until: '' };
    expect(hackProblems(blank, event)).toEqual([]);
    expect(hackPayload('c1', blank)).toEqual({
      p_comp: 'c1',
      p_brief: 'Help a clinic.',
      p_opens: null,
      p_closes: null
    });
    const set = {
      ...blank,
      day_from: '2027-03-02',
      from: '09:00',
      day_until: '2027-03-03',
      until: '12:00'
    };
    expect(hackProblems(set, event)).toEqual([]);
    expect(hackPayload('c1', set).p_opens).toBe('2027-03-02T09:00:00+02:00');
    expect(hackProblems({ ...set, day_until: '2027-03-01' }, event)).toEqual([
      'comp_prog_problem_order'
    ]);
    expect(hackProblems({ ...set, day_until: '2027-03-12' }, event)).toEqual([
      'comp_hack_problem_dates'
    ]);
    expect(hackProblems({ ...set, from: '9' }, event)).toEqual(['comp_prog_problem_time']);
    expect(hackProblems({ ...blank, brief: 'x'.repeat(1001) }, event)).toEqual([
      'comp_hack_problem_brief'
    ]);
  });
});

describe('demo slots (EV-k3f)', () => {
  it('checks the slot form and sends the first time in South African time', () => {
    const f = { ...emptySlotForm(), day: '2027-03-03', first: '13:00', place: 'Main hall' };
    expect(slotProblems(f)).toEqual([]);
    expect(slotPayload('c1', f)).toEqual({
      p_comp: 'c1',
      p_first: '2027-03-03T13:00:00+02:00',
      p_minutes: 10,
      p_gap: 5,
      p_count: 6,
      p_place: 'Main hall'
    });
    expect(slotProblems({ ...f, minutes: '1', gap: '61', count: '0' })).toEqual([
      'comp_hack_problem_minutes',
      'comp_hack_problem_gap',
      'comp_hack_problem_count'
    ]);
    expect(slotProblems(emptySlotForm())).toEqual(['comp_prog_problem_time']);
  });

  it('shows slot times and groups slots by day', () => {
    const slot = (starts_at: string) => ({
      id: starts_at,
      starts_at,
      minutes: 10,
      place: null,
      team: null,
      mine: false,
      team_id: null
    });
    const a = slot('2027-03-03T11:00:00Z');
    expect(slotTimes(a)).toBe('13:00–13:10');
    const days = slotsByDay([a, slot('2027-03-03T11:15:00Z'), slot('2027-03-04T07:00:00Z')]);
    expect(days.map((d) => [d.day, d.slots.length])).toEqual([
      ['2027-03-03', 2],
      ['2027-03-04', 1]
    ]);
  });
});
