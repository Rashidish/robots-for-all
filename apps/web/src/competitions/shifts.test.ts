import { describe, expect, it } from 'vitest';
import {
  cannotTake,
  emptyShiftForm,
  formFromShift,
  freeStaff,
  mayGiveUp,
  placesLeft,
  type Shift,
  shiftPayload,
  shiftProblems,
  shiftsByDay,
  shiftTimes
} from './shifts';

const shift = (id: string, from: string, to: string, extra: Partial<Shift> = {}): Shift => ({
  id,
  name: id,
  place: null,
  starts_at: from,
  ends_at: to,
  needed: 2,
  taken: 0,
  mine: false,
  people: null,
  ...extra
});
const desk = shift('desk', '2027-03-06T06:00:00Z', '2027-03-06T08:00:00Z', {
  mine: true,
  taken: 1
});
const door = shift('door', '2027-03-06T07:00:00Z', '2027-03-06T09:00:00Z');
const lunch = shift('lunch', '2027-03-06T10:00:00Z', '2027-03-06T11:00:00Z', { taken: 2 });
const sunday = shift('pack', '2027-03-07T08:00:00Z', '2027-03-07T09:00:00Z');
const before = Date.parse('2027-03-01T00:00:00Z');

describe('volunteer shifts (EV-k3b)', () => {
  it('groups by day in South Africa and shows times there', () => {
    expect(shiftsByDay([desk, door, sunday]).map((d) => [d.day, d.shifts.length])).toEqual([
      ['2027-03-06', 2],
      ['2027-03-07', 1]
    ]);
    expect(shiftTimes(desk)).toBe('08:00–10:00');
    expect(placesLeft(desk)).toBe(1);
  });

  it('says why a shift cannot be taken: over, full, or clashing with your own', () => {
    const all = [desk, door, lunch, sunday];
    expect(cannotTake(desk, all, before)).toBeNull();
    expect(cannotTake(door, all, before)).toBe('comp_shift_clash');
    expect(cannotTake(lunch, all, before)).toBe('comp_shift_full');
    expect(cannotTake(sunday, all, before)).toBeNull();
    expect(cannotTake(sunday, all, Date.parse('2027-03-08T00:00:00Z'))).toBe('comp_shift_over');
    expect(mayGiveUp(desk, before)).toBe(true);
    expect(mayGiveUp(desk, Date.parse('2027-03-06T07:00:00Z'))).toBe(false);
    expect(mayGiveUp(door, before)).toBe(false);
  });

  it('offers the organiser only staff who are free then', () => {
    const anna = { user: 'a', name: 'Anna' };
    const ben = { user: 'b', name: 'Ben' };
    const cara = { user: 'c', name: 'Cara' };
    const all = [
      { ...desk, people: [anna] },
      { ...door, people: [ben] },
      { ...lunch, people: [] }
    ];
    expect(freeStaff(all[1] as Shift, all, [anna, ben, cara]).map((p) => p.name)).toEqual(['Cara']);
    expect(freeStaff(all[2] as Shift, all, [anna, ben, cara]).length).toBe(3);
  });

  it('checks the form and builds the payload in South Africa time', () => {
    const f = {
      ...emptyShiftForm('2027-03-06'),
      name: 'Help desk',
      starts: '08:00',
      ends: '10:00'
    };
    expect(shiftProblems(f)).toEqual([]);
    expect(shiftPayload(f)).toEqual({
      name: 'Help desk',
      place: '',
      starts_at: '2027-03-06T08:00:00+02:00',
      ends_at: '2027-03-06T10:00:00+02:00',
      needed: 1
    });
    expect(shiftProblems({ ...f, name: 'x', ends: '07:00', needed: '0' })).toEqual([
      'comp_shift_problem_name',
      'comp_prog_problem_order',
      'comp_shift_problem_needed'
    ]);
    expect(formFromShift(desk)).toMatchObject({ day: '2027-03-06', starts: '08:00', needed: '2' });
  });
});
