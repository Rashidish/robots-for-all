import { describe, expect, it } from 'vitest';
import { classWall, nicknames, termOf, termTotal } from './class-wall';

const a = (learner_id: string, badge_id: string, awarded_at: string) => ({
  learner_id,
  badge_id,
  awarded_at
});

describe('class badge wall (BW-5, BW-8)', () => {
  it('counts learners per badge, badges in the order first earned', () => {
    const wall = classWall([
      a('l2', 'crank-maker', '2026-11-03T08:00:00Z'),
      a('l1', 'first-build', '2026-10-01T08:00:00Z'),
      a('l3', 'crank-maker', '2026-11-01T08:00:00Z'),
      a('l2', 'first-build', '2026-12-01T08:00:00Z')
    ]);
    expect(wall.map((b) => [b.badge_id, b.count])).toEqual([
      ['first-build', 2],
      ['crank-maker', 2]
    ]);
  });

  it('never counts a learner twice for one badge', () => {
    const [b] = classWall([
      a('l1', 'first-build', '2026-10-01T08:00:00Z'),
      a('l1', 'first-build', '2026-10-02T08:00:00Z')
    ]);
    expect(b?.count).toBe(1);
  });

  it('counts this term (calendar quarter) only', () => {
    expect(termOf('2026-12-14T10:00:00Z')).toBe('2026-T4');
    expect(termOf('2026-03-31T10:00:00Z')).toBe('2026-T1');
    const awards = [
      a('l1', 'x', '2026-10-01T08:00:00Z'),
      a('l2', 'x', '2026-12-10T08:00:00Z'),
      a('l3', 'y', '2026-09-30T08:00:00Z')
    ];
    expect(termTotal(awards, '2026-12-14T10:00:00Z')).toBe(2);
  });

  it('lists nicknames A to Z, never by merit', () => {
    const names: Record<string, string> = { l1: 'Zola', l2: 'Ama', l3: '' };
    expect(nicknames(['l1', 'l2', 'l3'], (id) => names[id] ?? '')).toEqual(['Ama', 'Zola']);
  });
});
