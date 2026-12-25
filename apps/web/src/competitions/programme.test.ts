import { describe, expect, it } from 'vitest';
import {
  byDay,
  clock,
  emptySessionForm,
  emptySlotsForm,
  formFromSession,
  nowAndNext,
  seatsLeft,
  sessionPayload,
  sessionProblems,
  slotCount,
  slotsPayload,
  slotsProblems,
  speakerList,
  streamOk,
  ticketChoices,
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

describe('booking seats (EV-k2b)', () => {
  const mine = {
    passes: [
      { pass: 'p1', ticket: 'Spectator' },
      { pass: 'p2', ticket: 'Spectator' }
    ],
    bookings: [{ session: 's1', pass: 'p1' }]
  };
  const before = Date.parse('2027-03-06T05:00:00Z');

  it('counts seats left and offers each ticket a seat while one is free', () => {
    expect(seatsLeft(session({ capacity: null }))).toBeNull();
    expect(seatsLeft(session({ capacity: 2, booked: 1 }))).toBe(1);
    expect(ticketChoices(session({ capacity: 2, booked: 1 }), mine, before)).toEqual([
      { pass: 'p1', label: 'Spectator 1', booked: true, can: true },
      { pass: 'p2', label: 'Spectator 2', booked: false, can: true }
    ]);
    // Full: the booked ticket can still give up its seat; the other can't book.
    expect(
      ticketChoices(session({ capacity: 1, booked: 1 }), mine, before).map((c) => c.can)
    ).toEqual([true, false]);
    // No seats to book, or the session is over: nothing to offer.
    expect(ticketChoices(session({ capacity: null }), mine, before)).toEqual([]);
    expect(
      ticketChoices(session({ capacity: 5 }), mine, Date.parse('2027-03-06T07:00:00Z'))
    ).toEqual([]);
    expect(
      ticketChoices(
        session({ capacity: 5 }),
        { passes: [mine.passes[0] ?? { pass: '', ticket: '' }], bookings: [] },
        before
      )[0]?.label
    ).toBe('Spectator');
  });

  it("edits a session with its own seats, not its room's", () => {
    expect(formFromSession(session({ capacity: 120, own_capacity: null })).capacity).toBe('');
    expect(formFromSession(session({ capacity: 20, own_capacity: 20 })).capacity).toBe('20');
  });
});

describe('Now and next (EV-k2b)', () => {
  const at = (h: number, m = 0) =>
    `2027-03-06T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00Z`;
  const list = [
    { id: 'a', title: 'Opening', room: 'Hall', starts_at: at(8), ends_at: at(9) },
    { id: 'b', title: 'Clinic', room: null, starts_at: at(8, 30), ends_at: at(9, 30) },
    { id: 'c', title: 'Talk', room: 'Lab', starts_at: at(10), ends_at: at(11) },
    { id: 'd', title: 'Lab', room: 'Lab 2', starts_at: at(10), ends_at: at(11) },
    { id: 'e', title: 'Closing', room: 'Hall', starts_at: at(12), ends_at: at(13) }
  ];
  it('shows what is on and everything starting next', () => {
    const v = nowAndNext(list, Date.parse(at(8, 45)));
    expect(v.now.map((s) => s.id)).toEqual(['a', 'b']);
    expect(v.next.map((s) => s.id)).toEqual(['c', 'd']);
    expect(nowAndNext(list, Date.parse(at(13, 30)))).toEqual({ now: [], next: [] });
  });
});

describe('slots in one go (EV-93)', () => {
  const form = () => ({ ...emptySlotsForm('Interview', 'Public viewing', '2027-03-06') });
  it('starts with 10-minute slots and a public viewing', () => {
    const f = form();
    expect(f.minutes).toBe('10');
    expect(f.viewing).toBe(true);
    expect(slotCount(f)).toBe(24);
    expect(slotsProblems(f)).toEqual([]);
  });
  it('counts slots with a gap as the database does', () => {
    expect(slotCount({ ...form(), from: '08:00', to: '09:00', gap: '5' })).toBe(4);
    expect(slotCount({ ...form(), from: '08:00', to: '09:05' })).toBe(6);
    expect(slotCount({ ...form(), from: '08:00', to: '08:05' })).toBe(0);
  });
  it('names what is wrong', () => {
    expect(slotsProblems({ ...form(), minutes: '3' })).toContain('comp_prog_slots_problem_minutes');
    expect(slotsProblems({ ...form(), to: '08:05' })).toContain('comp_prog_slots_problem_none');
    expect(slotsProblems({ ...form(), from: '00:00', to: '23:00' })).toContain(
      'comp_prog_slots_problem_many'
    );
    expect(slotsProblems({ ...form(), viewTo: '12:00' })).toContain('comp_prog_problem_order');
    expect(slotsProblems({ ...form(), viewing: false, viewTitle: '' })).toEqual([]);
  });
  it('sends South African times and leaves the viewing out when not ticked', () => {
    const p = slotsPayload({ ...form(), room: 'r1' });
    expect(p.from).toBe('2027-03-06T08:00:00+02:00');
    expect(p.capacity).toBe(1);
    expect(p.viewing?.starts_at).toBe('2027-03-06T13:00:00+02:00');
    expect(slotsPayload({ ...form(), viewing: false }).viewing).toBeNull();
  });
});
