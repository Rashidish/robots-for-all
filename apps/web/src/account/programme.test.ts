import { describe, expect, it } from 'vitest';
import {
  byTerm,
  missing,
  packFor,
  planSlots,
  planYears,
  startYear,
  toSave,
  type PackSummary
} from './programme';

const pack = (over: Partial<PackSummary> = {}): PackSummary => ({
  phase: 'intermediate',
  year: 2027,
  version: '0.1',
  grades: [4, 5, 6],
  kind: 'marks',
  scheme: 'caps-2025',
  label: 'CAPS',
  pending: true,
  slots: [
    { id: 't1-test', term: 1, type: 'test', share: 7.5 },
    { id: 't1-practical', term: 1, type: 'practical', share: 7.5 },
    { id: 't2-exam', term: 2, type: 'examination', share: 10 }
  ],
  ...over
});

describe('the programme planner (ASM-4a)', () => {
  it('finds the pack for a grade and year', () => {
    const packs = [pack({ kind: 'observation', grades: [3] }), pack()];
    expect(packFor(packs, 5, 2027)?.kind).toBe('marks');
    expect(packFor(packs, 3, 2027)?.kind).toBe('observation');
    expect(packFor(packs, 5, 2028)).toBeUndefined();
  });

  it('keeps titles and weeks for the same slots, and lists what is missing', () => {
    const slots = planSlots(pack(), [
      { id: 't1-test', term: 1, type: 'test', share: 7.5, title: 'Algorithms', week: 6 },
      { id: 'gone', term: 3, type: 'test', share: 5, title: 'Old', week: 2 }
    ]);
    expect(slots.map((s) => [s.id, s.title, s.week])).toEqual([
      ['t1-test', 'Algorithms', 6],
      ['t1-practical', '', 0],
      ['t2-exam', '', 0]
    ]);
    expect(missing(slots)).toEqual(['t1-practical', 't2-exam']);
    const done = slots.map((s) => ({ ...s, title: ` ${s.id} task `, week: 3 }));
    expect(missing(done)).toEqual([]);
    expect(toSave(done)[0]).toEqual({
      id: 't1-test',
      term: 1,
      type: 'test',
      share: 7.5,
      title: 't1-test task',
      week: 3
    });
    expect(byTerm(done).map(([t, s]) => [t, s.length])).toEqual([
      [1, 2],
      [2, 1]
    ]);
  });

  it('plans this year and the next', () => {
    expect(planYears(new Date('2026-12-05'))).toEqual([2026, 2027]);
  });

  it('opens on next year once its pack is out, else this year (January)', () => {
    expect(startYear([2026, 2027], [{ year: 2027 }])).toBe(2027);
    expect(startYear([2027, 2028], [{ year: 2027 }])).toBe(2027);
    expect(startYear([2027, 2028], [])).toBe(2027);
  });
});
