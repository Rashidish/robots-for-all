import { describe, expect, it } from 'vitest';
import { minutesBefore, parseSlotNote, slotHref, slotNoteText } from './slot-notice';

const words: Record<string, string> = {
  comp_board_team_from: 'Team from',
  comp_board_team: 'A team',
  parent_slot_on_deck: '{team} on deck: run {run}, table {table}, {time}.',
  parent_slot_next: '{team} next: run {run}, table {table}, {time}.',
  parent_slot_day_before: 'Tomorrow {day}: {team}, table {table}, {time}.',
  parent_slot_arrive: 'Arrive by {time}.',
  parent_slot_inspect: 'Inspection at {time}.',
  parent_slot_pass_staff: 'Your pass.',
  parent_slot_pass_parent: 'The teacher has the pass.'
};
const t = (k: string) => words[k] ?? k;
const fill = (k: string, v: Record<string, string | number>) =>
  Object.entries(v).reduce((s, [a, b]) => s.replaceAll(`{${a}}`, String(b)), t(k));
const C = '0f7a1c3e-1111-4222-8333-444455556666';
const AT = '2026-12-24T07:00:00+00:00';
const hhmm = (iso: string) => new Date(iso).toISOString().slice(11, 16);
const text = (body: object) => {
  const note = parseSlotNote(
    JSON.stringify({ c: C, name: 'Ants', school: 'Sunrise', table: 2, at: AT, ...body })
  );
  if (!note) throw new Error('not a note');
  return slotNoteText(note, t, fill, hhmm, () => 'Thursday');
};

describe("a team's slot notices to its adults (EV-ME-c1)", () => {
  it('puts on deck and next into words', () => {
    expect(text({ n: 'on_deck', run: 1, staff: true })).toEqual([
      'Ants on deck: run 1, table 2, 07:00.'
    ]);
    expect(text({ n: 'next', run: 2, name: null })).toEqual([
      'Team from Sunrise next: run 2, table 2, 07:00.'
    ]);
  });

  it('works out the arrival and inspection times the day before', () => {
    expect(text({ n: 'day_before', arrive: 45, inspect: 20, staff: true })).toEqual([
      'Tomorrow Thursday: Ants, table 2, 07:00.',
      'Arrive by 06:15.',
      'Inspection at 06:40.',
      'Your pass.'
    ]);
    expect(text({ n: 'day_before', arrive: 30, inspect: null, staff: false })).toEqual([
      'Tomorrow Thursday: Ants, table 2, 07:00.',
      'Arrive by 06:30.',
      'The teacher has the pass.'
    ]);
    expect(minutesBefore(AT, 90)).toBe('2026-12-24T05:30:00.000Z');
  });

  it('links staff to the passes the day before, others to the Follow page', () => {
    const staff = parseSlotNote(
      JSON.stringify({ c: C, n: 'day_before', staff: true, table: 1, at: AT, arrive: 30 })
    );
    const parent = parseSlotNote(JSON.stringify({ c: C, n: 'next', table: 1, at: AT, run: 1 }));
    expect(staff && slotHref(staff, '/zu')).toBe('/zu/competitions/passes/');
    expect(parent && slotHref(parent)).toBe(`/competitions/follow/?c=${C}`);
  });

  it('refuses anything else', () => {
    expect(parseSlotNote('Robot Day')).toBeNull();
    expect(parseSlotNote(JSON.stringify({ c: 'x', n: 'next', table: 1, at: AT }))).toBeNull();
    expect(parseSlotNote(JSON.stringify({ c: C, n: 'run', table: 1, at: AT }))).toBeNull();
    expect(parseSlotNote(JSON.stringify({ c: C, n: 'next', table: 1, at: 'soon' }))).toBeNull();
  });
});
