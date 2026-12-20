import { describe, expect, it } from 'vitest';
import {
  byDay,
  clock,
  emptySessionForm,
  formFromSession,
  sessionPayload,
  sessionProblems,
  speakerList,
  streamOk,
  type Session
} from './programme';

const session = (over: Partial<Session>): Session => ({
  id: 's1',
  title: 'Opening',
  about: null,
  starts_at: '2027-03-06T06:00:00Z',
  ends_at: '2027-03-06T06:30:00Z',
  room_id: null,
  room: null,
  capacity: null,
  speakers: [],
  ...over
});

describe('the programme on the phone (EV-58)', () => {
  it('groups sessions by South African day and shows South African times', () => {
    const days = byDay([
      session({ id: 'a', starts_at: '2027-03-06T06:00:00Z' }),
      session({ id: 'b', starts_at: '2027-03-06T21:30:00Z' }),
      session({ id: 'c', starts_at: '2027-03-07T07:00:00Z' })
    ]);
    // 21:30 UTC is 23:30 in South Africa: still the 6th.
    expect(days.map((d) => [d.day, d.sessions.map((s) => s.id)])).toEqual([
      ['2027-03-06', ['a', 'b']],
      ['2027-03-07', ['c']]
    ]);
    expect(clock('2027-03-06T06:00:00Z')).toBe('08:00');
  });

  it('checks the form and sends South African times', () => {
    const f = {
      ...emptySessionForm('2027-03-06'),
      title: 'Robot clinic',
      starts: '09:00',
      ends: '10:00',
      speakers: 'Ms Dlamini, , Team Rhino Rangers'
    };
    expect(sessionProblems(f)).toEqual([]);
    expect(sessionPayload(f)).toMatchObject({
      starts_at: '2027-03-06T09:00:00+02:00',
      ends_at: '2027-03-06T10:00:00+02:00',
      room: null,
      capacity: null,
      speakers: ['Ms Dlamini', 'Team Rhino Rangers']
    });
    expect(sessionProblems({ ...f, ends: '08:00' })).toEqual(['comp_prog_problem_order']);
    expect(sessionProblems({ ...f, title: 'x', starts: '9am' })).toEqual([
      'comp_prog_problem_title',
      'comp_prog_problem_time'
    ]);
    expect(sessionProblems({ ...f, speakers: 'Aa, Bb, Cc, Dd, Ee, Ff, Gg' })).toEqual([
      'comp_prog_problem_speakers'
    ]);
    expect(sessionProblems({ ...f, capacity: '0' })).toEqual(['comp_prog_problem_capacity']);
    expect(speakerList(' A b ,')).toEqual(['A b']);
  });

  it('round-trips a saved session through the form', () => {
    const s = session({ room_id: 'r1', capacity: 20, speakers: ['Ms Dlamini'] });
    const f = formFromSession(s);
    expect(f).toMatchObject({ day: '2027-03-06', starts: '08:00', ends: '08:30', room: 'r1' });
    expect(sessionPayload(f).starts_at).toBe('2027-03-06T08:00:00+02:00');
    expect(new Date(sessionPayload(f).starts_at).toISOString()).toBe('2027-03-06T06:00:00.000Z');
  });

  it('takes only https stream addresses', () => {
    expect(streamOk('https://stream.example.org/live')).toBe(true);
    expect(streamOk('')).toBe(true);
    expect(streamOk('http://stream.example.org')).toBe(false);
    expect(streamOk('javascript:alert(1)')).toBe(false);
  });
});
