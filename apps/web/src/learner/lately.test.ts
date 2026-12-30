import { describe, expect, it } from 'vitest';
import type { BadgeRecord } from '../../../../packages/badges/src/badge';
import { LATELY_MAX, lately, mergeRecords } from './lately';

const rec = (lesson: string, at: string, steps = 4): BadgeRecord => ({
  lesson_id: lesson,
  sheet_code: `${lesson}-aaaaaa`,
  steps_done: steps,
  i_can: [true],
  built_working: true,
  recorded_at: at
});
const boxes = { 'p1-lever-01-aaaaaa': 4, 'p1-crank-01-aaaaaa': 4 };
const none = { awards: [], records: [], boxes, nuggets: [], handIns: [] };

describe('What I did lately (APR-18)', () => {
  it('puts badges, finished lessons, Nuggets and hand-ins together, newest first', () => {
    const items = lately({
      awards: [{ badge_id: 'first-build', awarded_at: '2026-12-02T10:00:00Z' }],
      records: [rec('p1-lever-01', '2026-12-01T10:00:00Z')],
      boxes,
      nuggets: [{ id: 'big-square', at: '2026-12-03T10:00:00Z' }],
      handIns: [{ id: 'a1', title: 'Crank task', at: '2026-12-04T10:00:00Z' }]
    });
    expect(items.map((i) => i.kind)).toEqual(['hand_in', 'nugget', 'badge', 'lesson']);
  });

  it('counts a lesson once, at its newest sheet, only when that sheet finishes it', () => {
    const items = lately({
      ...none,
      records: [
        rec('p1-lever-01', '2026-12-01T10:00:00Z'),
        rec('p1-lever-01', '2026-12-05T10:00:00Z'),
        rec('p1-crank-01', '2026-12-06T10:00:00Z', 2) // not every step ticked
      ]
    });
    expect(items).toEqual([
      { kind: 'lesson', id: 'p1-lever-01', code: 'p1-lever-01-aaaaaa', at: '2026-12-05T10:00:00Z' }
    ]);
  });

  it('keeps the last 10 and drops anything without a real date', () => {
    const awards = Array.from({ length: 14 }, (_, i) => ({
      badge_id: `b${i}`,
      awarded_at: `2026-12-${String(i + 1).padStart(2, '0')}T10:00:00Z`
    }));
    const items = lately({ ...none, awards: [...awards, { badge_id: 'x', awarded_at: 'soon' }] });
    expect(items).toHaveLength(LATELY_MAX);
    expect(items[0]?.id).toBe('b13');
    expect(items.some((i) => i.id === 'x')).toBe(false);
  });

  it('a waiting sheet already in the kept copy counts once', () => {
    const r = rec('p1-lever-01', '2026-12-01T10:00:00Z');
    expect(mergeRecords([r], [{ ...r }, rec('p1-crank-01', '2026-12-02T10:00:00Z')])).toHaveLength(
      2
    );
  });
});
