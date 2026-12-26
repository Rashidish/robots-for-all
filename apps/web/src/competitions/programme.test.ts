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
  type SlotsForm,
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
    expect(sessionProblems({ ...f, about: 'Pay 4111111111111111' })).toEqual([
      'comp_problem_card_number'
    ]);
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

describe('slots in one go (EV-93, EV-SF-g2b)', () => {
  const form = (over: Partial<SlotsForm> = {}): SlotsForm => ({
    ...emptySlotsForm('Interview', 'Public viewing', '2027-03-06'),
    starts: '09:00',
    ends: '10:00',
    viewingStarts: '12:00',
    viewingEnds: '14:00',
    ...over
  });

  it('opens with 10-minute slots of one seat and the viewing', () => {
    const f = emptySlotsForm('Interview', 'Public viewing');
    expect([f.minutes, f.seats, f.gap, f.viewing]).toEqual(['10', '1', '0', true]);
  });

  it('counts the slots as the database does', () => {
    expect(slotCount(form())).toBe(6);
    expect(slotCount(form({ ends: '09:55' }))).toBe(5);
    expect(slotCount(form({ minutes: '15', gap: '5' }))).toBe(3);
    expect(slotCount(form({ ends: '09:05' }))).toBe(0);
    expect(slotCount(form({ starts: '' }))).toBe(0);
  });

  it('checks the form on the phone first', () => {
    expect(slotsProblems(form())).toEqual([]);
    expect(slotsProblems(form({ title: 'X' }))).toContain('comp_prog_slots_problem_title');
    expect(slotsProblems(form({ minutes: '3' }))).toContain('comp_prog_slots_problem_minutes');
    expect(slotsProblems(form({ gap: '40' }))).toContain('comp_prog_slots_problem_gap');
    expect(slotsProblems(form({ ends: '09:05' }))).toEqual(['comp_prog_slots_problem_none']);
    expect(slotsProblems(form({ ends: '08:00' }))).toEqual(['comp_prog_problem_order']);
    expect(slotsProblems(form({ starts: '07:00', ends: '18:00', minutes: '5' }))).toEqual([
      'comp_prog_slots_problem_many'
    ]);
    expect(slotsProblems(form({ viewingEnds: '' }))).toEqual(['comp_prog_slots_problem_viewing']);
    expect(slotsProblems(form({ viewing: false, viewingEnds: '' }))).toEqual([]);
  });

  it('sends the times in South Africa and the viewing on the same day', () => {
    expect(slotsPayload(form({ seats: '', room: 'r1' }))).toEqual({
      title: 'Interview',
      starts_at: '2027-03-06T09:00:00+02:00',
      ends_at: '2027-03-06T10:00:00+02:00',
      minutes: 10,
      gap: 0,
      seats: null,
      room: 'r1',
      viewing: {
        title: 'Public viewing',
        starts_at: '2027-03-06T12:00:00+02:00',
        ends_at: '2027-03-06T14:00:00+02:00',
        room: null
      }
    });
    expect(slotsPayload(form({ viewing: false })).viewing).toBeNull();
  });
});
