import { describe, expect, it } from 'vitest';
import { parseSlotNote, slotHref, slotNoteText } from './slot-notes';

const words: Record<string, string> = {
  comp_board_team_from: 'Team from',
  comp_board_team: 'A team',
  parent_slot_on_deck: '{team} on deck at table {table}, {n} before.',
  parent_slot_next: '{team} next at table {table}.',
  parent_slot_day_before: '{team} first at table {table} at {time}.',
  parent_slot_venue: 'At {venue}.',
  parent_slot_arrive: 'Arrive {time}.',
  parent_slot_inspection: 'Inspection {time}.',
  parent_slot_pass: 'Bring your pass.',
  parent_slot_pass_teacher: 'The teacher brings the pass.'
};
const t = (k: string) => words[k] ?? k;
const fill = (k: string, v: Record<string, string | number>) =>
  Object.entries(v).reduce((s, [a, b]) => s.replaceAll(`{${a}}`, String(b)), t(k));
const C = '0f7a1c3e-1111-4222-8333-444455556666';
const note = (body: object) => {
  const n = parseSlotNote(JSON.stringify({ c: C, name: 'Ants', school: 'Sunrise', ...body }));
  if (!n) throw new Error('not a note');
  return n;
};

describe("notices to the team's adults (EV-82)", () => {
  it('reads only proper notes', () => {
    expect(parseSlotNote('Robot Day')).toBeNull();
    expect(parseSlotNote(JSON.stringify({ c: 'x', n: 'next', table: 1 }))).toBeNull();
    expect(parseSlotNote(JSON.stringify({ c: C, n: 'chat', table: 1 }))).toBeNull();
    expect(parseSlotNote(JSON.stringify({ c: C, n: 'day_before', table: 1 }))).toBeNull();
  });

  it('counts in teams for on deck and next', () => {
    const time = () => '10:40';
    expect(
      slotNoteText(note({ n: 'on_deck', table: 2, run: 1, before: 3 }), t, fill, time)
    ).toEqual(['Ants on deck at table 2, 3 before.']);
    expect(
      slotNoteText(note({ n: 'next', name: null, table: 2, run: 1, before: 1 }), t, fill, time)
    ).toEqual(['Team from Sunrise next at table 2.']);
  });

  it('gives the day-before notice with the times it has, and the pass to its holders', () => {
    const time = () => 'Thu 10:40';
    const day = note({ n: 'day_before', table: 1, at: '2026-12-24T08:40:00Z', pass: true });
    expect(slotNoteText(day, t, fill, time)).toEqual([
      'Ants first at table 1 at Thu 10:40.',
      'Bring your pass.'
    ]);
    expect(slotHref(day)).toBe('/competitions/passes/');
    const parent = note({
      n: 'day_before',
      table: 1,
      at: '2026-12-24T08:40:00Z',
      arrive: '2026-12-24T07:30:00Z',
      inspection: '2026-12-24T08:00:00Z',
      venue: 'Hall A'
    });
    expect(slotNoteText(parent, t, fill, time)).toEqual([
      'Ants first at table 1 at Thu 10:40.',
      'At Hall A.',
      'Arrive Thu 10:40.',
      'Inspection Thu 10:40.',
      'The teacher brings the pass.'
    ]);
    expect(slotHref(parent, '/zu')).toBe(`/zu/competitions/follow/?c=${C}`);
  });
});
